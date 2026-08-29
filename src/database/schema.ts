/**
 * SQLite Database Schema for Smart Expense
 * Authoritative on-device relational data structure.
 * Storing money as integer minor units (amount_paise) where ₹1.00 = 100 paise.
 */

export const SCHEMA_V1_DDL = `
-- Smart Expense Local SQLite Schema V1

-- 1. Schema Migrations History
CREATE TABLE IF NOT EXISTS schema_migrations (
  version INTEGER PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  applied_at INTEGER NOT NULL
);

-- 2. Accounts
CREATE TABLE IF NOT EXISTS accounts (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  type TEXT CHECK(type IN ('bank', 'upi', 'credit_card', 'cash', 'savings', 'other')) NOT NULL,
  masked_identifier TEXT,
  bank_name TEXT,
  initial_balance_paise INTEGER NOT NULL DEFAULT 0,
  balance_paise INTEGER NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'INR',
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

-- 3. Categories (Hierarchical parent/child support)
CREATE TABLE IF NOT EXISTS categories (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  parent_id TEXT REFERENCES categories(id) ON DELETE RESTRICT,
  icon TEXT NOT NULL,
  color TEXT NOT NULL,
  type TEXT CHECK(type IN ('expense', 'income')) NOT NULL DEFAULT 'expense',
  is_default INTEGER NOT NULL DEFAULT 0,
  subcategories_json TEXT NOT NULL DEFAULT '[]',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

-- 4. Transactions (Authoritative Ledger)
CREATE TABLE IF NOT EXISTS transactions (
  id TEXT PRIMARY KEY NOT NULL,
  amount_paise INTEGER NOT NULL,
  type TEXT CHECK(type IN ('expense', 'income', 'transfer')) NOT NULL,
  merchant TEXT NOT NULL,
  category_id TEXT REFERENCES categories(id) ON DELETE RESTRICT,
  subcategory_id TEXT,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
  to_account_id TEXT REFERENCES accounts(id) ON DELETE RESTRICT,
  payment_method TEXT CHECK(payment_method IN ('UPI', 'Card', 'Cash', 'Bank', 'Other')) NOT NULL DEFAULT 'UPI',
  transaction_date TEXT NOT NULL, -- YYYY-MM-DD
  transaction_time TEXT NOT NULL, -- HH:mm:ss or HH:mm
  timestamp INTEGER NOT NULL,     -- Epoch ms for ordering
  reference_number TEXT,
  upi_id TEXT,
  notes TEXT,
  tags_json TEXT DEFAULT '[]',
  source TEXT CHECK(source IN ('manual', 'upi_share', 'screenshot', 'statement')) NOT NULL DEFAULT 'manual',
  raw_payload TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

-- 5. Performance Indexes
CREATE INDEX IF NOT EXISTS idx_tx_timestamp ON transactions(timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_tx_date ON transactions(transaction_date);
CREATE INDEX IF NOT EXISTS idx_tx_type ON transactions(type);
CREATE INDEX IF NOT EXISTS idx_tx_category ON transactions(category_id);
CREATE INDEX IF NOT EXISTS idx_tx_account ON transactions(account_id);
CREATE INDEX IF NOT EXISTS idx_tx_merchant ON transactions(merchant);
CREATE INDEX IF NOT EXISTS idx_cat_parent ON categories(parent_id);

-- 6. Budgets
CREATE TABLE IF NOT EXISTS budgets (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  amount_paise INTEGER NOT NULL,
  period TEXT CHECK(period IN ('monthly', 'weekly', 'daily')) NOT NULL DEFAULT 'monthly',
  category_id TEXT REFERENCES categories(id) ON DELETE CASCADE,
  start_date TEXT,
  end_date TEXT,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

-- 7. Merchant Rules (Smart Auto-Categorization)
CREATE TABLE IF NOT EXISTS merchant_rules (
  id TEXT PRIMARY KEY NOT NULL,
  merchant_pattern TEXT UNIQUE NOT NULL,
  category_id TEXT NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
  subcategory_id TEXT,
  confidence REAL NOT NULL DEFAULT 1.0,
  match_count INTEGER NOT NULL DEFAULT 1,
  updated_at INTEGER NOT NULL
);
`;
