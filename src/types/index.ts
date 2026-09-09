export type TransactionType = 'expense' | 'income' | 'transfer';

export type PaymentMethod = 'UPI' | 'Card' | 'Cash' | 'Bank' | 'Other';

/**
 * v0.5.1 concept separation (additive — persisted `payment_method` values
 * above are NOT renamed; migration would be required for that).
 * Account type ≠ payment rail ≠ ingestion source ≠ evidence.
 */
export type PaymentRail = 'upi' | 'card' | 'cash' | 'bank_transfer' | 'direct_debit' | 'other' | 'unknown';
export type IngestionSource =
  | 'manual' | 'screenshot' | 'share' | 'statement' | 'imported' | 'split' | 'other';
export type EvidenceSource =
  | 'ocr' | 'user_entered' | 'statement_row' | 'screenshot_region' | 'inferred' | 'learned';

/** Persisted payment_method 'Other' is the explicit unknown rail. */
export const PAYMENT_RAIL_OF_METHOD: Record<PaymentMethod, PaymentRail> = {
  UPI: 'upi',
  Card: 'card',
  Cash: 'cash',
  Bank: 'bank_transfer',
  Other: 'unknown',
};

export type TransactionSource = 'manual' | 'upi_share' | 'screenshot' | 'statement';

export type AccountType = 'bank' | 'upi' | 'credit_card' | 'cash' | 'savings' | 'other';

export type BudgetPeriod = 'monthly' | 'weekly' | 'daily';

export type SortOption = 'date-desc' | 'date-asc' | 'amount-desc' | 'amount-asc' | 'merchant-asc';

export type AppTheme = 'aurora' | 'ivory' | 'custom' | 'system' | 'dark' | 'light';

export type AccentColorId =
  | 'emerald'
  | 'electric_blue'
  | 'violet'
  | 'coral'
  | 'amber'
  | 'rose'
  | 'cyan'
  | 'gold'
  | 'indigo'
  | 'mint';

export type BackgroundMood = 'deep' | 'neutral' | 'warm' | 'cool' | 'obsidian';
export type AmbientIntensity = 'low' | 'medium' | 'high';
export type GlassIntensity = 'minimal' | 'balanced' | 'expressive';
export type CornerStyle = 'soft' | 'balanced' | 'sharp';

export interface CustomThemeConfig {
  accentColor: AccentColorId;
  backgroundMood: BackgroundMood;
  ambientIntensity: AmbientIntensity;
  glassIntensity: GlassIntensity;
  cornerStyle: CornerStyle;
}

export interface Category {
  id: string;
  name: string;
  parentId?: string | null;
  icon: string;
  color: string;
  type: 'expense' | 'income';
  isDefault: boolean;
  subcategories: string[];
  createdAt: number;
  updatedAt?: number;
}

export interface Account {
  id: string;
  name: string;
  type: AccountType;
  maskedIdentifier?: string;
  accountNumberMask?: string;
  bankName?: string;
  balance: number; // in Rupees
  balancePaise: number; // in minor units (paise)
  /** Opening seed at account creation (paise). Basis for historical reconstruction. */
  initialBalancePaise?: number;
  currency: string;
  isActive: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface Transaction {
  id: string;
  amount: number; // in Rupees
  amountPaise: number; // in integer paise (1 Rupee = 100 paise)
  type: TransactionType;
  merchant: string;
  categoryId: string;
  subcategoryId?: string;
  accountId: string;
  toAccountId?: string;
  paymentMethod: PaymentMethod;
  date: string; // YYYY-MM-DD
  time: string; // HH:mm:ss or HH:mm
  timestamp: number; // Epoch milliseconds
  referenceNumber?: string;
  upiId?: string;
  notes?: string;
  tags?: string[];
  source: TransactionSource;
  rawPayload?: string;
  createdAt: number;
  updatedAt: number;
}

export interface Budget {
  id: string;
  name: string;
  amount: number; // in Rupees
  amountPaise: number; // in integer paise
  period: BudgetPeriod;
  categoryId?: string; // Optional: null/empty means overall monthly budget
  startDate?: string;
  endDate?: string;
  spentAmount: number;
  spentAmountPaise: number;
  isActive: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface MerchantRule {
  id: string;
  merchantPattern: string; // Lowercase search token
  categoryId: string;
  subcategoryId?: string;
  confidence: number;
  matchCount: number;
  updatedAt: number;
}

export interface ExtractedTransaction {
  id?: string;
  amount: number;
  amountPaise?: number;
  type?: TransactionType;
  merchant: string;
  suggestedCategoryId: string;
  suggestedSubcategoryId?: string;
  paymentMethod: PaymentMethod;
  date: string;
  time: string;
  isDateDetected?: boolean;
  isTimeDetected?: boolean;
  referenceNumber?: string;
  upiId?: string;
  paymentApp?: string;
  bank?: string;
  accountNumberMask?: string;
  appSource?: string;
  confidence: number;
  confidenceDetails?: {
    amount?: number;
    merchant?: number;
    date?: number;
    time?: number;
    payment?: number;
    reference?: number;
  };
  rawText: string;
  imagePreviewUri?: string;
  isDuplicate?: boolean;
  duplicateOfId?: string;
  duplicateMessage?: string;
  receiptMeta?: {
    sourceType?: 'receipt' | 'payment_screenshot' | 'document';
    subtotal?: number;
    tax?: number;
    discount?: number;
    gstin?: string;
    invoiceNumber?: string;
    ocrConfidence?: number;
    ocrPasses?: number;
    usedDevanagari?: boolean;
    processingMs?: number;
    /** Self-transfer language detected — hint Review, never auto-resolve. */
    transferSuspected?: boolean;
    /** Engines that contributed fields (e.g. ['mlkit','paddle']). Meta only. */
    fusedFrom?: string[];
    /** Engines disagreed or a fallback ran weak: Review highlights fields. */
    needsCloserCheck?: boolean;
    /** Explicit actor/direction reasoning for payment screenshots. */
    directionEvidence?: {
      direction: 'expense' | 'income' | 'transfer' | 'unknown';
      confidence: number;
      evidence: string[];
      needsConfirmation: boolean;
    };
    /** Region provenance per field (amount/merchant/date/reference/payment).
     * Spatial hint for review copy only — never engine names. */
    fieldRegions?: Partial<Record<'amount' | 'merchant' | 'date' | 'reference' | 'payment', string>>;
    /** Exact page-fraction normalized bounding boxes for interactive receipt overlay highlighting */
    fieldBoundingBoxes?: Partial<Record<'amount' | 'merchant' | 'date' | 'reference' | 'payment', { x0: number; y0: number; x1: number; y1: number }>>;
    /** DEV-only extraction diagnostics (never populated in prod builds). */
    debug?: {
      topAmountCandidates?: unknown;
      merchantCandidates?: unknown;
      dateCandidates?: unknown;
      hadSpatialEvidence?: boolean;
    };
  };
}

export type ActiveTab = 'dashboard' | 'transactions' | 'capture' | 'insights' | 'settings';

export interface TransactionFilter {
  query?: string;
  type?: 'all' | TransactionType;
  categoryId?: string;
  accountId?: string;
  paymentMethod?: string;
  startDate?: string;
  endDate?: string;
  minAmount?: number;
  maxAmount?: number;
}

export type AppLanguage = 'en' | 'hi' | 'mr';

export interface AppSettings {
  language?: AppLanguage;
  currency: string;
  currencySymbol: string;
  theme: AppTheme;
  isBiometricEnabled: boolean;
  isPinLocked: boolean;
  pinHash?: string;
  autoLockMinutes: number; // 0 = immediately, 1, 5, 15, -1 = never
  isScreenPrivacyEnabled?: boolean;
  darkMode: boolean;
  deleteScreenshotAfterScan: boolean;
  autoBackupEnabled: boolean;
  backupWifiOnly: boolean;
  backupFrequency: 'daily' | 'weekly' | 'monthly';
  userName?: string;
  userBio?: string;
  userAvatar?: string;
  primaryAccountId?: string;
  startingBalance?: number;
  monthlyIncome: number;
  monthlyBudget: number;
  hapticsEnabled?: boolean;
  maskSensitiveData?: boolean;
  smartCategoryLearning?: boolean;
  hasCompletedOnboarding?: boolean;
  customThemeConfig?: CustomThemeConfig;
}
