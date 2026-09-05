import React from 'react';
import {
  ShieldCheck,
  Lock,
  Database,
  Smartphone,
  CheckCircle2,
  ExternalLink,
  EyeOff,
  WifiOff,
} from 'lucide-react';
import { BottomSheet } from '../ui/BottomSheet';
import { APP_CONFIG } from '../../constants/appConfig';

interface PrivacyCenterSheetProps {
  isOpen: boolean;
  onClose: () => void;
}

export const PrivacyCenterSheet: React.FC<PrivacyCenterSheetProps> = ({ isOpen, onClose }) => {
  return (
    <BottomSheet
      isOpen={isOpen}
      onClose={onClose}
      title="Privacy Center"
      subtitle="How your financial information is protected"
    >
      <div className="space-y-4 pb-6">
        {/* Core Guarantee Card */}
        <div className="glass-card rounded-2xl p-4 space-y-2 border border-emerald-500/20 bg-emerald-500/[0.04]">
          <div className="flex items-center gap-2 text-xs font-bold text-emerald-600 dark:text-emerald-400">
            <ShieldCheck className="w-4 h-4 stroke-[2.5]" />
            <span>Zero Remote Telemetry Guarantee</span>
          </div>
          <p className="text-xs text-slate-600 dark:text-neutral-300 leading-relaxed">
            {APP_CONFIG.APP_NAME} does not maintain centralized database servers or tracking analytics. All operations take place locally on your device.
          </p>
        </div>

        {/* Breakdown Items */}
        <div className="space-y-2">
          <div className="text-[11px] font-bold text-slate-400 dark:text-neutral-400 uppercase tracking-wider px-1">
            Data Architecture & Storage
          </div>

          <div className="glass-card rounded-2xl divide-y divide-slate-100 dark:divide-white/[0.04] overflow-hidden">
            <div className="p-3.5 flex items-start gap-3">
              <div className="w-8 h-8 rounded-xl bg-slate-100 dark:bg-white/10 flex items-center justify-center shrink-0 mt-0.5">
                <Database className="w-4 h-4 text-slate-700 dark:text-neutral-200" />
              </div>
              <div className="space-y-0.5">
                <div className="text-xs font-bold text-slate-900 dark:text-neutral-100">
                  Local SQLite Database
                </div>
                <div className="text-xs text-slate-500 dark:text-neutral-400 leading-relaxed">
                  Transactions, categories, accounts, and budgets reside exclusively inside your device's protected app container sandbox.
                </div>
              </div>
            </div>

            <div className="p-3.5 flex items-start gap-3">
              <div className="w-8 h-8 rounded-xl bg-slate-100 dark:bg-white/10 flex items-center justify-center shrink-0 mt-0.5">
                <WifiOff className="w-4 h-4 text-slate-700 dark:text-neutral-200" />
              </div>
              <div className="space-y-0.5">
                <div className="text-xs font-bold text-slate-900 dark:text-neutral-100">
                  On-Device Receipt & UPI OCR
                </div>
                <div className="text-xs text-slate-500 dark:text-neutral-400 leading-relaxed">
                  Receipt photos and payment strings are processed entirely in-memory on your device without upload to external AI services.
                </div>
              </div>
            </div>

            <div className="p-3.5 flex items-start gap-3">
              <div className="w-8 h-8 rounded-xl bg-slate-100 dark:bg-white/10 flex items-center justify-center shrink-0 mt-0.5">
                <Lock className="w-4 h-4 text-slate-700 dark:text-neutral-200" />
              </div>
              <div className="space-y-0.5">
                <div className="text-xs font-bold text-slate-900 dark:text-neutral-100">
                  AES-256-GCM Backups
                </div>
                <div className="text-xs text-slate-500 dark:text-neutral-400 leading-relaxed">
                  Exported snapshots and cloud backups are encrypted with your custom passphrase before transmission.
                </div>
              </div>
            </div>
            <div className="p-3.5 flex items-start gap-3">
              <div className="w-8 h-8 rounded-xl bg-slate-100 dark:bg-white/10 flex items-center justify-center shrink-0 mt-0.5">
                <Smartphone className="w-4 h-4 text-slate-700 dark:text-neutral-200" />
              </div>
              <div className="space-y-0.5">
                <div className="text-xs font-bold text-slate-900 dark:text-neutral-100">
                  Permissions & Diagnostics
                </div>
                <div className="text-xs text-slate-500 dark:text-neutral-400 leading-relaxed">
                  Camera, notifications and biometrics are used only for the feature you invoke. Diagnostics stay on-device and never include transaction content.
                </div>
              </div>
            </div>

            <div className="p-3.5 flex items-start gap-3">
              <div className="w-8 h-8 rounded-xl bg-slate-100 dark:bg-white/10 flex items-center justify-center shrink-0 mt-0.5">
                <EyeOff className="w-4 h-4 text-slate-700 dark:text-neutral-200" />
              </div>
              <div className="space-y-0.5">
                <div className="text-xs font-bold text-slate-900 dark:text-neutral-100">
                  Deletion & Network Use
                </div>
                <div className="text-xs text-slate-500 dark:text-neutral-400 leading-relaxed">
                  Delete Local Data wipes the on-device database. The app uses the network only for optional Drive backup and nothing else — no analytics, no ads.
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Read Full Policy */}
        <div className="pt-2">
          <a
            href={APP_CONFIG.APP_PRIVACY_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full py-3 px-4 rounded-xl glass-panel-subtle flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-neutral-300 hover:text-slate-900 dark:hover:text-white transition-colors"
          >
            <span>Read full web Privacy Policy</span>
            <ExternalLink className="w-3.5 h-3.5 text-slate-400" />
          </a>
        </div>
      </div>
    </BottomSheet>
  );
};
