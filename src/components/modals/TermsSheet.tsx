import React from 'react';
import {
  FileText,
  Scale,
  ShieldAlert,
  ServerOff,
  ScanLine,
  RefreshCw,
  ExternalLink,
} from 'lucide-react';
import { BottomSheet } from '../ui/BottomSheet';
import { APP_CONFIG } from '../../constants/appConfig';

interface TermsSheetProps {
  isOpen: boolean;
  onClose: () => void;
}

export const TermsSheet: React.FC<TermsSheetProps> = ({ isOpen, onClose }) => {
  return (
    <BottomSheet
      isOpen={isOpen}
      onClose={onClose}
      title="Terms of Use"
      subtitle="Usage conditions and limitations of liability"
    >
      <div className="space-y-4 pb-6">
        {/* Document Meta */}
        <div className="text-[11px] text-slate-400 dark:text-neutral-500 font-medium">
          Effective date: 1 September 2026 · Beta v{APP_CONFIG.APP_VERSION} · Support: {APP_CONFIG.APP_SUPPORT_EMAIL}
        </div>

        {/* Core Notice Card */}
        <div className="glass-card rounded-2xl p-4 space-y-2 border border-[var(--color-accent)]/20 bg-[var(--color-accent)]/[0.04]">
          <div className="flex items-center gap-2 text-xs font-bold text-[var(--text-primary)]">
            <Scale className="w-4 h-4 stroke-[2.5]" />
            <span>Local Software License</span>
          </div>
          <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
            {APP_CONFIG.APP_NAME} is provided "as is" as a local software utility. You are solely responsible for the accuracy of your financial data and maintaining secure backups.
          </p>
        </div>

        {/* Breakdown Items */}
        <div className="space-y-2">
          <div className="text-[11px] font-bold text-[var(--text-tertiary)] uppercase tracking-wider px-1">
            Key Terms
          </div>

          <div className="glass-card rounded-2xl divide-y divide-slate-100 dark:divide-white/[0.04] overflow-hidden">
            <div className="p-3.5 flex items-start gap-3">
              <div className="w-8 h-8 rounded-xl bg-slate-100 dark:bg-white/10 flex items-center justify-center shrink-0 mt-0.5">
                <ServerOff className="w-4 h-4 text-[var(--text-primary)]" />
              </div>
              <div className="space-y-0.5">
                <div className="text-xs font-bold text-[var(--text-primary)]">
                  No Remote Services Guaranteed
                </div>
                <div className="text-xs text-[var(--text-secondary)] leading-relaxed">
                  We do not guarantee the availability of any third-party remote syncing services (like Google Drive) or OCR text extraction APIs, which may change or become unavailable.
                </div>
              </div>
            </div>

            <div className="p-3.5 flex items-start gap-3">
              <div className="w-8 h-8 rounded-xl bg-slate-100 dark:bg-white/10 flex items-center justify-center shrink-0 mt-0.5">
                <ShieldAlert className="w-4 h-4 text-[var(--text-primary)]" />
              </div>
              <div className="space-y-0.5">
                <div className="text-xs font-bold text-[var(--text-primary)]">
                  Data Loss Liability
                </div>
                <div className="text-xs text-[var(--text-secondary)] leading-relaxed">
                  Because data lives on your device, {APP_CONFIG.APP_COMPANY_NAME} is not liable for any data loss due to device damage, uninstallation, or lost encryption keys.
                </div>
              </div>
            </div>

            <div className="p-3.5 flex items-start gap-3">
              <div className="w-8 h-8 rounded-xl bg-slate-100 dark:bg-white/10 flex items-center justify-center shrink-0 mt-0.5">
                <ScanLine className="w-4 h-4 text-[var(--text-primary)]" />
              </div>
              <div className="space-y-0.5">
                <div className="text-xs font-bold text-[var(--text-primary)]">
                  OCR Limitations
                </div>
                <div className="text-xs text-[var(--text-secondary)] leading-relaxed">
                  Scan results are best-effort machine readings, including for dark screenshots. Uncertain fields must be confirmed in Review — nothing is saved silently.
                </div>
              </div>
            </div>

            <div className="p-3.5 flex items-start gap-3">
              <div className="w-8 h-8 rounded-xl bg-slate-100 dark:bg-white/10 flex items-center justify-center shrink-0 mt-0.5">
                <RefreshCw className="w-4 h-4 text-[var(--text-primary)]" />
              </div>
              <div className="space-y-0.5">
                <div className="text-xs font-bold text-[var(--text-primary)]">
                  Updates
                </div>
                <div className="text-xs text-[var(--text-secondary)] leading-relaxed">
                  These terms may change with app updates. Continued use after an update means you accept the current terms.
                </div>
              </div>
            </div>

            <div className="p-3.5 flex items-start gap-3">
              <div className="w-8 h-8 rounded-xl bg-slate-100 dark:bg-white/10 flex items-center justify-center shrink-0 mt-0.5">
                <FileText className="w-4 h-4 text-[var(--text-primary)]" />
              </div>
              <div className="space-y-0.5">
                <div className="text-xs font-bold text-[var(--text-primary)]">
                  Personal Use Only
                </div>
                <div className="text-xs text-[var(--text-secondary)] leading-relaxed">
                  The software is licensed for personal, non-commercial use. Reverse engineering or unauthorized distribution of the application binary is prohibited.
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Read Full Policy */}
        <div className="pt-2">
          <a
            href={APP_CONFIG.APP_TERMS_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full py-3 px-4 rounded-xl glass-panel-subtle flex items-center justify-between text-xs font-semibold text-[var(--text-primary)] hover:text-slate-900 dark:hover:text-white transition-colors"
          >
            <span>Read full web Terms of Use</span>
            <ExternalLink className="w-3.5 h-3.5 text-[var(--text-tertiary)]" />
          </a>
        </div>
      </div>
    </BottomSheet>
  );
};
