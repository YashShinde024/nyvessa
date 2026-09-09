import {
  BackupPackage,
  BackupValidationResult,
  RestorePreviewInfo,
  CURRENT_BACKUP_FORMAT_VERSION,
} from './types';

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

    // 1. Format Version Validation
    if (typeof pkg.formatVersion !== 'number') {
      errors.push('Missing or invalid backup formatVersion.');
    } else if (pkg.formatVersion > CURRENT_BACKUP_FORMAT_VERSION) {
      errors.push(
        `This backup was created by a newer version of the app (v${pkg.appVersion || pkg.formatVersion}). Please update the app before restoring it.`
      );
    } else if (pkg.formatVersion < 1) {
      errors.push('Unsupported legacy backup format version.');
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

    // 3. Foreign Key & Entity Integrity Sets
    const accountIds = new Set<string>((accounts as any[]).map((a) => a.id));
    const categoryIds = new Set<string>((categories as any[]).map((c) => c.id));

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

      const amount = typeof tx.amount === 'number' ? tx.amount : 0;
      const amountPaise = typeof tx.amountPaise === 'number' ? tx.amountPaise : Math.round(amount * 100);

      if (amountPaise <= 0 && tx.type !== 'transfer') {
        warnings.push(`Transaction "${tx.merchant || tx.id}" has zero or negative amount.`);
      }

      if (!['expense', 'income', 'transfer'].includes(tx.type)) {
        errors.push(`Transaction "${tx.id}" has invalid type "${tx.type}".`);
      }

      if (!tx.date || typeof tx.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(tx.date)) {
        errors.push(`Transaction "${tx.id}" has invalid date format "${tx.date}". Expected YYYY-MM-DD.`);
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

      if (tx.type === 'expense') {
        totalExpensePaise += amountPaise;
      } else if (tx.type === 'income') {
        totalIncomePaise += amountPaise;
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
      }
    }

    // 6. Validate Categories
    for (let i = 0; i < categories.length; i++) {
      const cat = categories[i];
      if (!cat.id || !cat.name || !cat.type) {
        errors.push(`Category at index ${i} is missing required fields (id, name, or type).`);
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
