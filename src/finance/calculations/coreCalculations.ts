import { Transaction, Account, Category } from '../../types';
import {
  AccountBreakdown,
  CategoryBreakdown,
  DateRange,
  FinancialSummary,
  MerchantBreakdown,
  PaymentMethodBreakdown,
} from '../types';
import { getDaysElapsedInPeriod, getTotalDaysInPeriod, isDateInRange } from './periods';
import { MerchantIdentity } from '../categorization/merchantIdentity';

/**
 * Core mathematical engine for on-device financial calculations.
 * Always strictly ensures that transfers (type === 'transfer') are NOT counted as expenses or income.
 */
export class CoreCalculations {
  /**
   * Calculates high-level summary metrics for a given date range.
   */
  public static calculateSummary(
    transactions: Transaction[],
    accounts: Account[],
    periodRange: DateRange,
    referenceDate = new Date()
  ): FinancialSummary {
    let totalIncome = 0;
    let totalExpense = 0;
    let totalTransfers = 0;
    let expenseTxCount = 0;
    let incomeTxCount = 0;
    let transferTxCount = 0;

    const filtered = (transactions || []).filter((t) => t && isDateInRange(t.date, periodRange));

    filtered.forEach((t) => {
      if (!t) return;
      if (t.type === 'expense') {
        totalExpense += t.amount;
        expenseTxCount++;
      } else if (t.type === 'income') {
        totalIncome += t.amount;
        incomeTxCount++;
      } else if (t.type === 'transfer') {
        totalTransfers += t.amount;
        transferTxCount++;
      }
    });

    const netCashFlow = totalIncome - totalExpense;
    const currentBalance = (accounts || []).reduce((sum, acc) => sum + (acc?.balance || 0), 0);

    const daysElapsed = getDaysElapsedInPeriod(periodRange, referenceDate);
    const daysInPeriod = getTotalDaysInPeriod(periodRange);
    const dailyAvgSpending = daysElapsed > 0 ? totalExpense / daysElapsed : 0;

    return {
      totalIncome,
      totalExpense,
      totalTransfers,
      netCashFlow,
      currentBalance,
      dailyAvgSpending,
      daysInPeriod,
      daysElapsed,
      txCount: filtered.length,
      expenseTxCount,
      incomeTxCount,
      transferTxCount,
    };
  }

  /**
   * Calculates category breakdown for expenses within the period.
   */
  public static calculateCategoryBreakdown(
    transactions: Transaction[],
    categories: Category[],
    periodRange: DateRange
  ): CategoryBreakdown[] {
    const expenseTxs = (transactions || []).filter(
      (t) => t && t.type === 'expense' && isDateInRange(t.date, periodRange)
    );

    const totalExpense = expenseTxs.reduce((sum, t) => sum + t.amount, 0);
    const catMap: Record<string, { amount: number; count: number }> = {};

    expenseTxs.forEach((t) => {
      if (!t) return;
      const catId = t.categoryId || 'cat_other';
      if (!catMap[catId]) {
        catMap[catId] = { amount: 0, count: 0 };
      }
      catMap[catId].amount += t.amount;
      catMap[catId].count++;
    });

    const result: CategoryBreakdown[] = Object.entries(catMap).map(([catId, data]) => {
      const cat = (categories || []).find((c) => c && c.id === catId);
      const percentage = totalExpense > 0 ? (data.amount / totalExpense) * 100 : 0;

      return {
        categoryId: catId,
        name: cat?.name || 'General Expense',
        color: cat?.color || '#94A3B8',
        icon: cat?.icon || 'Tag',
        amount: data.amount,
        percentage,
        txCount: data.count,
      };
    });

    // Sort descending by amount
    return result.sort((a, b) => b.amount - a.amount);
  }

  /**
   * Calculates merchant breakdown for expenses within the period.
   */
  public static calculateMerchantBreakdown(
    transactions: Transaction[],
    periodRange: DateRange,
    limit = 10
  ): MerchantBreakdown[] {
    const expenseTxs = (transactions || []).filter(
      (t) => t && t.type === 'expense' && isDateInRange(t.date, periodRange)
    );

    const merchantMap: Record<
      string,
      {
        normalized: string;
        total: number;
        count: number;
        firstSeen: string;
        lastSeen: string;
      }
    > = {};

    expenseTxs.forEach((t) => {
      if (!t || !t.merchant) return;
      const normalized = MerchantIdentity.normalize(t.merchant);
      const key = normalized;

      if (!merchantMap[key]) {
        merchantMap[key] = {
          normalized,
          total: 0,
          count: 0,
          firstSeen: t.date,
          lastSeen: t.date,
        };
      }

      merchantMap[key].total += t.amount;
      merchantMap[key].count++;
      if (t.date < merchantMap[key].firstSeen) merchantMap[key].firstSeen = t.date;
      if (t.date > merchantMap[key].lastSeen) merchantMap[key].lastSeen = t.date;
    });

    const result: MerchantBreakdown[] = Object.entries(merchantMap).map(([_, data]) => ({
      merchant: data.normalized,
      normalizedMerchant: data.normalized,
      totalAmount: data.total,
      txCount: data.count,
      avgAmount: data.count > 0 ? data.total / data.count : 0,
      firstSeenDate: data.firstSeen,
      lastSeenDate: data.lastSeen,
    }));

    return result.sort((a, b) => b.totalAmount - a.totalAmount).slice(0, limit);
  }

  /**
   * Calculates payment method breakdown for expenses within the period.
   */
  public static calculatePaymentMethodBreakdown(
    transactions: Transaction[],
    periodRange: DateRange
  ): PaymentMethodBreakdown[] {
    const expenseTxs = (transactions || []).filter(
      (t) => t && t.type === 'expense' && isDateInRange(t.date, periodRange)
    );

    const totalExpense = expenseTxs.reduce((sum, t) => sum + t.amount, 0);
    const methodMap: Record<string, { amount: number; count: number }> = {
      UPI: { amount: 0, count: 0 },
      Card: { amount: 0, count: 0 },
      Cash: { amount: 0, count: 0 },
      Bank: { amount: 0, count: 0 },
      Other: { amount: 0, count: 0 },
    };

    expenseTxs.forEach((t) => {
      if (!t) return;
      const method = (t.paymentMethod || 'UPI') as keyof typeof methodMap;
      if (methodMap[method]) {
        methodMap[method].amount += t.amount;
        methodMap[method].count++;
      } else {
        methodMap.Other.amount += t.amount;
        methodMap.Other.count++;
      }
    });

    const keys: Array<'UPI' | 'Card' | 'Cash' | 'Bank' | 'Other'> = ['UPI', 'Card', 'Cash', 'Bank', 'Other'];
    return keys
      .map((method) => ({
        method,
        amount: methodMap[method].amount,
        percentage: totalExpense > 0 ? (methodMap[method].amount / totalExpense) * 100 : 0,
        txCount: methodMap[method].count,
      }))
      .filter((m) => m.amount > 0 || m.method === 'UPI');
  }

  /**
   * Calculates account breakdown (balance, expense, income, transfers) for each account.
   */
  public static calculateAccountBreakdown(
    transactions: Transaction[],
    accounts: Account[],
    periodRange: DateRange
  ): AccountBreakdown[] {
    const filteredTxs = (transactions || []).filter((t) => t && isDateInRange(t.date, periodRange));

    return (accounts || []).map((acc) => {
      let totalExpense = 0;
      let totalIncome = 0;
      let totalTransfers = 0;
      let txCount = 0;

      filteredTxs.forEach((t) => {
        if (!t) return;
        if (t.accountId === acc.id) {
          txCount++;
          if (t.type === 'expense') {
            totalExpense += t.amount;
          } else if (t.type === 'income') {
            totalIncome += t.amount;
          } else if (t.type === 'transfer') {
            totalTransfers += t.amount;
          }
        } else if (t.toAccountId === acc.id && t.type === 'transfer') {
          // Destination of a transfer
          txCount++;
          totalTransfers += t.amount;
        }
      });

      return {
        accountId: acc.id,
        name: acc.name,
        bankName: acc.bankName,
        type: acc.type,
        balance: acc.balance || 0,
        totalExpense,
        totalIncome,
        totalTransfers,
        txCount,
      };
    });
  }

  /**
   * Calculates daily spending series for trend line visualization.
   */
  public static calculateDailySpendingSeries(
    transactions: Transaction[],
    periodRange: DateRange
  ): Array<{ date: string; expense: number; income: number }> {
    const map: Record<string, { expense: number; income: number }> = {};

    (transactions || []).forEach((t) => {
      if (!t || !t.date) return;
      if (isDateInRange(t.date, periodRange)) {
        if (!map[t.date]) {
          map[t.date] = { expense: 0, income: 0 };
        }
        if (t.type === 'expense') {
          map[t.date].expense += t.amount;
        } else if (t.type === 'income') {
          map[t.date].income += t.amount;
        }
      }
    });

    return Object.entries(map)
      .map(([date, val]) => ({
        date,
        expense: val.expense,
        income: val.income,
      }))
      .sort((a, b) => a.date.localeCompare(b.date));
  }
}
