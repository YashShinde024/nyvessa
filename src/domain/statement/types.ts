import { PaymentMethod, TransactionType } from '../../types';

export type StatementFileType = 'csv' | 'xlsx' | 'xls' | 'pdf' | 'unknown';

export type DuplicateStatus = 'new' | 'possible_duplicate' | 'likely_duplicate';

export interface ColumnMapping {
  dateColumn: string;
  descriptionColumn: string;
  debitColumn?: string;
  creditColumn?: string;
  amountColumn?: string;
  typeColumn?: string;
  referenceColumn?: string;
  balanceColumn?: string;
  signConvention?: 'separate_columns' | 'signed_positive_credit' | 'signed_negative_debit' | 'type_column';
}

export interface SheetInfo {
  name: string;
  rowCount: number;
  columnNames: string[];
  isLikelyStatement: boolean;
}

export interface FileValidationResult {
  valid: boolean;
  fileType: StatementFileType;
  fileName: string;
  fileSizeBytes: number;
  mimeType?: string;
  error?: string;
  sheets?: SheetInfo[];
}

export interface NormalizedStatementTransaction {
  id: string;
  rowIndex: number;
  sourceFile: string;
  sheetName?: string;
  
  // Core Normalized Financials
  amount: number; // in Rupees
  amountPaise: number; // in integer Paise
  type: TransactionType; // 'expense' | 'income' | 'transfer'
  
  // Normalized Entity & Narration
  merchant: string;
  rawDescription: string;
  
  // Dates
  date: string; // YYYY-MM-DD
  time: string; // HH:mm
  timestamp: number; // epoch ms
  isDateAmbiguous?: boolean;
  
  // References & Balances
  referenceNumber?: string;
  balanceAfter?: number;
  balanceAfterPaise?: number;
  accountHint?: string;
  
  // Categorization
  categoryId: string;
  subcategoryId?: string;
  categoryName?: string;
  isCategoryAutoLearned?: boolean;
  paymentMethod: PaymentMethod;
  
  // Flags & Classification
  isTransferSuspect?: boolean;
  transferReason?: string;
  
  // Duplicate Detection
  duplicateStatus: DuplicateStatus;
  duplicateScore: number; // 0 (unique) to 1.0 (exact duplicate)
  duplicateReason?: string;
  matchedExistingTxId?: string;
  
  // User Selection & Edit Status
  selected: boolean;
  isEdited?: boolean;
  originalValues?: {
    merchant: string;
    amount: number;
    type: TransactionType;
    categoryId: string;
    date: string;
  };
}

export interface StatementParseSummary {
  totalFound: number;
  selectedCount: number;
  expensesCount: number;
  incomeCount: number;
  transfersCount: number;
  duplicatesCount: number;
  likelyDuplicatesCount: number;
  possibleDuplicatesCount: number;
  totalExpensePaise: number;
  totalIncomePaise: number;
  totalExpenseRupees: number;
  totalIncomeRupees: number;
}

export interface StatementParseResult {
  success: boolean;
  fileName: string;
  fileType: StatementFileType;
  fileSizeBytes: number;
  sheets?: SheetInfo[];
  selectedSheet?: string;
  detectedColumns?: ColumnMapping;
  requiresColumnMapping?: boolean;
  rawHeaders?: string[];
  sampleRows?: Record<string, string | number>[];
  transactions: NormalizedStatementTransaction[];
  summary: StatementParseSummary;
  documentKind?: string;
  error?: string;
}

export interface StatementImportProgress {
  stage: 'reading' | 'detecting' | 'parsing' | 'normalizing' | 'categorizing' | 'checking_duplicates' | 'importing_db' | 'done';
  progress: number; // 0.0 to 1.0
  current: number;
  total: number;
  message: string;
}
