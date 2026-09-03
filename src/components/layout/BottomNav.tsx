import React from 'react';
import { Home, ReceiptText, Plus, PieChart, Settings } from 'lucide-react';
import { ActiveTab } from '../../types';
import { useAppStore } from '../../store/useAppStore';
import { triggerHaptic } from '../../utils/haptics';

import { useTranslation } from '../../i18n/useTranslation';

interface BottomNavProps {
  onCaptureClick: () => void;
}

export const BottomNav: React.FC<BottomNavProps> = ({ onCaptureClick }) => {
  const { t } = useTranslation();
  const { activeTab, setActiveTab } = useAppStore();

  const navItems = [
    { id: 'dashboard' as ActiveTab, label: t('navHome'), icon: Home },
    { id: 'transactions' as ActiveTab, label: t('navActivity'), icon: ReceiptText },
    { id: 'capture' as ActiveTab, label: t('navCapture'), icon: Plus, isAction: true },
    { id: 'insights' as ActiveTab, label: t('navInsights'), icon: PieChart },
    { id: 'settings' as ActiveTab, label: t('navSettings'), icon: Settings },
  ];

  return (
    <nav
      className="fixed bottom-0 left-0 right-0 z-40 px-4 pointer-events-none transition-colors"
      // Keep tappable nav above the Android gesture/navigation area
      style={{ paddingBottom: 'max(16px, var(--safe-bottom))' }}
    >
      <div className="max-w-md mx-auto pointer-events-auto">
        <div className="glass-elevated rounded-3xl px-3 py-2 flex items-center justify-around">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;

            if (item.isAction) {
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    triggerHaptic('medium');
                    onCaptureClick();
                  }}
                  className="flex flex-col items-center justify-center -mt-6 focus:outline-none cursor-pointer active:scale-95 transition-transform touch-manipulation min-h-[64px] min-w-[64px]"
                  aria-label="Add or Capture Expense"
                >
                  <div className="w-[52px] h-[52px] rounded-full btn-accent-gradient flex items-center justify-center shadow-lg border border-white/20">
                    <Plus className="w-6 h-6 stroke-[2.5]" />
                  </div>
                  <span className="text-[11px] font-semibold text-[var(--text-primary)] mt-1">Capture</span>
                </button>
              );
            }

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  triggerHaptic('selection');
                  setActiveTab(item.id);
                }}
                aria-current={isActive ? 'page' : undefined}
                className={`flex min-h-[56px] min-w-[60px] flex-col items-center justify-center py-1.5 px-3 rounded-2xl active:scale-95 transition-[transform,color,background-color] touch-manipulation ${
                  isActive
                    ? 'text-[var(--text-primary)] font-semibold'
                    : 'text-[var(--text-tertiary)] active:text-[var(--text-primary)]'
                }`}
              >
                <div className="relative">
                  <Icon
                    className={`w-[22px] h-[22px] ${
                      isActive ? 'scale-110 stroke-[2.2] text-[var(--color-accent)]' : 'stroke-[1.8]'
                    }`}
                  />
                  {isActive && (
                    <span
                      className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 w-4 h-[3px] rounded-full"
                      style={{ backgroundImage: 'var(--accent-gradient)' }}
                      aria-hidden="true"
                    />
                  )}
                </div>
                <span className="text-[11px] mt-1.5 tracking-tight font-medium tabular-nums">{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>
    </nav>
  );
};
