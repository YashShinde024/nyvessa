import React from 'react';
import { Mail, Globe, ShieldCheck, Smartphone, Bell, FileSpreadsheet } from 'lucide-react';
import { BottomSheet } from '../ui/BottomSheet';
import { APP_CONFIG } from '../../constants/appConfig';

interface AboutSheetProps {
  isOpen: boolean;
  onClose: () => void;
}

const HIGHLIGHTS = [
  { icon: Smartphone, title: 'On-device OCR', desc: 'Receipts & payment screenshots read locally' },
  { icon: FileSpreadsheet, title: 'Statement import', desc: 'Bank statements become transactions' },
  { icon: ShieldCheck, title: 'Private by default', desc: 'PIN, biometrics & screen privacy' },
  { icon: Bell, title: 'Gentle nudges', desc: 'Local reminders on your schedule' },
];

export const AboutSheet: React.FC<AboutSheetProps> = ({ isOpen, onClose }) => (
  <BottomSheet isOpen={isOpen} onClose={onClose} title="About NYVESSA" subtitle="Know your money">
    <div className="space-y-5 pb-4">
      {/* Brand lockup */}
      <div className="flex flex-col items-center text-center space-y-2 pt-1">
        <img
          src="/brand/nyvessa-maker-lockup-light.png"
          alt="Nyvessa by Nyxen"
          className="h-10 object-contain dark:hidden"
        />
        <img
          src="/brand/nyvessa-maker-lockup-dark.png"
          alt="Nyvessa by Nyxen"
          className="h-10 object-contain hidden dark:block"
        />
        <p className="text-[11px] font-bold tracking-[0.14em] text-[var(--color-accent)] uppercase">
          {APP_CONFIG.APP_TAGLINE}
        </p>
        <p className="text-xs text-[var(--text-secondary)] leading-relaxed max-w-[280px]">
          Private, local-first personal finance. Your data stays on this device.
        </p>
        <p className="text-[11px] font-mono text-[var(--text-tertiary)]">
          Beta {APP_CONFIG.APP_VERSION_DISPLAY} · Build {APP_CONFIG.APP_BUILD}
        </p>
      </div>

      {/* Highlights */}
      <div className="grid grid-cols-2 gap-2">
        {HIGHLIGHTS.map((h) => (
          <div key={h.title} className="glass-panel-subtle rounded-2xl p-3">
            <h.icon className="w-4 h-4 text-[var(--color-accent)]" aria-hidden />
            <div className="text-xs font-bold text-[var(--text-primary)] mt-2">{h.title}</div>
            <div className="text-[11px] text-[var(--text-secondary)] mt-0.5 leading-snug">{h.desc}</div>
          </div>
        ))}
      </div>

      {/* About NYVESSA */}
      <div className="glass-card rounded-2xl p-4 space-y-2">
        <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-tertiary)]">
          About NYVESSA
        </div>
        <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
          Nyvessa exists so everyday money — UPI slips, receipts, statements, budgets —
          can be understood privately, on the phone that captured it. No accounts, no
          cloud ledger, no ads. On-device intelligence does the reading; you always
          confirm before anything is saved.
        </p>
      </div>

      {/* About NYXEN — only verified repository information, no invented history */}
      <div className="glass-card rounded-2xl p-4 space-y-2.5">
        <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-tertiary)]">
          About NYXEN
        </div>
        <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
          NYXEN — the studio behind NYVESSA.
        </p>
        <div className="flex items-center gap-2.5">
          <Globe className="w-4 h-4 text-[var(--text-secondary)] shrink-0" aria-hidden />
          <span className="text-xs font-mono text-[var(--text-primary)]">{APP_CONFIG.APP_COMPANY_WEBSITE}</span>
        </div>
        <div className="text-[11px] font-mono text-[var(--text-tertiary)]">
          {APP_CONFIG.APP_PACKAGE_ID} · {APP_CONFIG.APP_VERSION_DISPLAY} (build {APP_CONFIG.APP_BUILD})
        </div>
      </div>

      {/* Support */}
      <div className="glass-card rounded-2xl p-4 space-y-2.5">
        <div className="flex items-center gap-2.5">
          <Mail className="w-4 h-4 text-[var(--text-secondary)] shrink-0" aria-hidden />
          <span className="text-xs font-mono text-[var(--text-primary)]">{APP_CONFIG.APP_SUPPORT_EMAIL}</span>
        </div>
        <div className="flex items-center gap-2.5">
          <Globe className="w-4 h-4 text-[var(--text-secondary)] shrink-0" aria-hidden />
          <span className="text-xs font-mono text-[var(--text-primary)]">{APP_CONFIG.APP_COMPANY_WEBSITE}</span>
        </div>
      </div>

      <p className="text-[10px] text-center text-[var(--text-tertiary)] leading-relaxed">
        {APP_CONFIG.APP_COPYRIGHT}
        {'\n'}Made offline-first for calm money management.
      </p>
    </div>
  </BottomSheet>
);
