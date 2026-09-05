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
import { useTranslation } from '../../i18n/useTranslation';
import { APP_CONFIG } from '../../constants/appConfig';

interface SupportFaqSheetProps {
  isOpen: boolean;
  onClose: () => void;
}

interface FaqItem {
  id: string;
  questionKey: 'faqQStorage' | 'faqQAccount' | 'faqQOffline' | 'faqQUpi' | 'faqQOcr' | 'faqQBackup' | 'faqQRestore' | 'faqQNotifications' | 'faqQUnsure' | 'faqQDark' | 'faqQDrive' | 'faqQDelete';
  answerKey: 'faqAStorage' | 'faqAAccount' | 'faqAOffline' | 'faqAUpi' | 'faqAOcr' | 'faqABackup' | 'faqARestore' | 'faqANotifications' | 'faqAUnsure' | 'faqADark' | 'faqADrive' | 'faqADelete';
  category: 'privacy' | 'capture' | 'backup' | 'general';
}

const FAQ_DATA: FaqItem[] = [
  { id: 'faq_storage', category: 'privacy', questionKey: 'faqQStorage', answerKey: 'faqAStorage' },
  { id: 'faq_account', category: 'general', questionKey: 'faqQAccount', answerKey: 'faqAAccount' },
  { id: 'faq_offline', category: 'general', questionKey: 'faqQOffline', answerKey: 'faqAOffline' },
  { id: 'faq_upi', category: 'capture', questionKey: 'faqQUpi', answerKey: 'faqAUpi' },
  { id: 'faq_ocr', category: 'capture', questionKey: 'faqQOcr', answerKey: 'faqAOcr' },
  { id: 'faq_dark', category: 'capture', questionKey: 'faqQDark', answerKey: 'faqADark' },
  { id: 'faq_unsure', category: 'capture', questionKey: 'faqQUnsure', answerKey: 'faqAUnsure' },
  { id: 'faq_backup', category: 'backup', questionKey: 'faqQBackup', answerKey: 'faqABackup' },
  { id: 'faq_drive', category: 'backup', questionKey: 'faqQDrive', answerKey: 'faqADrive' },
  { id: 'faq_restore', category: 'backup', questionKey: 'faqQRestore', answerKey: 'faqARestore' },
  { id: 'faq_notifications', category: 'general', questionKey: 'faqQNotifications', answerKey: 'faqANotifications' },
  { id: 'faq_delete', category: 'privacy', questionKey: 'faqQDelete', answerKey: 'faqADelete' },
];

export const SupportFaqSheet: React.FC<SupportFaqSheetProps> = ({ isOpen, onClose }) => {
  const { t } = useTranslation();
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>('faq_storage');

  const filteredFaqs = FAQ_DATA.filter((item) => {
    const q = t(item.questionKey).toLowerCase();
    const a = t(item.answerKey).toLowerCase();
    const s = searchQuery.toLowerCase();
    return q.includes(s) || a.includes(s);
  });

  const toggleExpand = (id: string) => {
    triggerHaptic('selection');
    setExpandedId(expandedId === id ? null : id);
  };

  return (
    <BottomSheet
      isOpen={isOpen}
      onClose={onClose}
      title={t('faqHelpSupport')}
      subtitle={t('faqProductAssistance')}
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
                {t('faqDirectSupport')}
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
            className="py-2 px-3 rounded-xl bg-slate-900 text-white dark:bg-white dark:text-slate-950 font-bold text-xs flex items-center gap-1.5 shadow-xs hover:scale-105 active:scale-95 transition-all cursor-pointer min-h-[44px]"
          >
            <span>{t('faqEmailUs')}</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>

        {/* Search Input */}
        <div className="relative">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 dark:text-neutral-500" />
          <input
            type="search"
            enterKeyHint="search"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            aria-label={t('faqSearchPlaceholder')}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t('faqSearchPlaceholder')}
            className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-100 dark:bg-white/[0.05] border border-slate-200 dark:border-white/[0.08] text-xs font-medium text-slate-900 dark:text-neutral-100 focus:outline-none focus:border-slate-400 dark:focus:border-white/20 transition-all placeholder:text-slate-400 dark:placeholder:text-neutral-500"
          />
        </div>

        {/* FAQ Accordion List */}
        <div className="space-y-2">
          <div className="text-[11px] font-bold text-slate-400 dark:text-neutral-400 uppercase tracking-wider px-1">
            {t('faqHeading')} ({filteredFaqs.length})
          </div>

          <div className="glass-card rounded-2xl divide-y divide-slate-100 dark:divide-white/[0.04] overflow-hidden">
            {filteredFaqs.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400 dark:text-neutral-500">
                {t('faqEmpty', { q: searchQuery })}
              </div>
            ) : (
              filteredFaqs.map((faq) => {
                const isExpanded = expandedId === faq.id;
                return (
                  <div key={faq.id} className="transition-colors">
                    <button
                      type="button"
                      onClick={() => toggleExpand(faq.id)}
                      aria-expanded={isExpanded}
                      className="w-full p-3.5 flex items-center justify-between text-left cursor-pointer hover:bg-slate-50/50 dark:hover:bg-white/[0.02] min-h-[44px]"
                    >
                      <span className="text-xs font-bold text-slate-900 dark:text-neutral-200 pr-3">
                        {t(faq.questionKey)}
                      </span>
                      {isExpanded ? (
                        <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                      )}
                    </button>

                    {isExpanded && (
                      <div className="px-3.5 pb-3.5 text-xs text-slate-600 dark:text-neutral-400 leading-relaxed pt-0 border-t border-slate-100/50 dark:border-white/[0.02]">
                        {t(faq.answerKey)}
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
