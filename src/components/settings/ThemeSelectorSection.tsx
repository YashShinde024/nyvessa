import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Sparkles,
  Moon,
  Sun,
  Sliders,
  Check,
  RotateCcw,
  Palette,
  Eye,
  Layers,
  Square,
  Zap,
} from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { useToastStore } from '../../store/useToastStore';
import {
  AccentColorId,
  AmbientIntensity,
  AppTheme,
  BackgroundMood,
  CornerStyle,
  CustomThemeConfig,
  GlassIntensity,
} from '../../types';
import {
  CURATED_ACCENTS,
  DEFAULT_CUSTOM_THEME,
  resolveTheme,
  validateThemeContrast,
} from '../../styles/themeManager';
import { triggerHaptic } from '../../utils/haptics';

export const ThemeSelectorSection: React.FC = () => {
  const { settings, updateSettings } = useAppStore();
  const { showToast } = useToastStore();
  const currentTheme = settings.theme || 'aurora';
  const customConfig = settings.customThemeConfig || DEFAULT_CUSTOM_THEME;

  const [isCustomizerOpen, setIsCustomizerOpen] = useState(
    currentTheme === 'custom'
  );
  const [draftCustomConfig, setDraftCustomConfig] =
    useState<CustomThemeConfig>(customConfig);
  const [previewActiveTab, setPreviewActiveTab] = useState<'preview' | 'stats'>(
    'preview'
  );
  const [previewToggle, setPreviewToggle] = useState(true);

  // Sync draft when store changes
  React.useEffect(() => {
    if (settings.customThemeConfig) {
      setDraftCustomConfig(settings.customThemeConfig);
    }
  }, [settings.customThemeConfig]);

  const handleSelectTheme = (themeId: AppTheme) => {
    triggerHaptic('selection');
    if (themeId === 'custom') {
      setIsCustomizerOpen(true);
    }
    updateSettings({
      theme: themeId,
      darkMode: themeId !== 'ivory' && themeId !== 'light',
    });
  };

  const updateDraft = (updates: Partial<CustomThemeConfig>) => {
    triggerHaptic('light');
    const updated = { ...draftCustomConfig, ...updates };
    setDraftCustomConfig(updated);
    // Instant live preview by updating settings in real time
    if (currentTheme === 'custom') {
      updateSettings({ customThemeConfig: updated });
    }
  };

  const handleApplyCustomTheme = () => {
    // Contrast gate: refuse unreadable combinations instead of applying them.
    const issues = validateThemeContrast(resolveTheme('custom', draftCustomConfig));
    if (issues.length > 0) {
      triggerHaptic('error');
      showToast('That combination is hard to read. Try a different accent or background.');
      return;
    }
    triggerHaptic('success');
    try {
      updateSettings({
        theme: 'custom',
        customThemeConfig: draftCustomConfig,
        darkMode: draftCustomConfig.backgroundMood !== 'warm',
      });
      // Apply succeeded: dismiss the studio and return focus to the theme grid
      setIsCustomizerOpen(false);
      showToast('Custom theme applied');
    } catch (err) {
      // Save failed: keep the editor open so nothing is silently lost
      showToast('Could not save the custom theme. Please try again.');
      if (import.meta.env.DEV) {
        console.warn('Custom theme apply failed:', err);
      }
    }
  };

  const handleResetCustomTheme = () => {
    triggerHaptic('medium');
    setDraftCustomConfig(DEFAULT_CUSTOM_THEME);
    updateSettings({
      customThemeConfig: DEFAULT_CUSTOM_THEME,
    });
  };

  // Resolve active draft tokens for the live preview widget
  const previewTokens = resolveTheme('custom', draftCustomConfig);

  const themeCards: Array<{
    id: AppTheme;
    name: string;
    tagline: string;
    badge: string;
    icon: React.ElementType;
    bgPreview: string;
    cardPreview: string;
    textPreview: string;
    accentPreview: string;
  }> = [
    {
      id: 'aurora',
      name: 'Aurora',
      tagline: 'Deep, atmospheric & cinematic',
      badge: 'Signature',
      icon: Moon,
      bgPreview: '#07080C',
      cardPreview: 'rgba(20, 24, 34, 0.85)',
      textPreview: '#F8FAFC',
      accentPreview: '#10B981',
    },
    {
      id: 'ivory',
      name: 'Ivory',
      tagline: 'Warm, refined & editorial',
      badge: 'Editorial',
      icon: Sun,
      bgPreview: '#FAF8F5',
      cardPreview: 'rgba(255, 255, 255, 0.95)',
      textPreview: '#18181B',
      accentPreview: '#18181B',
    },
    {
      id: 'custom',
      name: 'Custom',
      tagline: 'Curated personal expression',
      badge: 'Studio',
      icon: Sliders,
      bgPreview: previewTokens.bgCanvas,
      cardPreview: previewTokens.bgSurfaceElevated,
      textPreview: previewTokens.textPrimary,
      accentPreview: previewTokens.accent,
    },
    {
      id: 'system',
      name: 'System',
      tagline: 'Adapts to device appearance',
      badge: 'Auto',
      icon: Sparkles,
      bgPreview: '#1E232E',
      cardPreview: 'rgba(255, 255, 255, 0.1)',
      textPreview: '#E2E8F0',
      accentPreview: '#94A3B8',
    },
  ];

  return (
    <section className="space-y-3">
      <div className="flex items-end justify-between gap-3 px-1">
        <div className="text-[13px] font-bold uppercase tracking-[0.08em] text-[var(--text-secondary)]">
          Visual Identity & Theme
        </div>
        {currentTheme === 'custom' && (
          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              setIsCustomizerOpen(!isCustomizerOpen);
            }}
            className="text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold flex items-center gap-1 hover:underline cursor-pointer"
          >
            <Palette className="w-3 h-3" />
            <span>{isCustomizerOpen ? 'Close Studio' : 'Customize'}</span>
          </button>
        )}
      </div>

      {/* 1. PRIMARY THEME SELECTOR GRID — equal-height cards: fixed preview
          height + fixed content area so tagline length never shifts layout. */}
      <div className="grid grid-cols-2 gap-2.5 items-stretch">
        {themeCards.map((card) => {
          const isSelected =
            currentTheme === card.id ||
            (card.id === 'aurora' && currentTheme === 'dark') ||
            (card.id === 'ivory' && currentTheme === 'light');
          const Icon = card.icon;

          return (
            <motion.button
              key={card.id}
              type="button"
              whileTap={{ scale: 0.98 }}
              onClick={() => handleSelectTheme(card.id)}
              aria-pressed={isSelected}
              aria-label={`${card.name} theme${isSelected ? ', selected' : ''}`}
              className={`relative rounded-2xl p-3.5 flex flex-col text-left cursor-pointer transition-all duration-200 border min-h-[196px] h-full ${
                isSelected
                  ? 'border-emerald-500/80 dark:border-emerald-400 shadow-md shadow-emerald-500/10 ring-2 ring-emerald-500/20'
                  : 'border-slate-200/80 dark:border-white/10 hover:border-slate-300 dark:hover:border-white/20 glass-card'
              }`}
            >
              {/* Top Row: Icon + Badge + Check */}
              <div className="flex items-center justify-between mb-3">
                <div
                  className={`w-7 h-7 rounded-xl flex items-center justify-center ${
                    isSelected
                      ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                      : 'glass-panel-subtle text-slate-600 dark:text-neutral-300'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                </div>

                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] font-semibold tracking-wider uppercase px-1.5 py-0.5 rounded-md glass-panel-subtle text-slate-500 dark:text-neutral-400">
                    {card.badge}
                  </span>
                  {isSelected && (
                    <div className="w-4 h-4 rounded-full bg-emerald-500 text-white flex items-center justify-center">
                      <Check className="w-2.5 h-2.5 stroke-[3]" />
                    </div>
                  )}
                </div>
              </div>

              {/* Middle: Miniature Theme Surface Preview */}
              <div
                className="w-full h-12 rounded-xl p-1.5 mb-2.5 flex items-center justify-between overflow-hidden shadow-inner border border-black/5 dark:border-white/5 relative"
                style={{ backgroundColor: card.bgPreview }}
              >
                <div
                  className="h-full w-3/5 rounded-lg px-2 flex items-center justify-between border"
                  style={{
                    backgroundColor: card.cardPreview,
                    borderColor: 'rgba(255,255,255,0.1)',
                  }}
                >
                  <span
                    className="text-[11px] font-bold"
                    style={{ color: card.textPreview }}
                  >
                    Aa
                  </span>
                  <div
                    className="w-2 h-2 rounded-full"
                    style={{ backgroundColor: card.accentPreview }}
                  />
                </div>

                <div className="flex flex-col gap-1 pr-1">
                  <div
                    className="w-5 h-1 rounded-full opacity-60"
                    style={{ backgroundColor: card.textPreview }}
                  />
                  <div
                    className="w-3 h-1 rounded-full opacity-30"
                    style={{ backgroundColor: card.textPreview }}
                  />
                </div>
              </div>

              {/* Bottom: Name and Tagline — fixed content area, clamped */}
              <div className="min-h-[54px]">
                <div className="text-xs font-bold text-slate-900 dark:text-neutral-100 flex items-center gap-1.5">
                  <span className="truncate">{card.name}</span>
                </div>
                <div className="text-[11px] text-slate-400 dark:text-neutral-400 mt-0.5 leading-snug line-clamp-2">
                  {card.tagline}
                </div>
              </div>
            </motion.button>
          );
        })}
      </div>

      {/* 2. CUSTOM THEME STUDIO ACCORDION
          Opens only when explicitly requested. Apply closes it; selecting
          the Custom card re-opens it. Never pinned open by currentTheme. */}
      <AnimatePresence>
        {isCustomizerOpen && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
            className="overflow-hidden"
          >
            <div className="glass-card rounded-2xl p-4 space-y-4 border border-emerald-500/20 dark:border-emerald-400/20">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Sliders className="w-4 h-4 text-emerald-500" />
                  <div className="text-xs font-bold text-slate-900 dark:text-neutral-100">
                    Custom Theme Studio
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleResetCustomTheme}
                  className="text-[11px] text-slate-400 hover:text-slate-700 dark:hover:text-neutral-200 flex items-center gap-1 cursor-pointer transition-colors"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Reset</span>
                </button>
              </div>

              {/* A. LIVE INTERACTIVE MINI PREVIEW */}
              <div className="space-y-1.5">
                <div className="text-[10px] font-bold text-slate-400 dark:text-neutral-400 uppercase tracking-wider flex items-center gap-1">
                  <Eye className="w-3 h-3" />
                  <span>Interactive Token Preview</span>
                </div>

                <div
                  className="p-3.5 rounded-xl border transition-all duration-300 space-y-3"
                  style={{
                    backgroundColor: previewTokens.bgCanvas,
                    borderColor: previewTokens.borderGlass,
                  }}
                >
                  {/* Preview Top Row: Metric & Tag */}
                  <div className="flex items-center justify-between">
                    <div>
                      <div
                        className="text-[10px] font-medium"
                        style={{ color: previewTokens.textSecondary }}
                      >
                        Sample Available Balance
                      </div>
                      <div
                        className="text-base font-bold tabular-nums"
                        style={{ color: previewTokens.textPrimary }}
                      >
                        ₹60,021
                      </div>
                    </div>
                    <div
                      className="px-2 py-0.5 rounded-full text-[10px] font-bold"
                      style={{
                        backgroundColor: previewTokens.accentMuted,
                        color: previewTokens.accent,
                      }}
                    >
                      +14.2% Flow
                    </div>
                  </div>

                  {/* Preview Controls Row: Segment Tabs + Toggle */}
                  <div className="flex items-center justify-between gap-2 pt-1 border-t border-black/5 dark:border-white/5">
                    {/* Segment Pill */}
                    <div
                      className="flex items-center p-0.5 rounded-lg border text-[11px] font-medium"
                      style={{
                        backgroundColor: previewTokens.bgSurface2,
                        borderColor: previewTokens.borderSubtle,
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => setPreviewActiveTab('preview')}
                        className={`px-2 py-0.5 rounded-md transition-all cursor-pointer ${
                          previewActiveTab === 'preview'
                            ? 'shadow-xs font-semibold'
                            : ''
                        }`}
                        style={
                          previewActiveTab === 'preview'
                            ? {
                                backgroundColor: previewTokens.accent,
                                color: previewTokens.accentContrast,
                              }
                            : { color: previewTokens.textSecondary }
                        }
                      >
                        Action
                      </button>
                      <button
                        type="button"
                        onClick={() => setPreviewActiveTab('stats')}
                        className={`px-2 py-0.5 rounded-md transition-all cursor-pointer ${
                          previewActiveTab === 'stats'
                            ? 'shadow-xs font-semibold'
                            : ''
                        }`}
                        style={
                          previewActiveTab === 'stats'
                            ? {
                                backgroundColor: previewTokens.accent,
                                color: previewTokens.accentContrast,
                              }
                            : { color: previewTokens.textSecondary }
                        }
                      >
                        Details
                      </button>
                    </div>

                    {/* Interactive Switch */}
                    <div
                      onClick={() => {
                        triggerHaptic('light');
                        setPreviewToggle(!previewToggle);
                      }}
                      className="w-10 h-5.5 rounded-full p-0.5 flex items-center cursor-pointer transition-colors duration-200"
                      style={{
                        backgroundColor: previewToggle
                          ? previewTokens.accent
                          : previewTokens.bgSurface2,
                      }}
                    >
                      <motion.div
                        layout
                        transition={{
                          type: 'spring',
                          stiffness: 500,
                          damping: 30,
                        }}
                        className="w-4.5 h-4.5 rounded-full bg-white shadow-xs"
                        style={{
                          marginLeft: previewToggle ? 'auto' : '0',
                        }}
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* B. CURATED ACCENT COLOR PICKER */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <div className="text-[10px] font-bold text-slate-400 dark:text-neutral-400 uppercase tracking-wider flex items-center gap-1">
                    <Zap className="w-3 h-3 text-[var(--color-accent)]" />
                    <span>Curated Accent Palette (10 Tones)</span>
                  </div>
                  <span className="text-[11px] font-bold text-[var(--text-primary)]">
                    {CURATED_ACCENTS[draftCustomConfig.accentColor]?.name}
                  </span>
                </div>

                <div className="grid grid-cols-5 sm:grid-cols-10 gap-2">
                  {(Object.keys(CURATED_ACCENTS) as AccentColorId[]).map((accKey) => {
                    const acc = CURATED_ACCENTS[accKey];
                    const isAccSelected =
                      draftCustomConfig.accentColor === accKey;

                    return (
                      <button
                        key={accKey}
                        type="button"
                        onClick={() => updateDraft({ accentColor: accKey })}
                        title={acc.name}
                        className={`group relative h-10 rounded-2xl flex items-center justify-center transition-all cursor-pointer ${
                          isAccSelected
                            ? 'scale-110 shadow-lg ring-2 ring-white/70 dark:ring-white/90 z-10'
                            : 'hover:scale-105 opacity-85 hover:opacity-100'
                        }`}
                        style={{ backgroundColor: acc.hex }}
                      >
                        {isAccSelected && (
                          <Check
                            className="w-4 h-4 stroke-[3]"
                            style={{ color: acc.contrastHex }}
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* C. BACKGROUND MOOD SELECTOR */}
              <div className="space-y-2">
                <div className="text-[10px] font-bold text-slate-400 dark:text-neutral-400 uppercase tracking-wider">
                  Background Environment Mood
                </div>

                <div className="grid grid-cols-5 gap-1.5 p-1 glass-panel-subtle rounded-2xl">
                  {(
                    [
                      { id: 'deep', label: 'Deep' },
                      { id: 'neutral', label: 'Neutral' },
                      { id: 'warm', label: 'Warm' },
                      { id: 'cool', label: 'Cool' },
                      { id: 'obsidian', label: 'OLED' },
                    ] as const
                  ).map((mood) => {
                    const isSelected = draftCustomConfig.backgroundMood === mood.id;
                    return (
                      <button
                        key={mood.id}
                        type="button"
                        onClick={() =>
                          updateDraft({ backgroundMood: mood.id as BackgroundMood })
                        }
                        className={`py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                          isSelected
                            ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950 shadow-xs font-bold'
                            : 'text-slate-500 hover:text-slate-900 dark:text-neutral-400 dark:hover:text-neutral-200'
                        }`}
                      >
                        {mood.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* D. GLASS INTENSITY & CORNER STYLE (2 COLUMNS) */}
              <div className="grid grid-cols-2 gap-3">
                {/* Glass Translucency */}
                <div className="space-y-1.5">
                  <div className="text-[10px] font-bold text-slate-400 dark:text-neutral-400 uppercase tracking-wider flex items-center gap-1">
                    <Layers className="w-3 h-3" />
                    <span>Glass Depth</span>
                  </div>
                  <div className="grid grid-cols-3 gap-1 p-0.5 glass-panel-subtle rounded-xl">
                    {(
                      [
                        { id: 'minimal', label: 'Soft' },
                        { id: 'balanced', label: 'Mid' },
                        { id: 'expressive', label: 'Deep' },
                      ] as const
                    ).map((g) => (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() =>
                          updateDraft({ glassIntensity: g.id as GlassIntensity })
                        }
                        className={`py-1 rounded-lg text-[11px] font-semibold transition-all cursor-pointer ${
                          draftCustomConfig.glassIntensity === g.id
                            ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950 shadow-xs'
                            : 'text-slate-500 dark:text-neutral-400'
                        }`}
                      >
                        {g.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Corner Curvature */}
                <div className="space-y-1.5">
                  <div className="text-[10px] font-bold text-slate-400 dark:text-neutral-400 uppercase tracking-wider flex items-center gap-1">
                    <Square className="w-3 h-3" />
                    <span>Corner Style</span>
                  </div>
                  <div className="grid grid-cols-3 gap-1 p-0.5 glass-panel-subtle rounded-xl">
                    {(
                      [
                        { id: 'soft', label: 'Soft' },
                        { id: 'balanced', label: 'Bal' },
                        { id: 'sharp', label: 'Sharp' },
                      ] as const
                    ).map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() =>
                          updateDraft({ cornerStyle: c.id as CornerStyle })
                        }
                        className={`py-1 rounded-lg text-[11px] font-semibold transition-all cursor-pointer ${
                          draftCustomConfig.cornerStyle === c.id
                            ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950 shadow-xs'
                            : 'text-slate-500 dark:text-neutral-400'
                        }`}
                      >
                        {c.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* E. AMBIENT INTENSITY */}
              <div className="space-y-1.5">
                <div className="text-[10px] font-bold text-slate-400 dark:text-neutral-400 uppercase tracking-wider">
                  Atmospheric Ambient Glow
                </div>
                <div className="grid grid-cols-3 gap-1 p-1 glass-panel-subtle rounded-xl">
                  {(
                    [
                      { id: 'low', label: 'Subtle' },
                      { id: 'medium', label: 'Balanced' },
                      { id: 'high', label: 'Luminous' },
                    ] as const
                  ).map((amb) => (
                    <button
                      key={amb.id}
                      type="button"
                      onClick={() =>
                        updateDraft({
                          ambientIntensity: amb.id as AmbientIntensity,
                        })
                      }
                      className={`py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                        draftCustomConfig.ambientIntensity === amb.id
                          ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950 shadow-xs'
                          : 'text-slate-500 hover:text-slate-900 dark:text-neutral-400 dark:hover:text-neutral-200'
                      }`}
                    >
                      {amb.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* F. APPLY CUSTOM THEME BUTTON */}
              <motion.button
                whileTap={{ scale: 0.98 }}
                type="button"
                onClick={handleApplyCustomTheme}
                className="w-full py-2.5 rounded-xl font-bold text-xs flex items-center justify-center gap-2 cursor-pointer shadow-md transition-all"
                style={{
                  backgroundColor: previewTokens.accent,
                  color: previewTokens.accentContrast,
                }}
              >
                <Check className="w-3.5 h-3.5 stroke-[3]" />
                <span>Apply Custom Theme</span>
              </motion.button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
};
