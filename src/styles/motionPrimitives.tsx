import React from 'react';
import { motion } from 'motion/react';
import { motionDurations, motionEasings, prefersReducedMotion } from './motion';

/** Centralized duration respecting reduced-motion. */
function dur(kind: keyof typeof motionDurations): number {
  return prefersReducedMotion() ? 0.01 : motionDurations[kind];
}

const rm = (node: React.ReactNode) => (prefersReducedMotion() ? <>{node}</> : node);

export const FadeThrough: React.FC<{ children: React.ReactNode; className?: string; delay?: number }> = ({
  children, className = '', delay = 0,
}) => (
  <motion.div
    initial={{ opacity: 0, y: 8 }}
    animate={{ opacity: 1, y: 0 }}
    exit={{ opacity: 0, y: -6 }}
    transition={{ duration: dur('standard'), ease: motionEasings.out, delay }}
    className={className}
  >
    {children}
  </motion.div>
);

export const SharedAxis: React.FC<{ children: React.ReactNode; className?: string; x?: number }> = ({
  children, className = '', x = 16,
}) => (
  <motion.div
    initial={{ opacity: 0, x }}
    animate={{ opacity: 1, x: 0 }}
    exit={{ opacity: 0, x: -x }}
    transition={{ duration: dur('standard'), ease: motionEasings.standard }}
    className={className}
  >
    {children}
  </motion.div>
);

export const ScaleFade: React.FC<{ children: React.ReactNode; className?: string }> = ({ children, className = '' }) => (
  <motion.div
    initial={{ opacity: 0, scale: 0.96 }}
    animate={{ opacity: 1, scale: 1 }}
    exit={{ opacity: 0, scale: 0.97 }}
    transition={{ duration: dur('fast'), ease: motionEasings.out }}
    className={className}
  >
    {children}
  </motion.div>
);

export const SpringIn: React.FC<{ children: React.ReactNode; className?: string }> = ({ children, className = '' }) => (
  <motion.div
    initial={{ opacity: 0, scale: 0.94, y: 10 }}
    animate={{ opacity: 1, scale: 1, y: 0 }}
    transition={{ type: 'spring', damping: 28, stiffness: 380 }}
    className={className}
  >
    {children}
  </motion.div>
);

export const StaggerChildren: React.FC<{ children: React.ReactNode; className?: string; stagger?: number }> = ({
  children, className = '', stagger = 0.05,
}) => (
  <motion.div
    initial="hidden"
    animate="show"
    variants={{ hidden: {}, show: { transition: { staggerChildren: prefersReducedMotion() ? 0 : stagger } } }}
    className={className}
  >
    {children}
  </motion.div>
);

export const StaggerItem: React.FC<{ children: React.ReactNode; className?: string }> = ({ children, className = '' }) => (
  <motion.div
    variants={{ hidden: { opacity: 0, y: 10 }, show: { opacity: 1, y: 0, transition: { duration: dur('standard'), ease: motionEasings.out } } }}
    className={className}
  >
    {children}
  </motion.div>
);

export const ExpandCollapse: React.FC<{ open: boolean; children: React.ReactNode; className?: string }> = ({
  open, children, className = '',
}) => (
  <motion.div
    initial={false}
    animate={{ height: open ? 'auto' : 0, opacity: open ? 1 : 0 }}
    transition={{ duration: dur('standard'), ease: motionEasings.out }}
    className={`overflow-hidden ${className}`}
  >
    {children}
  </motion.div>
);

export const NavigationTransition: React.FC<{ tabKey: string; children: React.ReactNode; className?: string }> = ({
  tabKey, children, className = '',
}) => (
  <motion.div
    key={tabKey}
    initial={{ opacity: 0, y: 10 }}
    animate={{ opacity: 1, y: 0 }}
    exit={{ opacity: 0, y: 0 }}
    transition={{ duration: dur('page'), ease: motionEasings.out }}
    className={className}
  >
    {rm(children)}
  </motion.div>
);

/** Spring exit (gentle lift + fade, transform/opacity only). */
export const SpringOut: React.FC<{ children: React.ReactNode; className?: string }> = ({ children, className = '' }) => (
  <motion.div
    exit={{ opacity: 0, scale: 0.96, y: 8 }}
    transition={{ duration: dur('fast'), ease: motionEasings.emphasis }}
    className={className}
  >
    {children}
  </motion.div>
);

/** NumberMorph — smooth numeric transitions; instant under reduced-motion. */
export const NumberMorph: React.FC<{ value: number; format: (n: number) => string; className?: string; label?: string }> = ({
  value, format, className = '', label,
}) => {
  const [display, setDisplay] = React.useState(value);
  const reduce = prefersReducedMotion();
  React.useEffect(() => {
    if (reduce) { setDisplay(value); return; }
    const from = display;
    if (from === value) return;
    const t0 = performance.now();
    const durMs = 420;
    let raf = 0;
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0) / durMs);
      const e = 1 - Math.pow(1 - k, 3);
      setDisplay(from + (value - from) * e);
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return <span className={`tabular-nums ${className}`} aria-label={label ?? format(value)}>{format(display)}</span>;
};

/** SuccessMorph — pop-in confirmation for saved/completed states. */
export const SuccessMorph: React.FC<{ children: React.ReactNode; className?: string }> = ({ children, className = '' }) => (
  <motion.div
    initial={{ opacity: 0, scale: 0.92 }}
    animate={{ opacity: 1, scale: 1 }}
    transition={prefersReducedMotion() ? { duration: 0.01 } : { type: 'spring', damping: 22, stiffness: 320 }}
    className={`nyvessa-pop ${className}`}
  >
    {children}
  </motion.div>
);

/** ArtworkReveal — slow fade/scale entrance for brand artwork. */
export const ArtworkReveal: React.FC<{ children: React.ReactNode; className?: string; delay?: number }> = ({
  children, className = '', delay = 0,
}) => (
  <motion.div
    initial={{ opacity: 0, scale: 0.96 }}
    animate={{ opacity: 1, scale: 1 }}
    transition={{ duration: dur('emphasis'), ease: motionEasings.out, delay }}
    className={className}
  >
    {children}
  </motion.div>
);

/** ArtworkMorph — crossfade between two artworks (phase transitions). */
export const ArtworkMorph: React.FC<{ artKey: string; children: React.ReactNode; className?: string }> = ({
  artKey, children, className = '',
}) => (
  <motion.div
    key={artKey}
    initial={{ opacity: 0, scale: 0.97 }}
    animate={{ opacity: 1, scale: 1 }}
    exit={{ opacity: 0, scale: 0.98 }}
    transition={{ duration: dur('standard'), ease: motionEasings.out }}
    className={className}
  >
    {children}
  </motion.div>
);

/** SharedElementTransition — layout-anchored morph between related surfaces. */
export const SharedElementTransition: React.FC<{ sharedId: string; children: React.ReactNode; className?: string }> = ({
  sharedId, children, className = '',
}) => (
  <motion.div layoutId={prefersReducedMotion() ? undefined : sharedId} className={className}>
    {children}
  </motion.div>
);

/** SheetEnter / SheetExit — canonical bottom-sheet motion pair. */
export const SheetEnter: React.FC<{ children: React.ReactNode; className?: string }> = ({ children, className = '' }) => (
  <motion.div
    initial={{ y: '100%' }}
    animate={{ y: 0 }}
    transition={prefersReducedMotion() ? { duration: 0.01 } : { type: 'spring', damping: 32, stiffness: 380 }}
    className={className}
  >
    {children}
  </motion.div>
);
export const SkeletonMorph: React.FC<{ loading: boolean; skeleton: React.ReactNode; children: React.ReactNode }> = ({
  loading, skeleton, children,
}) => (
  <div className="relative">
    {loading ? (
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>{skeleton}</motion.div>
    ) : (
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: dur('fast') }}>{children}</motion.div>
    )}
  </div>
);
