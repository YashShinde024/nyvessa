import React, { useState, useEffect } from 'react';
import { Shield } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';

export const PrivacyScreenCover: React.FC = () => {
  const { settings } = useAppStore();
  const [isCovered, setIsCovered] = useState(false);

  useEffect(() => {
    // Only engage background cover if screen privacy or PIN lock is enabled
    if (!settings.isScreenPrivacyEnabled && !settings.isPinLocked) {
      setIsCovered(false);
      return;
    }

    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        setIsCovered(true);
      } else {
        // App returned to foreground
        setIsCovered(false);
      }
    };

    const handleBlur = () => {
      setIsCovered(true);
    };

    const handleFocus = () => {
      setIsCovered(false);
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('blur', handleBlur);
    window.addEventListener('focus', handleFocus);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('blur', handleBlur);
      window.removeEventListener('focus', handleFocus);
    };
  }, [settings.isScreenPrivacyEnabled, settings.isPinLocked]);

  if (!isCovered) return null;

  return (
    <div
      id="recent-apps-privacy-cover"
      className="fixed inset-0 z-40 bg-[#07080C]/95 backdrop-blur-3xl flex flex-col items-center justify-center p-6 text-center select-none"
    >
      <div className="w-14 h-14 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 flex items-center justify-center mb-3">
        <Shield className="w-7 h-7" />
      </div>
      <div className="text-sm font-semibold tracking-tight text-white">Nyvessa Protected</div>
      <div className="text-xs text-neutral-400 mt-0.5">Privacy Screen Active</div>
    </div>
  );
};
