import { Account, Category, MerchantRule } from '../types';

export const SEED_CATEGORIES: Category[] = [
  {
    id: 'cat_food',
    name: 'Food & Dining',
    parentId: null,
    icon: 'Utensils',
    color: '#F59E0B', // Amber
    type: 'expense',
    isDefault: true,
    subcategories: ['Dining Out', 'Groceries', 'Food Delivery', 'Cafes & Snacks'],
    createdAt: 1704067200000,
  },
  {
    id: 'cat_transport',
    name: 'Transportation',
    parentId: null,
    icon: 'Car',
    color: '#3B82F6', // Blue
    type: 'expense',
    isDefault: true,
    subcategories: ['Fuel & Petrol', 'Cab & Auto', 'Metro & Bus', 'Vehicle Service'],
    createdAt: 1704067200000,
  },
  {
    id: 'cat_shopping',
    name: 'Shopping',
    parentId: null,
    icon: 'ShoppingBag',
    color: '#EC4899', // Pink
    type: 'expense',
    isDefault: true,
    subcategories: ['Clothing', 'Electronics', 'Home & Kitchen', 'Personal Care'],
    createdAt: 1704067200000,
  },
  {
    id: 'cat_bills',
    name: 'Bills & Utilities',
    parentId: null,
    icon: 'Zap',
    color: '#8B5CF6', // Purple
    type: 'expense',
    isDefault: true,
    subcategories: ['Electricity', 'Mobile Recharge', 'Broadband Internet', 'Gas & Water', 'Rent'],
    createdAt: 1704067200000,
  },
  {
    id: 'cat_health',
    name: 'Health & Medical',
    parentId: null,
    icon: 'HeartPulse',
    color: '#EF4444', // Red
    type: 'expense',
    isDefault: true,
    subcategories: ['Medicines & Pharmacy', 'Doctor Consultation', 'Lab Tests', 'Fitness & Gym'],
    createdAt: 1704067200000,
  },
  {
    id: 'cat_entertainment',
    name: 'Entertainment',
    parentId: null,
    icon: 'Film',
    color: '#10B981', // Emerald
    type: 'expense',
    isDefault: true,
    subcategories: ['Movies & Events', 'Streaming Subscriptions', 'Gaming', 'Outings'],
    createdAt: 1704067200000,
  },
  {
    id: 'cat_education',
    name: 'Education',
    parentId: null,
    icon: 'GraduationCap',
    color: '#6366F1', // Indigo
    type: 'expense',
    isDefault: true,
    subcategories: ['Courses & Books', 'Tuition & Fees', 'Stationery'],
    createdAt: 1704067200000,
  },
  {
    id: 'cat_investment',
    name: 'Investments',
    parentId: null,
    icon: 'TrendingUp',
    color: '#14B8A6', // Teal
    type: 'expense',
    isDefault: true,
    subcategories: ['Mutual Funds', 'Stocks', 'Fixed Deposit', 'Gold & SGB'],
    createdAt: 1704067200000,
  },
  {
    id: 'cat_salary',
    name: 'Salary & Earnings',
    parentId: null,
    icon: 'Briefcase',
    color: '#10B981', // Emerald
    type: 'income',
    isDefault: true,
    subcategories: ['Monthly Salary', 'Performance Bonus', 'Reimbursements'],
    createdAt: 1704067200000,
  },
  {
    id: 'cat_freelance',
    name: 'Freelance & Business',
    parentId: null,
    icon: 'Laptop',
    color: '#3B82F6', // Blue
    type: 'income',
    isDefault: true,
    subcategories: ['Client Payments', 'Consulting Fees', 'Royalties'],
    createdAt: 1704067200000,
  },
  {
    id: 'cat_other_income',
    name: 'Other Income',
    parentId: null,
    icon: 'Gift',
    color: '#8B5CF6', // Purple
    type: 'income',
    isDefault: true,
    subcategories: ['Cashback & Rewards', 'Bank Interest', 'Dividends', 'Gifts'],
    createdAt: 1704067200000,
  },
  {
    id: 'cat_other',
    name: 'General & Others',
    parentId: null,
    icon: 'Layers',
    color: '#6B7280', // Gray
    type: 'expense',
    isDefault: true,
    subcategories: ['Miscellaneous', 'Donations', 'ATM Cash Withdrawal'],
    createdAt: 1704067200000,
  },
];

export const SEED_ACCOUNTS: Account[] = [
  {
    id: 'acc_primary_bank',
    name: 'Primary Bank',
    type: 'bank',
    maskedIdentifier: undefined,
    accountNumberMask: undefined,
    bankName: undefined,
    balance: 0,
    balancePaise: 0,
    currency: 'INR',
    isActive: true,
    createdAt: 1704067200000,
    updatedAt: 1704067200000,
  },
  {
    id: 'acc_upi_wallet',
    name: 'UPI / Wallet',
    type: 'upi',
    maskedIdentifier: undefined,
    accountNumberMask: undefined,
    bankName: undefined,
    balance: 0,
    balancePaise: 0,
    currency: 'INR',
    isActive: true,
    createdAt: 1704067200000,
    updatedAt: 1704067200000,
  },
  {
    id: 'acc_cash',
    name: 'Cash in Hand',
    type: 'cash',
    maskedIdentifier: 'Cash',
    accountNumberMask: 'Cash',
    balance: 0,
    balancePaise: 0,
    currency: 'INR',
    isActive: true,
    createdAt: 1704067200000,
    updatedAt: 1704067200000,
  },
];

export const SEED_MERCHANT_RULES: Array<{ pattern: string; categoryId: string; subcategory?: string }> = [
  { pattern: 'swiggy', categoryId: 'cat_food', subcategory: 'Food Delivery' },
  { pattern: 'zomato', categoryId: 'cat_food', subcategory: 'Food Delivery' },
  { pattern: 'blinkit', categoryId: 'cat_food', subcategory: 'Groceries' },
  { pattern: 'zepto', categoryId: 'cat_food', subcategory: 'Groceries' },
  { pattern: 'instamart', categoryId: 'cat_food', subcategory: 'Groceries' },
  { pattern: 'uber', categoryId: 'cat_transport', subcategory: 'Cab & Auto' },
  { pattern: 'ola', categoryId: 'cat_transport', subcategory: 'Cab & Auto' },
  { pattern: 'rapido', categoryId: 'cat_transport', subcategory: 'Cab & Auto' },
  { pattern: 'petrol', categoryId: 'cat_transport', subcategory: 'Fuel & Petrol' },
  { pattern: 'amazon', categoryId: 'cat_shopping', subcategory: 'Electronics' },
  { pattern: 'flipkart', categoryId: 'cat_shopping', subcategory: 'Shopping' },
  { pattern: 'myntra', categoryId: 'cat_shopping', subcategory: 'Clothing' },
  { pattern: 'netflix', categoryId: 'cat_entertainment', subcategory: 'Streaming Subscriptions' },
  { pattern: 'spotify', categoryId: 'cat_entertainment', subcategory: 'Streaming Subscriptions' },
  { pattern: 'hotstar', categoryId: 'cat_entertainment', subcategory: 'Streaming Subscriptions' },
  { pattern: 'airtel', categoryId: 'cat_bills', subcategory: 'Mobile Recharge' },
  { pattern: 'jio', categoryId: 'cat_bills', subcategory: 'Mobile Recharge' },
  { pattern: 'bescom', categoryId: 'cat_bills', subcategory: 'Electricity' },
  { pattern: 'salary', categoryId: 'cat_salary', subcategory: 'Monthly Salary' },
];

/**
 * Isolated demo test transactions generator for development testing only.
 * NEVER executed on production startup.
 */
export const getDemoTransactionsForTesting = () => {
  const today = new Date();
  const getOffsetDate = (daysAgo: number) => {
    const d = new Date(today);
    d.setDate(d.getDate() - daysAgo);
    return d.toISOString().split('T')[0];
  };

  return [
    {
      id: 'tx_demo_001',
      amountPaise: 8500000,
      type: 'income' as const,
      merchant: 'Acme Corp Technologies',
      categoryId: 'cat_salary',
      subcategoryId: 'Monthly Salary',
      accountId: 'acc_primary_bank',
      paymentMethod: 'Bank' as const,
      date: getOffsetDate(10),
      time: '09:30',
      timestamp: new Date(`${getOffsetDate(10)}T09:30:00`).getTime(),
      referenceNumber: 'CMS-SAL-98412',
      source: 'manual' as const,
    },
    {
      id: 'tx_demo_002',
      amountPaise: 48000,
      type: 'expense' as const,
      merchant: 'Swiggy Gourmet',
      categoryId: 'cat_food',
      subcategoryId: 'Food Delivery',
      accountId: 'acc_upi_wallet',
      paymentMethod: 'UPI' as const,
      date: getOffsetDate(0),
      time: '13:15',
      timestamp: new Date(`${getOffsetDate(0)}T13:15:00`).getTime(),
      referenceNumber: '429108472910',
      upiId: 'swiggy@icici',
      source: 'upi_share' as const,
    },
  ];
};
