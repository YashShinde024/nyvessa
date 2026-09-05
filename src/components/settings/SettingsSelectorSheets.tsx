import React, { useState } from 'react';
import { Check, Search } from 'lucide-react';
import { BottomSheet } from '../ui/BottomSheet';
import { triggerHaptic } from '../../utils/haptics';
import { SUPPORTED_CURRENCIES } from '../../constants/currencies';
import type { AppLanguage } from '../../types';

export const APP_LANGUAGES: Array<{ code: AppLanguage; label: string; native: string }> = [
  { code: 'en', label: 'English', native: 'English' },
  { code: 'hi', label: 'Hindi', native: 'हिन्दी' },
  { code: 'mr', label: 'Marathi', native: 'मराठी' },
];

interface LanguageSheetProps {
  isOpen: boolean;
  current: AppLanguage;
  onClose: () => void;
  onSelect: (code: AppLanguage) => void;
}

export const LanguageSheet: React.FC<LanguageSheetProps> = ({
  isOpen,
  current,
  onClose,
  onSelect,
}) => (
  <BottomSheet isOpen={isOpen} onClose={onClose} title="Language" subtitle="App interface language">
    <div className="space-y-2 pb-2" role="radiogroup" aria-label="Language">
      {APP_LANGUAGES.map((lang) => {
        const selected = current === lang.code;
        return (
          <button
            key={lang.code}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => {
              triggerHaptic('selection');
              onSelect(lang.code);
              onClose();
            }}
            className={`w-full p-3.5 rounded-2xl flex items-center justify-between text-left transition-colors cursor-pointer min-h-[60px] ${
              selected
                ? 'bg-[var(--text-primary)] text-[var(--bg-canvas)]'
                : 'glass-panel-subtle text-[var(--text-primary)] active:bg-[var(--bg-surface-2)]'
            }`}
          >
            <span>
              <span className="block text-sm font-bold">{lang.native}</span>
              <span className={`block text-[11px] mt-0.5 ${selected ? 'opacity-80' : 'text-[var(--text-secondary)]'}`}>
                {lang.label}
              </span>
            </span>
            {selected && <Check className="w-4 h-4 shrink-0" aria-hidden />}
          </button>
        );
      })}
    </div>
  </BottomSheet>
);

interface CurrencySheetProps {
  isOpen: boolean;
  current: string;
  onClose: () => void;
  onSelect: (code: string, symbol: string) => void;
}

export const CurrencySheet: React.FC<CurrencySheetProps> = ({
  isOpen,
  current,
  onClose,
  onSelect,
}) => {
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const featured = SUPPORTED_CURRENCIES.filter((c) => c.code === 'INR');
  const rest = SUPPORTED_CURRENCIES.filter(
    (c) =>
      c.code !== 'INR' &&
      (c.code.toLowerCase().includes(q) || c.name.toLowerCase().includes(q))
  );
  const list = q ? [...featured, ...rest].filter((c) => c.code.toLowerCase().includes(q) || c.name.toLowerCase().includes(q)) : [...featured, ...rest];

  return (
    <BottomSheet isOpen={isOpen} onClose={onClose} title="Currency" subtitle="Formatting across all balances">
      <div className="space-y-3 pb-2">
        <div className="relative">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-tertiary)]" aria-hidden />
          <input
            type="text"
            inputMode="search"
            enterKeyHint="search"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            aria-label="Search currencies"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search currency..."
            className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-[var(--bg-surface-2)] border border-[var(--border-glass)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:outline-none"
          />
        </div>
        <div className="space-y-1.5 max-h-72 overflow-y-auto" role="radiogroup" aria-label="Currency">
          {list.map((c) => {
            const selected = current === c.code;
            return (
              <button
                key={c.code}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => {
                  triggerHaptic('selection');
                  onSelect(c.code, c.symbol);
                  onClose();
                }}
                className={`w-full p-3 rounded-2xl flex items-center justify-between text-left transition-colors cursor-pointer min-h-[60px] ${
                  selected
                    ? 'bg-[var(--text-primary)] text-[var(--bg-canvas)]'
                    : 'glass-panel-subtle text-[var(--text-primary)] active:bg-[var(--bg-surface-2)]'
                }`}
              >
                <span>
                  <span className="block text-xs font-bold">{c.code} · {c.name}</span>
                  <span className={`block text-[11px] mt-0.5 font-mono ${selected ? 'opacity-80' : 'text-[var(--text-secondary)]'}`}>
                    Symbol {c.symbol}
                  </span>
                </span>
                <span className="flex items-center gap-2 shrink-0">
                  <span className="text-base font-mono font-bold" aria-hidden>{c.symbol}</span>
                  {selected && <Check className="w-4 h-4" aria-hidden />}
                </span>
              </button>
            );
          })}
          {list.length === 0 && (
            <p className="text-xs text-[var(--text-secondary)] text-center py-6">No currencies match.</p>
          )}
        </div>
      </div>
    </BottomSheet>
  );
};
