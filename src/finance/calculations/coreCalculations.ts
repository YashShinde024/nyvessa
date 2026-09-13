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
import { toPaise, toRupees } from '../../utils/money';

/** Resolve integer paise for a transaction without float drift. */
export function txPaise(t: { amountPaise?: number; amount?: number }): number {
  if (typeof t.amountPaise === 'number' && Number.isFinite(t.amountPaise)) return Math.round(t.amountPaise);
  if (typeof t.amount === 'number' && Number.isFinite(t.amount)) return toPaise(t.amount);
  return 0;
}

/**
 * Core mathematical engine for on-device financial calculations.
 * Always strictly ensures that transfers (type === 'transfer') are NOT counted as expenses or income.
 */
export class CoreCalculations {
  /** Canonical paise resolver (v0.4) — single source for UI + engines. */
  public static txPaise(t: { amountPaise?: number; amount?: number }): number {
    return txPaise(t);
  }
  /**
   * Calculates high-level summary metrics for a given date range.
   */
  public static calculateSummary(
    transactions: Transaction[],
    accounts: Account[],
    periodRange: DateRange,
    referenceDate = new Date()
  ): FinancialSummary {
    let totalIncomePaise = 0;
    let totalExpensePaise = 0;
    let totalTransfersPaise = 0;
    let expenseTxCount = 0;
    let incomeTxCount = 0;
    let transferTxCount = 0;

    const filtered = (transactions || []).filter((t) => t && isDateInRange(t.date, periodRange));

    filtered.forEach((t) => {
      if (!t) return;
      const p = txPaise(t as unknown as { amountPaise?: number; amount?: number });
      if (t.type === 'expense') {
        totalExpensePaise += p;
        expenseTxCount++;
      } else if (t.type === 'income') {
        totalIncomePaise += p;
        incomeTxCount++;
      } else if (t.type === 'transfer') {
        totalTransfersPaise += p;
        transferTxCount++;
      }
    });

    const totalIncome = toRupees(totalIncomePaise);
    const totalExpense = toRupees(totalExpensePaise);
    const totalTransfers = toRupees(totalTransfersPaise);
    const netCashFlow = toRupees(totalIncomePaise - totalExpensePaise);
    // Authoritative net-worth: integer paise only. Never sum float balances.
    const currentBalance = toRupees(
      (accounts || []).reduce(
        (sum, acc) =>
          sum +
          (typeof acc?.balancePaise === 'number' && Number.isFinite(acc.balancePaise)
            ? Math.round(acc.balancePaise)
            : toPaise(acc?.balance || 0)),
        0
      )
    );

    const daysElapsed = getDaysElapsedInPeriod(periodRange, referenceDate);
    const daysInPeriod = getTotalDaysInPeriod(periodRange);
    // Paise-precision daily average (display rounded to 2dp via toRupees, no whole-rupee rounding).
    const dailyAvgSpending = daysElapsed > 0 ? toRupees(totalExpensePaise / daysElapsed) : 0;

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

    const totalExpensePaise = expenseTxs.reduce((sum, t) => sum + txPaise(t as unknown as { amountPaise?: number; amount?: number }), 0);
    const totalExpense = toRupees(totalExpensePaise);
    const catMap: Record<string, { paise: number; count: number }> = {};

    expenseTxs.forEach((t) => {
      if (!t) return;
      const catId = t.categoryId || 'cat_other';
      if (!catMap[catId]) {
        catMap[catId] = { paise: 0, count: 0 };
      }
      catMap[catId].paise += txPaise(t as unknown as { amountPaise?: number; amount?: number });
      catMap[catId].count++;
    });

    const result: CategoryBreakdown[] = Object.entries(catMap).map(([catId, data]) => {
      const cat = (categories || []).find((c) => c && c.id === catId);
      const percentage = totalExpensePaise > 0 ? (data.paise / totalExpensePaise) * 100 : 0;

      return {
        categoryId: catId,
        name: cat?.name || 'General Expense',
        color: cat?.color || '#94A3B8',
        icon: cat?.icon || 'Tag',
        amount: toRupees(data.paise),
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
        totalPaise: number;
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
          totalPaise: 0,
          count: 0,
          firstSeen: t.date,
          lastSeen: t.date,
        };
      }

      merchantMap[key].totalPaise += txPaise(t as unknown as { amountPaise?: number; amount?: number });
      merchantMap[key].count++;
      if (t.date < merchantMap[key].firstSeen) merchantMap[key].firstSeen = t.date;
      if (t.date > merchantMap[key].lastSeen) merchantMap[key].lastSeen = t.date;
    });

    const result: MerchantBreakdown[] = Object.entries(merchantMap).map(([_, data]) => ({
      merchant: data.normalized,
      normalizedMerchant: data.normalized,
      totalAmount: toRupees(data.totalPaise),
      txCount: data.count,
      avgAmount: data.count > 0 ? toRupees(Math.round(data.totalPaise / data.count)) : 0,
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

    const totalExpensePaiseM = expenseTxs.reduce((sum, t) => sum + txPaise(t as unknown as { amountPaise?: number; amount?: number }), 0);
    const totalExpense = toRupees(totalExpensePaiseM);
    const methodMap: Record<string, { paise: number; count: number }> = {
      UPI: { paise: 0, count: 0 },
      Card: { paise: 0, count: 0 },
      Cash: { paise: 0, count: 0 },
      Bank: { paise: 0, count: 0 },
      Other: { paise: 0, count: 0 },
    };

    expenseTxs.forEach((t) => {
      if (!t) return;
      const method = (t.paymentMethod || 'Other') as keyof typeof methodMap;
      const p = txPaise(t as unknown as { amountPaise?: number; amount?: number });
      if (methodMap[method]) {
        methodMap[method].paise += p;
        methodMap[method].count++;
      } else {
        methodMap.Other.paise += p;
        methodMap.Other.count++;
      }
    });

    const keys: Array<'UPI' | 'Card' | 'Cash' | 'Bank' | 'Other'> = ['UPI', 'Card', 'Cash', 'Bank', 'Other'];
    return keys
      .map((method) => ({
        method,
        amount: toRupees(methodMap[method].paise),
        percentage: totalExpensePaiseM > 0 ? (methodMap[method].paise / totalExpensePaiseM) * 100 : 0,
        txCount: methodMap[method].count,
      }))
      // Only methods with real volume. Never force a phantom UPI slice.
      .filter((m) => m.amount > 0);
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
      let totalExpensePaise = 0;
      let totalIncomePaise = 0;
      let totalTransfersPaise = 0;
      let txCount = 0;

      filteredTxs.forEach((t) => {
        if (!t) return;
        const p = txPaise(t as unknown as { amountPaise?: number; amount?: number });
        if (t.accountId === acc.id) {
          txCount++;
          if (t.type === 'expense') {
            totalExpensePaise += p;
          } else if (t.type === 'income') {
            totalIncomePaise += p;
          } else if (t.type === 'transfer') {
            totalTransfersPaise += p;
          }
        } else if (t.toAccountId === acc.id && t.type === 'transfer') {
          // Destination of a transfer — count once as transfer volume for
          // this account but do NOT double-count the same tx in global totals.
          txCount++;
          totalTransfersPaise += p;
        }
      });

      return {
        accountId: acc.id,
        name: acc.name,
        bankName: acc.bankName,
        type: acc.type,
        balance: acc.balance || 0,
        totalExpense: toRupees(totalExpensePaise),
        totalIncome: toRupees(totalIncomePaise),
        totalTransfers: toRupees(totalTransfersPaise),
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
    const map: Record<string, { expensePaise: number; incomePaise: number }> = {};

    (transactions || []).forEach((t) => {
      if (!t || !t.date) return;
      if (isDateInRange(t.date, periodRange)) {
        if (!map[t.date]) {
          map[t.date] = { expensePaise: 0, incomePaise: 0 };
        }
        const p = txPaise(t as unknown as { amountPaise?: number; amount?: number });
        if (t.type === 'expense') {
          map[t.date].expensePaise += p;
        } else if (t.type === 'income') {
          map[t.date].incomePaise += p;
        }
      }
    });

    return Object.entries(map)
      .map(([date, val]) => ({
        date,
        expense: toRupees(val.expensePaise),
        income: toRupees(val.incomePaise),
      }))
      .sort((a, b) => a.date.localeCompare(b.date));
  }
}
