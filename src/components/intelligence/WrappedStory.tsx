import React, { useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { X, ChevronLeft, ChevronRight, Share2, Download, Check } from 'lucide-react';
import { useTransactionStore } from '../../store/useTransactionStore';
import { useToastStore } from '../../store/useToastStore';
import { summarizePeriod } from '../../finance/periodSummary';
import { buildWrappedStory } from '../../domain/wrapped/wrappedBuilder';
import { getNativePlugin } from '../../native/nativeBridge';
import { triggerHaptic } from '../../utils/haptics';
import { prefersReducedMotion } from '../../styles/motion';
import { useTranslation } from '../../i18n/useTranslation';

function prevMonthKey(): string {
  const now = new Date();
  const base = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  return `${base.getFullYear()}-${String(base.getMonth() + 1).padStart(2, '0')}`;
}

function monthBounds(key: string): { start: string; end: string } {
  const [y, m] = key.split('-').map(Number);
  const last = new Date(y, m, 0);
  return {
    start: `${y}-${String(m).padStart(2, '0')}-01`,
    end: `${y}-${String(m).padStart(2, '0')}-${String(last.getDate()).padStart(2, '0')}`,
  };
}

function inr(n: number): string {
  return `₹${Math.round(n).toLocaleString('en-IN')}`;
}

/** Renders the share card to a PNG blob (1080x1350, lightweight 2D canvas). */
async function renderShareCard(data: {
  monthLabel: string;
  year: number;
  spent: number;
  topCategory: string;
  topMerchant: string;
  netFlow: number;
}): Promise<Blob> {
  const W = 1080;
  const H = 1350;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#0C101A');
  bg.addColorStop(1, '#060810');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#10B981';
  ctx.globalAlpha = 0.12;
  ctx.beginPath();
  ctx.arc(W / 2, 300, 420, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#5EEAD4';
  ctx.font = '700 34px sans-serif';
  ctx.fillText('NYVESSA WRAPPED', W / 2, 150);
  ctx.fillStyle = '#F5F8FE';
  ctx.font = '800 64px sans-serif';
  ctx.fillText(`${data.monthLabel.toUpperCase()} ${data.year}`, W / 2, 230);
  ctx.fillStyle = '#9BA6BC';
  ctx.font = '500 30px sans-serif';
  ctx.fillText('spent', W / 2, 400);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 110px sans-serif';
  ctx.fillText(inr(data.spent), W / 2, 510);
  ctx.font = '600 32px sans-serif';
  ctx.fillStyle = '#9BA6BC';
  ctx.fillText('Top category', W / 2, 640);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 44px sans-serif';
  ctx.fillText(data.topCategory.slice(0, 26), W / 2, 695);
  ctx.fillStyle = '#9BA6BC';
  ctx.font = '600 32px sans-serif';
  ctx.fillText('Top merchant', W / 2, 790);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 44px sans-serif';
  ctx.fillText(data.topMerchant.slice(0, 26), W / 2, 845);
  ctx.fillStyle = '#9BA6BC';
  ctx.font = '600 32px sans-serif';
  ctx.fillText('Net flow', W / 2, 940);
  ctx.fillStyle = data.netFlow >= 0 ? '#34D399' : '#FB7185';
  ctx.font = '800 60px sans-serif';
  ctx.fillText(`${data.netFlow >= 0 ? '+' : '−'}${inr(Math.abs(data.netFlow))}`, W / 2, 1010);
  ctx.fillStyle = '#5EEAD4';
  ctx.font = '700 30px sans-serif';
  ctx.fillText('“Know Your Money.”', W / 2, 1150);
  ctx.fillStyle = '#66718A';
  ctx.font = '600 26px sans-serif';
  ctx.fillText('NYVESSA · by NYXEN', W / 2, 1200);
  const blob: Blob | null = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('Render failed');
  return blob;
}

async function blobToBase64(blob: Blob): Promise<string> {
  const buf = await blob.arrayBuffer();
  let binary = '';
  const bytes = new Uint8Array(buf);
  const chunk = 8192;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export const WrappedEntryCard: React.FC<{ onOpen: () => void }> = ({ onOpen }) => {
  const transactions = useTransactionStore((s) => s.transactions);
  const accounts = useTransactionStore((s) => s.accounts);
  const categories = useTransactionStore((s) => s.categories);
  const { t } = useTranslation();

  const story = useMemo(() => {
    try {
      const key = prevMonthKey();
      const b = monthBounds(key);
      const cur = summarizePeriod(transactions || [], accounts || [], categories || [], b.start, b.end);
      const pb = monthBounds(`${b.start.slice(0, 4)}-${String(Math.max(1, parseInt(b.start.slice(5, 7), 10) - 1)).padStart(2, '0')}`);
      const prev = summarizePeriod(transactions || [], accounts || [], categories || [], pb.start, pb.end);
      const txs = (transactions || []).filter((x) => x && x.date >= b.start && x.date <= b.end);
      return buildWrappedStory(key, cur, prev, txs);
    } catch {
      return null;
    }
  }, [transactions, accounts, categories]);

  if (!story || !story.eligible) return null;

  return (
    <section aria-label={t('wrappedTitle')} className="rounded-3xl p-5 relative overflow-hidden cursor-pointer active:scale-[0.99] transition-transform btn-accent-gradient text-white" onClick={() => { triggerHaptic('medium'); onOpen(); }} role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen(); } }}>
      <div className="text-[11px] font-bold tracking-[0.14em] uppercase opacity-80">Your month in money</div>
      <div className="text-lg font-extrabold mt-1">{t('wrappedReady', { month: story.monthLabel })}</div>
      <div className="mt-3 inline-flex items-center gap-1.5 text-xs font-bold bg-white/20 rounded-xl px-3 py-2">
        {t('wrappedSeeMonth')}
        <ChevronRight className="w-3.5 h-3.5" aria-hidden />
      </div>
    </section>
  );
};

export const WrappedStory: React.FC<{ isOpen: boolean; onClose: () => void }> = ({
  isOpen,
  onClose,
}) => {
  const transactions = useTransactionStore((s) => s.transactions);
  const accounts = useTransactionStore((s) => s.accounts);
  const categories = useTransactionStore((s) => s.categories);
  const { showToast } = useToastStore();
  const { t } = useTranslation();
  const [index, setIndex] = useState(0);
  const [busy, setBusy] = useState(false);
  const reduced = prefersReducedMotion();

  const story = useMemo(() => {
    const key = prevMonthKey();
    const b = monthBounds(key);
    const cur = summarizePeriod(transactions || [], accounts || [], categories || [], b.start, b.end);
    const pb = monthBounds(`${b.start.slice(0, 4)}-${String(Math.max(1, parseInt(b.start.slice(5, 7), 10) - 1)).padStart(2, '0')}`);
    const prev = summarizePeriod(transactions || [], accounts || [], categories || [], pb.start, pb.end);
    const txs = (transactions || []).filter((x) => x && x.date >= b.start && x.date <= b.end);
    return buildWrappedStory(key, cur, prev, txs);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, transactions, accounts, categories]);

  if (!isOpen || !story || !story.eligible) return null;
  const cards = story.cards;
  const card = cards[Math.min(index, cards.length - 1)];
  const last = index >= cards.length - 1;

  const go = (dir: 1 | -1) => {
    triggerHaptic('selection');
    setIndex((i) => Math.min(cards.length - 1, Math.max(0, i + dir)));
  };

  const saveImage = async (share: boolean) => {
    if (!story.share || busy) return;
    setBusy(true);
    try {
      const blob = await renderShareCard(story.share);
      const base64 = await blobToBase64(blob);
      const { Filesystem, Directory } = await import('@capacitor/filesystem');
      const fileName = `Nyvessa_Wrapped_${story.monthLabel}_${story.year}.png`;
      await Filesystem.writeFile({
        path: `wrapped/${fileName}`,
        directory: Directory.Cache,
        data: base64,
        recursive: true,
      });
      if (share) {
        const native = getNativePlugin();
        if (!native) throw new Error('Share unavailable');
        const res = await native.shareFile({
          path: `wrapped/${fileName}`,
          mime: 'image/png',
          title: `Nyvessa Wrapped — ${story.monthLabel}`,
        });
        if (!res?.ok) throw new Error('Share sheet did not open');
      } else {
        showToast('Story image saved to cache — share it from any app.');
      }
      triggerHaptic('success');
    } catch {
      triggerHaptic('error');
      showToast('Could not create the share image.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#060810]"
      role="dialog"
      aria-modal="true"
      aria-label={`${t('wrappedTitle')} — ${story.monthLabel}`}
      style={{ paddingTop: 'max(12px, var(--safe-top))', paddingBottom: 'max(12px, var(--safe-bottom))' }}
    >
      <div className="w-full max-w-md h-full flex flex-col px-5 py-4">
        {/* Progress */}
        <div className="flex gap-1 pt-1" aria-hidden>
          {cards.map((c, i) => (
            <span
              key={c.id}
              className={`h-1 flex-1 rounded-full ${i <= index ? 'bg-[#5EEAD4]' : 'bg-white/15'}`}
            />
          ))}
        </div>
        <div className="flex items-center justify-between py-3">
          <span className="text-[11px] font-bold tracking-[0.14em] text-[#5EEAD4] uppercase">
            {t('wrappedTitle')}
          </span>
          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              setIndex(0);
              onClose();
            }}
            aria-label="Close story"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full text-white/70 active:text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Card stage with tap zones */}
        <div className="relative flex-1 flex items-stretch" aria-live="polite">
          <button
            type="button"
            aria-label="Previous card"
            onClick={() => go(-1)}
            className="absolute left-0 top-0 bottom-0 w-[30%] z-10 cursor-pointer"
          />
          <button
            type="button"
            aria-label="Next card"
            onClick={() => go(1)}
            className="absolute right-0 top-0 bottom-0 w-[70%] z-10 cursor-pointer"
          />
          <AnimatePresence mode="wait" custom={index}>
            <motion.div
              key={card.id}
              initial={reduced ? { opacity: 0 } : { opacity: 0, x: 48 }}
              animate={reduced ? { opacity: 1 } : { opacity: 1, x: 0 }}
              exit={reduced ? { opacity: 0 } : { opacity: 0, x: -48 }}
              transition={{ duration: 0.22 }}
              className="flex-1 rounded-3xl bg-[#0C101A] border border-white/10 p-6 flex flex-col justify-center space-y-3"
            >
              <div className="text-[11px] font-bold tracking-[0.14em] uppercase text-[#5EEAD4]">
                {card.title}
              </div>
              <div className="text-2xl font-extrabold text-white leading-tight">{card.headline}</div>
              <ul className="space-y-1.5 pt-1">
                {card.lines.map((l) => (
                  <li key={l} className="text-sm text-white/80 font-medium">
                    {l}
                  </li>
                ))}
              </ul>
              {/* Screen-reader summary is the same content (no color-only meaning). */}
              <span className="sr-only">
                Card {index + 1} of {cards.length}: {card.title}. {card.headline} {card.lines.join('. ')}
              </span>
            </motion.div>
          </AnimatePresence>
        </div>

        {/* Controls */}
        <div className="flex items-center justify-between pt-4">
          <button
            type="button"
            onClick={() => go(-1)}
            disabled={index === 0}
            aria-label="Previous"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full text-white/70 disabled:opacity-30 cursor-pointer"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          {last ? (
            <div className="flex gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void saveImage(false)}
                className="flex items-center gap-1.5 px-4 py-2.5 rounded-2xl bg-white/10 text-white text-xs font-bold cursor-pointer min-h-[44px] disabled:opacity-50"
              >
                <Download className="w-4 h-4" aria-hidden />
                {t('wrappedSaveStory')}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void saveImage(true)}
                className="flex items-center gap-1.5 px-4 py-2.5 rounded-2xl bg-white/10 text-white text-xs font-bold cursor-pointer min-h-[44px] disabled:opacity-50"
              >
                <Share2 className="w-4 h-4" aria-hidden />
                {t('wrappedShare')}
              </button>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('success');
                  setIndex(0);
                  onClose();
                }}
                className="flex items-center gap-1.5 px-4 py-2.5 rounded-2xl bg-[#10B981] text-[#052E16] text-xs font-bold cursor-pointer min-h-[44px]"
              >
                <Check className="w-4 h-4" aria-hidden />
                {t('wrappedDone')}
              </button>
            </div>
          ) : (
            <span className="text-[11px] text-white/40 font-mono">
              {index + 1} / {cards.length}
            </span>
          )}
          <button
            type="button"
            onClick={() => go(1)}
            disabled={last}
            aria-label="Next"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full text-white/70 disabled:opacity-30 cursor-pointer"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>
      </div>
    </div>
  );
};
