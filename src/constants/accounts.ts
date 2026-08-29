import { Account } from '../types';

/**
 * Default account templates used as reference when no accounts exist.
 * These are structural definitions — all balances start at 0.
 * Actual balances are derived from the SQLite ledger at runtime.
 */
export const DEFAULT_ACCOUNTS: Account[] = [
  {
    id: 'acc_primary_bank',
    name: 'Primary Bank',
    type: 'bank',
    balance: 0,
    balancePaise: 0,
    currency: 'INR',
    isActive: true,
    createdAt: 1700000000000,
    updatedAt: 1700000000000,
  },
  {
    id: 'acc_upi_wallet',
    name: 'UPI Wallet',
    type: 'upi',
    balance: 0,
    balancePaise: 0,
    currency: 'INR',
    isActive: true,
    createdAt: 1700000000000,
    updatedAt: 1700000000000,
  },
  {
    id: 'acc_cash',
    name: 'Cash in Hand',
    type: 'cash',
    balance: 0,
    balancePaise: 0,
    currency: 'INR',
    isActive: true,
    createdAt: 1700000000000,
    updatedAt: 1700000000000,
  },
];
