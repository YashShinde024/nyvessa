import { SQLiteEngine } from '../../database/sqlite';
import { saveRestoreSafetySnapshot, clearRestoreSafetySnapshot } from '../../database/indexedDbStorage';
import { CryptoService } from '../../security/cryptoService';
import { parseRupeesToPaise } from '../../utils/money';
import { useAppStore } from '../../store/useAppStore';
import { useTransactionStore } from '../../store/useTransactionStore';
import { BackupSerializer } from './backupSerializer';
import { BackupValidator } from './backupValidator';
import { TransactionRepository } from '../../database/repositories/TransactionRepository';
import {
  BackupPackage,
  EncryptedBackupEnvelope,
  BackupValidationResult,
  CURRENT_BACKUP_FORMAT_VERSION,
  APP_VERSION,
} from './types';

export class BackupService {
  /**
   * Generates a timestamped, standardized filename for encrypted backups.
   * Format: Nyvessa_Backup_YYYY-MM-DD_HH-mm.enc
   */
  public static generateBackupFileName(date: Date = new Date()): string {
    const yyyy = date.getFullYear();
    const mm = String(date.getMonth() + 1).padStart(2, '0');
    const dd = String(date.getDate()).padStart(2, '0');
    const hh = String(date.getHours()).padStart(2, '0');
    const min = String(date.getMinutes()).padStart(2, '0');
    return `Nyvessa_Backup_${yyyy}-${mm}-${dd}_${hh}-${min}.enc`;
  }

  /**
   * Creates a fully encrypted backup envelope string using client-side AES-256-GCM + PBKDF2.
   */
  public static async createEncryptedBackup(
    passphrase: string
  ): Promise<{ fileName: string; encryptedString: string; rawPackage: BackupPackage }> {
    if (!passphrase || passphrase.trim().length === 0) {
      throw new Error('A recovery passphrase or password is required to encrypt the backup.');
    }

    // 1. Serialize all local tables & preferences
    const rawPackage = await BackupSerializer.serialize();
    const jsonString = JSON.stringify(rawPackage);

    // 2. Encrypt locally with Web Crypto API
    const cryptoEnvelope = await CryptoService.encryptPayload(jsonString, passphrase.trim());

    // 3. Package into formal EncryptedBackupEnvelope
    const now = Date.now();
    const backupEnvelope: EncryptedBackupEnvelope = {
      nyvessaEnvelope: true,
      lumaEnvelope: true,
      formatVersion: CURRENT_BACKUP_FORMAT_VERSION,
      appVersion: APP_VERSION,
      createdAt: now,
      createdAtIso: new Date(now).toISOString(),
      encryption: {
        algorithm: 'AES-256-GCM',
        kdf: 'PBKDF2-SHA256',
        iterations: 100_000,
        saltHex: cryptoEnvelope.saltHex,
        ivHex: cryptoEnvelope.ivHex,
      },
      checksumSha256: cryptoEnvelope.checksumSha256,
      ciphertextHex: cryptoEnvelope.ciphertextHex,
    };

    const fileName = this.generateBackupFileName(new Date(now));
    // Compact serialization: pretty-printing would roughly double the payload in memory and on disk
    const encryptedString = JSON.stringify(backupEnvelope);

    return {
      fileName,
      encryptedString,
      rawPackage,
    };
  }

  /**
   * Decrypts and validates an encrypted backup string, producing a preview for user confirmation.
   * Does NOT modify or overwrite local database state.
   */
  public static async validateAndPreview(
    encryptedEnvelopeString: string,
    passphrase: string
  ): Promise<BackupValidationResult> {
    if (!encryptedEnvelopeString || typeof encryptedEnvelopeString !== 'string') {
      return {
        isValid: false,
        errors: ['Empty or invalid backup payload.'],
        warnings: [],
      };
    }

    if (!passphrase || passphrase.trim().length === 0) {
      return {
        isValid: false,
        errors: ['Password is required to decrypt this backup.'],
        warnings: [],
      };
    }

    let parsedEnvelope: any;
    try {
      parsedEnvelope = JSON.parse(encryptedEnvelopeString);
    } catch {
      return {
        isValid: false,
        errors: ['The selected file is not a valid JSON or encrypted Nyvessa backup.'],
        warnings: [],
      };
    }

    // Check envelope headers
    if (!(parsedEnvelope.nyvessaEnvelope || parsedEnvelope.lumaEnvelope) || !parsedEnvelope.encryption) {
      return {
        isValid: false,
        errors: [
          'Invalid backup envelope format. Please ensure you selected a genuine .enc backup file.',
        ],
        warnings: [],
      };
    }

    if (parsedEnvelope.formatVersion > CURRENT_BACKUP_FORMAT_VERSION) {
      return {
        isValid: false,
        errors: [
          `This backup was created by a newer version of the app (v${parsedEnvelope.appVersion || parsedEnvelope.formatVersion}). Please update Nyvessa before restoring it.`,
        ],
        warnings: [],
      };
    }

    // Decrypt using PBKDF2 + AES-256-GCM (honor envelope iteration count)
    let decryptedJson: string;
    try {
      decryptedJson = await CryptoService.decryptPayload(
        {
          version: 1,
          algorithm: 'AES-256-GCM',
          ivHex: parsedEnvelope.encryption.ivHex,
          saltHex: parsedEnvelope.encryption.saltHex,
          ciphertextHex: parsedEnvelope.ciphertextHex,
          createdAt: parsedEnvelope.createdAtIso || new Date().toISOString(),
          checksumSha256: parsedEnvelope.checksumSha256,
          iterations: parsedEnvelope.encryption.iterations,
        } as Parameters<typeof CryptoService.decryptPayload>[0],
        passphrase.trim()
      );
    } catch (err: any) {
      const msg = err?.message || '';
      if (
        msg.includes('Integrity verification failed') ||
        msg.includes('operation-specific reason') ||
        msg.includes('tag') ||
        msg.includes('decrypt')
      ) {
        return {
          isValid: false,
          errors: ['Incorrect password or corrupted backup file.'],
          warnings: [],
        };
      }
      return {
        isValid: false,
        errors: [`Decryption failed: ${msg || 'Authentication tag mismatch'}`],
        warnings: [],
      };
    }

    // Parse decrypted JSON package
    let backupPackage: any;
    try {
      backupPackage = JSON.parse(decryptedJson);
    } catch {
      return {
        isValid: false,
        errors: ['Decrypted data is corrupted or not valid JSON.'],
        warnings: [],
      };
    }

    // Validate structure & foreign key references
    return BackupValidator.validate(backupPackage);
  }

  /**
   * Safely restores a validated BackupPackage into SQLite and updates local store.
   * Employs safety snapshotting: if ANY query fails, rolls back completely.
   */
  public static async restoreValidatedBackup(backupPackage: BackupPackage): Promise<void> {
    const { isValid, errors } = BackupValidator.validate(backupPackage);
    if (!isValid) {
      throw new Error(`Cannot restore invalid backup: ${errors.join(', ')}`);
    }

    const { transactions, accounts, categories, budgets, merchantRules } = backupPackage.data;

    // 1. Take safety snapshot of current SQLite binary, persisted so it
    // survives even a process death mid-restore. Without a snapshot there
    // is no rollback — abort instead of risking data.
    let safetySnapshot: Uint8Array | null = null;
    try {
      safetySnapshot = await SQLiteEngine.exportDatabase();
      await saveRestoreSafetySnapshot(safetySnapshot);
    } catch (err) {
      throw new Error('Could not create a safety snapshot. Restore aborted — your current data was not touched.');
    }

    let committed = false;
    try {
      const db = await SQLiteEngine.getDB();

      // Temporarily disable foreign keys during bulk replacement
      db.run('PRAGMA foreign_keys = OFF;');

      await SQLiteEngine.transaction(async () => {
        // Clear only tables present in the backup package. A hand-crafted
        // package missing budgets/merchant_rules must not wipe those tables.
        const data = (backupPackage as unknown as { data?: Record<string, unknown> }).data || {};
        db.run('DELETE FROM transactions;');
        db.run('DELETE FROM accounts;');
        db.run('DELETE FROM categories;');
        if (Array.isArray(data.budgets)) db.run('DELETE FROM budgets;');
        if (Array.isArray(data.merchantRules)) db.run('DELETE FROM merchant_rules;');

        // 1. Insert Categories
        if (categories && categories.length > 0) {
          const stmt = db.prepare(`
            INSERT INTO categories (id, name, parent_id, icon, color, type, is_default, subcategories_json, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `);
          for (const c of categories) {
            stmt.run([
              c.id,
              c.name,
              c.parentId || null,
              c.icon,
              c.color,
              c.type,
              c.isDefault ? 1 : 0,
              JSON.stringify(c.subcategories || []),
              c.createdAt || Date.now(),
              c.updatedAt || Date.now(),
            ]);
          }
          stmt.free();
        }

        // 2. Insert Accounts — preserve raw initial_balance_paise so the
        // ledger-derived balance is NOT double-counted on restore.
        if (accounts && accounts.length > 0) {
          const stmt = db.prepare(`
            INSERT INTO accounts (id, name, type, masked_identifier, bank_name, initial_balance_paise, balance_paise, currency, is_active, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `);
          for (const a of accounts) {
            const aAny = a as typeof a & { initialBalancePaise?: number };
            // Strict paise boundary: prefer the preserved raw seed; never
            // float-derive. A missing/unreadable seed aborts (no fabrication).
            const initialPaise =
              typeof aAny.initialBalancePaise === 'number'
                ? Math.round(aAny.initialBalancePaise)
                : typeof a.balancePaise === 'number'
                  ? Math.round(a.balancePaise)
                  : parseRupeesToPaise(a.balance ?? 0);
            if (initialPaise === null || !Number.isSafeInteger(initialPaise)) {
              throw new Error(`Restore aborted: account "${a.id}" has an unreadable opening balance.`);
            }
            // balance_paise is informational (getAccounts derives); seed it
            // with initial so a pre-ledger read is sane.
            stmt.run([
              a.id,
              a.name,
              a.type,
              a.maskedIdentifier || null,
              a.bankName || null,
              initialPaise,
              initialPaise,
              a.currency || backupPackage.currency || 'INR',
              a.isActive !== false ? 1 : 0,
              a.createdAt || Date.now(),
              a.updatedAt || Date.now(),
            ]);
          }
          stmt.free();
        }

        // 3. Insert Merchant Rules
        if (merchantRules && merchantRules.length > 0) {
          const stmt = db.prepare(`
            INSERT INTO merchant_rules (id, merchant_pattern, category_id, subcategory_id, confidence, match_count, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
          `);
          for (const r of merchantRules) {
            stmt.run([
              r.id,
              r.merchantPattern,
              r.categoryId,
              r.subcategoryId || null,
              r.confidence || 1.0,
              1,
              Date.now(),
            ]);
          }
          stmt.free();
        }

        // 4. Insert Budgets
        if (budgets && budgets.length > 0) {
          const stmt = db.prepare(`
            INSERT INTO budgets (id, name, amount_paise, period, category_id, start_date, end_date, is_active, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `);
          for (const b of budgets) {
            const bPaise =
              typeof b.amountPaise === 'number'
                ? Math.round(b.amountPaise)
                : parseRupeesToPaise(b.amount ?? 0);
            if (bPaise === null || !Number.isSafeInteger(bPaise) || bPaise <= 0) {
              throw new Error(`Restore aborted: budget "${b.id}" has an unreadable amount.`);
            }
            stmt.run([
              b.id,
              b.name,
              bPaise,
              b.period || 'monthly',
              b.categoryId || null,
              b.startDate || null,
              b.endDate || null,
              b.isActive !== false ? 1 : 0,
              b.createdAt || Date.now(),
              b.updatedAt || Date.now(),
            ]);
          }
          stmt.free();
        }

        // 5. Insert Transactions
        if (transactions && transactions.length > 0) {
          const stmt = db.prepare(`
            INSERT INTO transactions (
              id, amount_paise, type, merchant, category_id, subcategory_id,
              account_id, to_account_id, payment_method, transaction_date, transaction_time,
              timestamp, reference_number, upi_id, notes, tags_json, source, raw_payload, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `);
          for (const t of transactions) {
            const tPaise =
              typeof t.amountPaise === 'number'
                ? Math.round(t.amountPaise)
                : parseRupeesToPaise(t.amount ?? 0);
            // Mirrors validator semantics: zero is warned-but-restorable,
            // negative/unreadable is not.
            if (tPaise === null || !Number.isSafeInteger(tPaise) || tPaise < 0) {
              throw new Error(`Restore aborted: transaction "${t.id}" has an unreadable amount.`);
            }
            stmt.run([
              t.id,
              tPaise,
              t.type,
              t.merchant,
              t.categoryId,
              t.subcategoryId || null,
              t.accountId,
              t.toAccountId || null,
              t.paymentMethod || 'Other',
              t.date,
              t.time || '12:00',
              t.timestamp || Date.now(),
              t.referenceNumber || null,
              t.upiId || null,
              t.notes || null,
              JSON.stringify(t.tags || []),
              t.source || 'manual',
              t.rawPayload || null,
              t.createdAt || Date.now(),
              t.createdAt || Date.now(),
            ]);
          }
          stmt.free();
        }

        // ---- Pre-commit checks (0.6.3): everything below throws BEFORE the
        // transaction commits, so a violation rolls back to the pre-restore
        // state and the safety snapshot path takes over. A restore must NEVER
        // leave a partially valid ledger.
        const countOf = (table: string): number => {
          const r = db.exec(`SELECT COUNT(*) as c FROM ${table};`);
          return (r[0]?.values[0]?.[0] as number) ?? -1;
        };
        const fkBad = db.exec('PRAGMA foreign_key_check;');
        if (fkBad.length > 0 && (fkBad[0]?.values?.length || 0) > 0) {
          throw new Error(
            `Restore aborted: foreign-key integrity check failed (${fkBad[0]?.values?.length} violation(s)).`
          );
        }
        if (countOf('transactions') !== transactions.length) {
          throw new Error(
            `Restore aborted: transaction consistency check failed (expected ${transactions.length}, staged ${countOf('transactions')}).`
          );
        }
        if (countOf('accounts') !== accounts.length) {
          throw new Error('Restore aborted: account consistency check failed.');
        }
        if (countOf('categories') !== categories.length) {
          throw new Error('Restore aborted: category consistency check failed.');
        }
        if (Array.isArray(budgets) && countOf('budgets') !== budgets.length) {
          throw new Error('Restore aborted: budget consistency check failed.');
        }
        if (Array.isArray(merchantRules) && countOf('merchant_rules') !== merchantRules.length) {
          throw new Error('Restore aborted: merchant-rule consistency check failed.');
        }
        // Ledger sanity on staged rows: integer paise, no negatives, every
        // leg references a staged account, transfers carry a source leg.
        const badMoney = db.exec(
          `SELECT COUNT(*) as c FROM transactions WHERE amount_paise IS NULL OR amount_paise < 0 OR account_id IS NULL OR type NOT IN ('expense','income','transfer');`
        );
        if (((badMoney[0]?.values[0]?.[0] as number) ?? 1) !== 0) {
          throw new Error('Restore aborted: ledger invariant check failed on staged transactions.');
        }
        const orphanLegs = db.exec(
          `SELECT COUNT(*) as c FROM transactions t LEFT JOIN accounts a ON a.id = t.account_id WHERE a.id IS NULL;`
        );
        if (((orphanLegs[0]?.values[0]?.[0] as number) ?? 1) !== 0) {
          throw new Error('Restore aborted: staged transactions reference missing accounts.');
        }
        const orphanDest = db.exec(
          `SELECT COUNT(*) as c FROM transactions t LEFT JOIN accounts a ON a.id = t.to_account_id WHERE t.to_account_id IS NOT NULL AND a.id IS NULL;`
        );
        if (((orphanDest[0]?.values[0]?.[0] as number) ?? 1) !== 0) {
          throw new Error('Restore aborted: staged transfers reference missing destination accounts.');
        }
        const orphanCat = db.exec(
          `SELECT COUNT(*) as c FROM transactions t LEFT JOIN categories c ON c.id = t.category_id WHERE t.category_id IS NOT NULL AND t.category_id != '' AND c.id IS NULL;`
        );
        if (((orphanCat[0]?.values[0]?.[0] as number) ?? 1) !== 0) {
          throw new Error('Restore aborted: staged transactions reference missing categories.');
        }
      });

      // Re-enable foreign key constraints
      db.run('PRAGMA foreign_keys = ON;');
      committed = true;
      await clearRestoreSafetySnapshot();

      // 6. Restore user preferences if provided
      if (backupPackage.userPreferences) {
        const p = backupPackage.userPreferences;
        useAppStore.getState().updateSettings({
          currency: p.currency || 'INR',
          currencySymbol: p.currencySymbol || '₹',
          monthlyIncome: p.monthlyIncome || 0,
          monthlyBudget: p.monthlyBudget || 0,
          smartCategoryLearning: p.smartCategoryLearning ?? true,
          maskSensitiveData: p.maskSensitiveData ?? true,
          hapticsEnabled: p.hapticsEnabled ?? true,
        });
      }

      // 7. Refresh all reactive stores. The database is already committed;
      // a refresh failure must NEVER trigger a rollback of good data.
      // Verify counts before declaring success.
      try {
        await useTransactionStore.getState().loadAllData();
        const verifyTx = await TransactionRepository.getTransactions();
        if (verifyTx.length !== transactions.length) {
          throw new Error(
            `Restore verification failed: expected ${transactions.length} transactions, found ${verifyTx.length}.`
          );
        }
      } catch (refreshErr) {
        console.error('Restore committed but store refresh failed:', refreshErr);
        throw new Error('Backup restored, but the display could not refresh. Restart the app to see your data.');
      }
    } catch (restoreErr) {
      try {
        // Always restore FK enforcement, even on failure paths.
        (await SQLiteEngine.getDB()).run('PRAGMA foreign_keys = ON;');
      } catch {
        // ignore — engine defaults to ON at init
      }
      if (!committed) {
        console.error('Database restore error, executing rollback from safety snapshot:', restoreErr);
        if (safetySnapshot) {
          try {
            await SQLiteEngine.restoreDatabase(safetySnapshot);
            await useTransactionStore.getState().loadAllData();
          } catch (rollbackErr) {
            console.error('Safety snapshot recovery error:', rollbackErr);
          }
        }
        throw new Error(
          'The backup could not be restored. Your current data was safely preserved and not changed.'
        );
      }
      throw restoreErr;
    }
  }
}
