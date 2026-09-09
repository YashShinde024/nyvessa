import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Search, ChevronDown, Check } from 'lucide-react';
import { OnboardingArtwork } from '../OnboardingArtwork';
import { SUPPORTED_CURRENCIES, formatCurrencyAmount } from '../../../constants/currencies';
import { triggerHaptic } from '../../../utils/haptics';

interface MoneyPositionSceneProps {
  currency: string;
  currencySymbol: string;
  onChangeCurrency: (code: string, symbol: string) => void;
  startingBalance: string;
  onChangeStartingBalance: (val: string) => void;
  onContinue: () => void;
}

export const MoneyPositionScene: React.FC<MoneyPositionSceneProps> = ({
  currency,
  currencySymbol,
  onChangeCurrency,
  startingBalance,
  onChangeStartingBalance,
  onContinue,
}) => {
  const [isCurrencySheetOpen, setIsCurrencySheetOpen] = useState(false);
  const [search, setSearch] = useState('');

  const numVal = parseFloat(startingBalance) || 0;

  const filteredCurrencies = SUPPORTED_CURRENCIES.filter(
    (c) =>
      c.code.toLowerCase().includes(search.toLowerCase()) ||
      c.name.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="flex flex-col justify-between h-full py-4 text-center">
      {/* Chapter Kicker */}
      <div className="pt-2">
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--color-accent-muted)] text-[var(--color-accent)] text-[10.5px] font-mono font-bold uppercase tracking-widest border border-[var(--color-accent)]/20">
          CHAPTER 02 · YOUR MONEY
        </span>
      </div>

      <div className="space-y-5 py-2">
        <div>
          <h2 className="text-[28px] sm:text-[34px] font-black tracking-tight text-[var(--text-primary)] leading-tight uppercase">
            Start where you are.
          </h2>
          <p className="mt-1 text-[13px] text-[var(--text-secondary)]">
            Choose your base currency and enter your starting total position.
          </p>
        </div>

        {/* Currency Pill Trigger */}
        <div className="flex justify-center">
          <button
            type="button"
            onClick={() => {
              triggerHaptic('selection');
              setIsCurrencySheetOpen(true);
            }}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-2xl bg-[var(--bg-surface-1)] border border-[var(--border-strong)] text-[14px] font-bold text-[var(--text-primary)] shadow-xs active:scale-95 transition-transform cursor-pointer"
          >
            <span className="font-mono text-[16px] text-[var(--color-accent)]">{currencySymbol}</span>
            <span>{currency}</span>
            <ChevronDown className="w-4 h-4 text-[var(--text-tertiary)]" />
          </button>
        </div>

        {/* Constellation Vector Visual with Dynamic Currency */}
        <div className="relative w-full max-w-[260px] mx-auto">
          <OnboardingArtwork kind="money-constellation" currencySymbol={currencySymbol} />
        </div>

        {/* Starting Position Display & Numeric Input */}
        <div className="max-w-xs mx-auto space-y-3">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-tertiary)]">
            Starting Net Balance (Optional)
          </div>

          <div className="flex items-center justify-center gap-2">
            <span className="font-mono text-3xl font-bold text-[var(--text-tertiary)]">{currencySymbol}</span>
            <input
              type="number"
              value={startingBalance}
              onChange={(e) => onChangeStartingBalance(e.target.value)}
              inputMode="decimal"
              placeholder="0"
              className="w-44 text-center font-mono text-4xl font-extrabold text-[var(--text-primary)] bg-transparent border-b-2 border-[var(--border-strong)] pb-1 focus:border-[var(--color-accent)] focus:outline-none tabular-nums transition-colors"
            />
          </div>

          <div className="text-[12px] text-[var(--text-secondary)] font-medium">
            Current balance:{' '}
            <span className="font-bold text-[var(--text-primary)] font-mono">
              {formatCurrencyAmount(numVal, currency)}
            </span>
          </div>
        </div>
      </div>

      {/* Action CTA */}
      <div className="pt-4">
        <button
          type="button"
          onClick={onContinue}
          className="w-full py-4 rounded-[22px] btn-accent-gradient font-bold text-[15px] text-[var(--color-accent-contrast)] shadow-lg active:scale-98 transition-transform cursor-pointer"
        >
          Confirm Position
        </button>
      </div>

      {/* Searchable Currency Picker Modal */}
      <AnimatePresence>
        {isCurrencySheetOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/60 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4"
          >
            <motion.div
              initial={{ y: 50, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 50, opacity: 0 }}
              className="w-full max-w-md bg-[var(--bg-surface-elevated)] border border-[var(--border-glass)] rounded-t-[32px] sm:rounded-[32px] p-5 space-y-4 max-h-[80vh] flex flex-col"
            >
              <div className="flex items-center justify-between pb-2 border-b border-[var(--border-subtle)]">
                <span className="font-bold text-[16px] text-[var(--text-primary)]">Select Currency</span>
                <button
                  type="button"
                  onClick={() => setIsCurrencySheetOpen(false)}
                  className="text-[12px] font-bold text-[var(--color-accent)] cursor-pointer"
                >
                  Done
                </button>
              </div>

              {/* Search Bar */}
              <div className="relative">
                <Search className="w-4 h-4 text-[var(--text-tertiary)] absolute left-3 top-3" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search currencies..."
                  className="w-full pl-9 pr-3 py-2 rounded-xl bg-[var(--bg-surface-2)] text-[13px] text-[var(--text-primary)] focus:outline-none"
                />
              </div>

              {/* List */}
              <div className="flex-1 overflow-y-auto divide-y divide-[var(--border-subtle)]">
                {filteredCurrencies.map((c) => {
                  const isSelected = c.code === currency;
                  return (
                    <button
                      key={c.code}
                      type="button"
                      onClick={() => {
                        triggerHaptic('selection');
                        onChangeCurrency(c.code, c.symbol);
                        setIsCurrencySheetOpen(false);
                      }}
                      className="w-full py-3 px-2 flex items-center justify-between text-left hover:bg-[var(--bg-surface-2)]/60 cursor-pointer"
                    >
                      <div className="flex items-center gap-3">
                        <span className="w-8 h-8 rounded-lg bg-[var(--bg-surface-2)] flex items-center justify-center font-mono font-bold text-[14px] text-[var(--color-accent)]">
                          {c.symbol}
                        </span>
                        <div>
                          <span className="block text-[13px] font-bold text-[var(--text-primary)]">{c.name}</span>
                          <span className="block text-[11px] font-mono text-[var(--text-tertiary)]">{c.code}</span>
                        </div>
                      </div>
                      {isSelected && <Check className="w-4 h-4 text-[var(--color-accent)]" />}
                    </button>
                  );
                })}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
