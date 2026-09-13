import {
  BackupPackage,
  BackupValidationResult,
  RestorePreviewInfo,
  CURRENT_BACKUP_FORMAT_VERSION,
  CURRENT_SCHEMA_VERSION,
} from './types';
import { parseRupeesToPaise } from '../../utils/money';
import { isISODate } from '../../utils/dates';

const ACCOUNT_TYPES = ['bank', 'upi', 'credit_card', 'cash', 'savings', 'other'];
const CATEGORY_TYPES = ['expense', 'income'];
const TX_TYPES = ['expense', 'income', 'transfer'];
const PAYMENT_METHODS = ['UPI', 'Card', 'Cash', 'Bank', 'Other'];
const TX_SOURCES = ['manual', 'upi_share', 'screenshot', 'statement'];
const BUDGET_PERIODS = ['monthly', 'weekly', 'daily'];

/** Canonical paise for untrusted backup payloads — never float `* 100`. */
function backupTxPaise(tx: { amountPaise?: unknown; amount?: unknown }): number | null {
  if (typeof tx.amountPaise === 'number' && Number.isFinite(tx.amountPaise)) return Math.round(tx.amountPaise);
  if (typeof tx.amountPaise === 'number') return null;
  if (typeof tx.amount === 'number' || typeof tx.amount === 'string') return parseRupeesToPaise(tx.amount);
  return null;
}

function dupCheck(label: string, ids: (unknown)[], errors: string[]): Set<string> {
  const seen = new Set<string>();
  for (const id of ids) {
    if (typeof id !== 'string' || !id) continue;
    if (seen.has(id)) errors.push(`Duplicate ${label} ID "${id}".`);
    else seen.add(id);
  }
  return seen;
}

export class BackupValidator {
  /**
   * Validates a raw parsed object against the Nyvessa BackupPackage specification.
   */
  public static validate(pkg: any): BackupValidationResult {
    const errors: string[] = [];
    const warnings: string[] = [];

    if (!pkg || typeof pkg !== 'object') {
      return {
        isValid: false,
        errors: ['Invalid backup: Payload is not a valid JSON object.'],
        warnings: [],
      };
    }

    // 1. Format + schema version validation
    if (typeof pkg.formatVersion !== 'number') {
      errors.push('Missing or invalid backup formatVersion.');
    } else if (pkg.formatVersion > CURRENT_BACKUP_FORMAT_VERSION) {
      errors.push(
        `This backup was created by a newer version of the app (v${pkg.appVersion || pkg.formatVersion}). Please update the app before restoring it.`
      );
    } else if (pkg.formatVersion < 1) {
      errors.push('Unsupported legacy backup format version.');
    }
    if (typeof pkg.schemaVersion === 'number' && pkg.schemaVersion > CURRENT_SCHEMA_VERSION) {
      errors.push(
        `This backup uses a newer database schema (v${pkg.schemaVersion}). Please update the app before restoring it.`
      );
    }

    // 2. Data Structure Validation
    if (!pkg.data || typeof pkg.data !== 'object') {
      errors.push('Invalid backup: Missing core financial data payload.');
      return { isValid: false, errors, warnings };
    }

    const { transactions, accounts, categories, budgets, merchantRules } = pkg.data;

    if (!Array.isArray(transactions)) {
      errors.push('Invalid backup: Transactions collection is missing or malformed.');
    }

    if (!Array.isArray(accounts)) {
      errors.push('Invalid backup: Accounts collection is missing or malformed.');
    }

    if (!Array.isArray(categories)) {
      errors.push('Invalid backup: Categories collection is missing or malformed.');
    }

    // Stop if top-level structure is broken
    if (errors.length > 0) {
      return { isValid: false, errors, warnings };
    }

    // 3. Foreign Key & Entity Integrity Sets (+ duplicate-ID pre-commit check)
    const accountIds = dupCheck('account', (accounts as any[]).map((a) => a?.id), errors);
    const categoryIds = dupCheck('category', (categories as any[]).map((c) => c?.id), errors);
    if (Array.isArray(budgets)) dupCheck('budget', (budgets as any[]).map((b) => b?.id), errors);
    if (Array.isArray(merchantRules)) dupCheck('merchant rule', (merchantRules as any[]).map((r) => r?.id), errors);

    let validTxCount = 0;
    let totalExpensePaise = 0;
    let totalIncomePaise = 0;
    let earliestDate: string | null = null;
    let latestDate: string | null = null;

    // 4. Validate Individual Transactions
    const seenTxIds = new Set<string>();
    for (let i = 0; i < transactions.length; i++) {
      const tx = transactions[i];
      if (!tx || typeof tx !== 'object') {
        errors.push(`Transaction at index ${i} is corrupted.`);
        continue;
      }

      if (!tx.id || typeof tx.id !== 'string') {
        errors.push(`Transaction at index ${i} is missing a unique ID.`);
      } else if (seenTxIds.has(tx.id)) {
        errors.push(`Duplicate transaction ID "${tx.id}".`);
      } else {
        seenTxIds.add(tx.id);
      }

      const amountPaise = backupTxPaise(tx);
      if (amountPaise === null || !Number.isSafeInteger(amountPaise)) {
        errors.push(`Transaction "${tx.id || `index ${i}`}" has an unreadable amount.`);
      }

      if (amountPaise !== null && amountPaise < 0) {
        errors.push(`Transaction "${tx.id || `index ${i}`}" has a negative amount.`);
      } else if (amountPaise !== null && amountPaise === 0 && tx.type !== 'transfer') {
        warnings.push(`Transaction "${tx.merchant || tx.id}" has zero amount.`);
      }

      if (!TX_TYPES.includes(tx.type)) {
        errors.push(`Transaction "${tx.id}" has invalid type "${tx.type}".`);
      }

      if (!tx.date || typeof tx.date !== 'string' || !isISODate(tx.date)) {
        errors.push(`Transaction "${tx.id}" has invalid date format "${tx.date}". Expected YYYY-MM-DD.`);
      }

      if (tx.paymentMethod !== undefined && tx.paymentMethod !== null && !PAYMENT_METHODS.includes(tx.paymentMethod)) {
        errors.push(`Transaction "${tx.id}" has unsupported payment method "${tx.paymentMethod}".`);
      }

      if (tx.source !== undefined && tx.source !== null && !TX_SOURCES.includes(tx.source)) {
        errors.push(`Transaction "${tx.id}" has unsupported source "${tx.source}".`);
      }

      if (tx.accountId && !accountIds.has(tx.accountId)) {
        errors.push(`Transaction "${tx.id}" references unknown account ID "${tx.accountId}".`);
      }

      if (tx.categoryId && !categoryIds.has(tx.categoryId)) {
        errors.push(`Transaction "${tx.id}" references unknown category ID "${tx.categoryId}".`);
      }

      if (tx.toAccountId && !accountIds.has(tx.toAccountId)) {
        errors.push(`Transaction "${tx.id}" references unknown destination account "${tx.toAccountId}".`);
      }

      // Duplicate transaction IDs must fail, never silently overwrite.
      // (Checked below via id set.)

      validTxCount++;

      if (amountPaise !== null && Number.isSafeInteger(amountPaise)) {
        if (tx.type === 'expense') {
          totalExpensePaise += amountPaise;
        } else if (tx.type === 'income') {
          totalIncomePaise += amountPaise;
        }
      }

      if (tx.date) {
        if (!earliestDate || tx.date < earliestDate) earliestDate = tx.date;
        if (!latestDate || tx.date > latestDate) latestDate = tx.date;
      }
    }

    // 5. Validate Accounts
    for (let i = 0; i < accounts.length; i++) {
      const acc = accounts[i];
      if (!acc.id || !acc.name || !acc.type) {
        errors.push(`Account at index ${i} is missing required fields (id, name, or type).`);
      } else if (!ACCOUNT_TYPES.includes(acc.type)) {
        errors.push(`Account "${acc.id}" has unsupported type "${acc.type}".`);
      }
    }

    // 6. Validate Categories
    for (let i = 0; i < categories.length; i++) {
      const cat = categories[i];
      if (!cat.id || !cat.name || !cat.type) {
        errors.push(`Category at index ${i} is missing required fields (id, name, or type).`);
      } else if (!CATEGORY_TYPES.includes(cat.type)) {
        errors.push(`Category "${cat.id}" has unsupported type "${cat.type}".`);
      }
    }

    // 7. Validate Budgets + merchant rules when present (fail fast with a
    // clear error instead of a mid-restore constraint throw).
    if (Array.isArray(budgets)) {
      for (let i = 0; i < budgets.length; i++) {
        const b = budgets[i];
        if (!b || typeof b !== 'object' || !b.id) {
          errors.push(`Budget at index ${i} is corrupted.`);
          continue;
        }
        const bPaise = backupTxPaise({ amountPaise: b.amountPaise, amount: b.amount });
        if (bPaise === null || bPaise <= 0) {
          errors.push(`Budget "${b.id}" has an unreadable or non-positive amount.`);
        }
        if (b.period !== undefined && b.period !== null && !BUDGET_PERIODS.includes(b.period)) {
          errors.push(`Budget "${b.id}" has unsupported period "${b.period}".`);
        }
        if (b.categoryId && !categoryIds.has(b.categoryId)) {
          errors.push(`Budget "${b.id}" references unknown category ID "${b.categoryId}".`);
        }
      }
    }
    if (Array.isArray(merchantRules)) {
      for (let i = 0; i < merchantRules.length; i++) {
        const r = merchantRules[i];
        if (!r || typeof r !== 'object' || !r.id || !r.merchantPattern) {
          errors.push(`Merchant rule at index ${i} is corrupted.`);
          continue;
        }
        if (r.categoryId && !categoryIds.has(r.categoryId)) {
          errors.push(`Merchant rule "${r.id}" references unknown category ID "${r.categoryId}".`);
        }
      }
    }

    const isValid = errors.length === 0;

    const preview: RestorePreviewInfo = {
      formatVersion: pkg.formatVersion || 1,
      schemaVersion: pkg.schemaVersion || 1,
      appVersion: pkg.appVersion || '1.0.0',
      createdAt: pkg.createdAt || Date.now(),
      createdAtIso: pkg.createdAtIso || new Date(pkg.createdAt || Date.now()).toISOString(),
      currency: pkg.currency || pkg.userPreferences?.currency || 'INR',
      transactionCount: validTxCount,
      accountCount: accounts.length,
      categoryCount: categories.length,
      budgetCount: Array.isArray(budgets) ? budgets.length : 0,
      merchantRuleCount: Array.isArray(merchantRules) ? merchantRules.length : 0,
      dateRange: {
        earliest: earliestDate,
        latest: latestDate,
      },
      totalExpensePaise,
      totalIncomePaise,
    };

    return {
      isValid,
      errors,
      warnings,
      preview,
      parsedPackage: isValid ? (pkg as BackupPackage) : undefined,
    };
  }
}
