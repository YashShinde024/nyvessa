import React, { useState } from 'react';
import {
  HelpCircle,
  Mail,
  Search,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  ShieldCheck,
  Smartphone,
  WifiOff,
  Cloud,
  X,
} from 'lucide-react';
import { BottomSheet } from '../ui/BottomSheet';
import { triggerHaptic } from '../../utils/haptics';
import { APP_CONFIG } from '../../constants/appConfig';

interface SupportFaqSheetProps {
  isOpen: boolean;
  onClose: () => void;
}

interface FaqItem {
  id: string;
  question: string;
  answer: string;
  category: 'privacy' | 'capture' | 'backup' | 'general';
}

const FAQ_DATA: FaqItem[] = [
  {
    id: 'faq_storage',
    category: 'privacy',
    question: 'Where is my financial data stored?',
    answer:
      'All your transactions, accounts, budgets, and insights are stored 100% locally on this device in an on-device SQLite database. No data is sent to external advertising or corporate servers.',
  },
  {
    id: 'faq_account',
    category: 'general',
    question: 'Do I need an account or login?',
    answer:
      `No. ${APP_CONFIG.APP_NAME} does not require accounts, phone numbers, or passwords. Your device is your personal vault.`,
  },
  {
    id: 'faq_offline',
    category: 'general',
    question: 'Does the app work completely offline?',
    answer:
      'Yes. All calculation engines, pattern matchers, categorization rules, and analytics operate fully offline with zero internet connectivity required.',
  },
  {
    id: 'faq_upi',
    category: 'capture',
    question: 'How does UPI & payment capture work?',
    answer:
      `When you share a payment receipt, screenshot, or SMS into ${APP_CONFIG.APP_NAME}, our deterministic on-device parser extracts the merchant, amount in Rupees, time, and reference code. Nothing leaves your phone.`,
  },
  {
    id: 'faq_ocr',
    category: 'capture',
    question: 'How does receipt OCR work?',
    answer:
      'Receipt images are analyzed in-memory directly on your device. You can verify and edit all extracted details before confirming the expense.',
  },
  {
    id: 'faq_backup',
    category: 'backup',
    question: 'How do backups work?',
    answer:
      'Backups are encrypted using AES-256-GCM with your personal passphrase. You can export an encrypted snapshot file (.enc) or sync to your personal Google Drive.',
  },
  {
    id: 'faq_restore',
    category: 'backup',
    question: 'Can I restore my data on another device?',
    answer:
      'Yes. Simply export your encrypted snapshot file or connect the same Google Drive account on your new device and input your master backup passphrase.',
  },
];

export const SupportFaqSheet: React.FC<SupportFaqSheetProps> = ({ isOpen, onClose }) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>('faq_storage');

  const filteredFaqs = FAQ_DATA.filter(
    (item) =>
      item.question.toLowerCase().includes(searchQuery.toLowerCase()) ||
      item.answer.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const toggleExpand = (id: string) => {
    triggerHaptic('selection');
    setExpandedId(expandedId === id ? null : id);
  };

  return (
    <BottomSheet
      isOpen={isOpen}
      onClose={onClose}
      title="Help & Support"
      subtitle={`Product assistance & answers by ${APP_CONFIG.APP_COMPANY_NAME}`}
    >
      <div className="space-y-5 pb-6">
        {/* Support Contact Box */}
        <div className="glass-card rounded-2xl p-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <Mail className="w-5 h-5" />
            </div>
            <div>
              <div className="text-xs font-bold text-slate-900 dark:text-neutral-100">
                Direct Product Support
              </div>
              <div className="text-[11px] text-slate-400 dark:text-neutral-500 font-mono mt-0.5">
                {APP_CONFIG.APP_SUPPORT_EMAIL}
              </div>
            </div>
          </div>

          <a
            href={`mailto:${APP_CONFIG.APP_SUPPORT_EMAIL}?subject=${encodeURIComponent(
              `${APP_CONFIG.APP_NAME} Support Request`
            )}`}
            onClick={() => triggerHaptic('light')}
            className="py-2 px-3 rounded-xl bg-slate-900 text-white dark:bg-white dark:text-slate-950 font-bold text-xs flex items-center gap-1.5 shadow-xs hover:scale-105 active:scale-95 transition-all cursor-pointer"
          >
            <span>Email Us</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>

        {/* Search Input */}
        <div className="relative">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 dark:text-neutral-500" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search questions & answers…"
            className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-100 dark:bg-white/[0.05] border border-slate-200 dark:border-white/[0.08] text-xs font-medium text-slate-900 dark:text-neutral-100 focus:outline-none focus:border-slate-400 dark:focus:border-white/20 transition-all placeholder:text-slate-400 dark:placeholder:text-neutral-500"
          />
        </div>

        {/* FAQ Accordion List */}
        <div className="space-y-2">
          <div className="text-[11px] font-bold text-slate-400 dark:text-neutral-400 uppercase tracking-wider px-1">
            Frequently Asked Questions ({filteredFaqs.length})
          </div>

          <div className="glass-card rounded-2xl divide-y divide-slate-100 dark:divide-white/[0.04] overflow-hidden">
            {filteredFaqs.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400 dark:text-neutral-500">
                No matching answers found for "{searchQuery}".
              </div>
            ) : (
              filteredFaqs.map((faq) => {
                const isExpanded = expandedId === faq.id;
                return (
                  <div key={faq.id} className="transition-colors">
                    <button
                      type="button"
                      onClick={() => toggleExpand(faq.id)}
                      className="w-full p-3.5 flex items-center justify-between text-left cursor-pointer hover:bg-slate-50/50 dark:hover:bg-white/[0.02]"
                    >
                      <span className="text-xs font-bold text-slate-900 dark:text-neutral-200 pr-3">
                        {faq.question}
                      </span>
                      {isExpanded ? (
                        <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                      )}
                    </button>

                    {isExpanded && (
                      <div className="px-3.5 pb-3.5 text-xs text-slate-600 dark:text-neutral-400 leading-relaxed pt-0 border-t border-slate-100/50 dark:border-white/[0.02]">
                        {faq.answer}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </BottomSheet>
  );
};
