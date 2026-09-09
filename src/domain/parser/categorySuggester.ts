import type { CategorySuggestion } from './categorySuggesterTypes';

// Deterministic Built-in Indian Merchant Keyword Dictionary
const BUILTIN_CATEGORY_RULES: Array<{
  keywords: string[];
  categoryId: string;
  subcategoryId?: string;
}> = [
  // Food & Dining
  {
    keywords: ['swiggy', 'zomato', 'mcdonald', 'starbucks', 'domino', 'kfc', 'burger king', 'pizza hut', 'subway', 'chai point', 'chaayos', 'blue tokai', 'third wave', 'eatclub', 'zepto', 'blinkit', 'instamart', 'bigbasket', 'bb daily', 'nature basket', 'supermarket', 'smart bazaar', 'spencer', 'more retail', 'grocer', 'restaurant', 'cafe', 'bakers', 'bakery', 'sweets', 'haldiram', 'dhaba'],
    categoryId: 'cat_food',
    subcategoryId: 'Dining & Cafes',
  },
  // Transport & Commute
  {
    keywords: ['uber', 'ola', 'rapido', 'metro', 'dmrc', 'bmrc', 'namma metro', 'irctc', 'redbus', 'abhibus', 'makemytrip', 'easemytrip', 'goibibo', 'indigo', 'air india', 'fastag', 'iocl', 'bpcl', 'hpcl', 'shell petrol', 'petrol pump', 'fuel', 'auto', 'toll'],
    categoryId: 'cat_transport',
    subcategoryId: 'Cab & Transit',
  },
  // Bills & Utilities
  {
    keywords: ['bescom', 'tneb', 'mseb', 'tata power', 'adani electricity', 'airtel', 'jio', 'vodafone', 'vi prepaid', 'vi postpaid', 'bsnl', 'broadband', 'act fibernet', 'hathway', 'tata play', 'dish tv', 'sun direct', 'gas cylinder', 'indane', 'bharat gas', 'hp gas', 'water supply', 'maintenance', 'electricity'],
    categoryId: 'cat_bills',
    subcategoryId: 'Utilities',
  },
  // Entertainment & Streaming
  {
    keywords: ['netflix', 'spotify', 'prime video', 'amazon prime', 'hotstar', 'disney', 'youtube premium', 'apple music', 'bookmyshow', 'pvr', 'inox', 'cinepolis', 'playstation', 'steam', 'sony liv', 'zee5'],
    categoryId: 'cat_entertainment',
    subcategoryId: 'Streaming & Movies',
  },
  // Shopping & E-Commerce
  {
    keywords: ['amazon', 'flipkart', 'myntra', 'ajio', 'nykaa', 'tata cliq', 'zara', 'h&m', 'uniqlo', 'decathlon', 'ikea', 'croma', 'reliance digital', 'lifestyle', 'westside', 'trends', 'meesho'],
    categoryId: 'cat_shopping',
    subcategoryId: 'Online Shopping',
  },
  // Health, Fitness & Pharmacy
  {
    keywords: ['apollo', 'pharmeasy', '1mg', 'tata 1mg', 'medplus', 'netmeds', 'cult.fit', 'cult fit', 'cult gym', 'gold gym', 'anytime fitness', 'hospital', 'clinic', 'diagnostics', 'dr lal', 'practo'],
    categoryId: 'cat_health',
    subcategoryId: 'Pharmacy & Fitness',
  },
  // Investment & Wealth
  {
    keywords: ['zerodha', 'groww', 'kuvera', 'coin', 'smallcase', 'angel one', 'upstox', 'indmoney', 'etmoney', 'motilal oswal', 'sip', 'mutual fund', 'ppfas', 'uti', 'sbi mutual', 'hdfc mutual'],
    categoryId: 'cat_investment',
    subcategoryId: 'Mutual Funds & Stocks',
  },
  // Salary & Income
  {
    keywords: ['salary', 'payroll', 'acme corp', 'infosys', 'tcs', 'wipro', 'google india', 'microsoft', 'accenture', 'cognizant', 'stipend', 'bonus', 'dividend', 'interest credited'],
    categoryId: 'cat_salary',
    subcategoryId: 'Monthly Salary',
  },
];

/**
 * Deterministically suggests a category for a merchant without external AI.
 * First queries SQLite learned merchant rules, then checks built-in dictionary.
 */
export async function suggestCategoryForMerchant(merchant: string): Promise<CategorySuggestion> {
  const normMerchant = merchant.toLowerCase().trim();
  if (!normMerchant) {
    // Unknown merchant stays uncategorized — never default to Food.
    return { categoryId: '', confidence: 0 };
  }

  // 1. Check SQLite user-learned rules (lazy import keeps the parser layer
  // independent of the DB stack at module scope)
  try {
    const { TransactionRepository } = await import('../../database/repositories/TransactionRepository');
    const learnedCatId = await TransactionRepository.getLearnedCategory(normMerchant);
    if (learnedCatId) {
      return {
        categoryId: learnedCatId,
        confidence: 0.98,
      };
    }
  } catch {
    // DB unavailable (e.g. during pure parser tests); fall through to dictionary
  }

  // 2. Check Built-in Dictionary
  for (const rule of BUILTIN_CATEGORY_RULES) {
    for (const kw of rule.keywords) {
      if (normMerchant.includes(kw) || kw.includes(normMerchant)) {
        return {
          categoryId: rule.categoryId,
          subcategoryId: rule.subcategoryId,
          confidence: 0.9,
        };
      }
    }
  }

  // No evidence: leave uncategorized for the user to confirm.
  return {
    categoryId: '',
    confidence: 0,
  };
}

/**
 * Synchronous / deterministic category suggestion for statement parsing.
 */
export function suggestCategoryForTransaction(params?: {
  merchant?: string;
  rawText?: string;
  type?: 'expense' | 'income' | 'transfer';
}): { categoryId: string; subcategoryId?: string; categoryName?: string; confidence: number } {
  if (!params) {
    return { categoryId: '', confidence: 0 };
  }

  const combined = `${params.merchant || ''} ${params.rawText || ''}`.toLowerCase();

  // If income type
  if (params.type === 'income') {
    if (combined.includes('interest')) {
      return { categoryId: 'cat_investment', subcategoryId: 'Interest', categoryName: 'Investments', confidence: 0.95 };
    }
    if (combined.includes('dividend')) {
      return { categoryId: 'cat_investment', subcategoryId: 'Dividends', categoryName: 'Investments', confidence: 0.95 };
    }
    if (combined.includes('salary') || combined.includes('payroll') || combined.includes('neft-cr')) {
      return { categoryId: 'cat_salary', subcategoryId: 'Monthly Salary', categoryName: 'Salary', confidence: 0.95 };
    }
    return { categoryId: 'cat_salary', subcategoryId: 'Income', categoryName: 'Income', confidence: 0.8 };
  }

  // Check built-in dictionary
  for (const rule of BUILTIN_CATEGORY_RULES) {
    for (const kw of rule.keywords) {
      if (combined.includes(kw)) {
        return {
          categoryId: rule.categoryId,
          subcategoryId: rule.subcategoryId,
          confidence: 0.9,
        };
      }
    }
  }

  return {
    categoryId: '',
    confidence: 0,
  };
}

