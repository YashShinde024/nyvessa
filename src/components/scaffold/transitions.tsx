import React from 'react';
import { motion } from 'motion/react';
import { motionEasings, prefersReducedMotion } from '../../styles/motion';
import { haptics } from '../../native/haptics';

/** SharedAxis: forward continuity for push, reverse for pop. */
export function SharedAxis({
  routeKey,
  children,
  direction = 1,
}: {
  routeKey: string;
  children: React.ReactNode;
  direction?: 1 | -1;
}) {
  const reduce = prefersReducedMotion();
  if (reduce) return <div key={routeKey}>{children}</div>;
  return (
    <motion.div
      key={routeKey}
      initial={{ x: 56 * direction, opacity: 0 }}
      animate={{ x: 0, opacity: 1 }}
      exit={{ x: -40 * direction, opacity: 0 }}
      transition={{ type: 'spring', damping: 30, stiffness: 320 }}
    >
      {children}
    </motion.div>
  );
}

/** ScaleFade: sheets, dialogs, FAB expansions. */
export function ScaleFade({
  open,
  children,
  label,
}: {
  open: boolean;
  children: React.ReactNode;
  label?: string;
}) {
  const reduce = prefersReducedMotion();
  if (!open) return null;
  return (
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-label={label ?? 'Dialog'}
      initial={reduce ? { opacity: 0 } : { scale: 0.96, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      exit={{ scale: 0.97, opacity: 0 }}
      transition={{ duration: reduce ? 0 : 0.16, ease: motionEasings.out }}
    >
      {children}
    </motion.div>
  );
}

/** Pressable: rows + tiles get spring feedback + selection haptic. */
export function Pressable({
  children,
  onPress,
  label,
}: {
  children: React.ReactNode;
  onPress: () => void;
  label: string;
}) {
  const reduce = prefersReducedMotion();
  return (
    <motion.button
      type="button"
      aria-label={label}
      whileTap={reduce ? undefined : { scale: 0.97 }}
      transition={{ type: 'spring', damping: 26, stiffness: 500 }}
      onClick={() => {
        void haptics.selection();
        onPress();
      }}
      style={{ minHeight: 44, width: '100%', textAlign: 'left', cursor: 'pointer' }}
    >
      {children}
    </motion.button>
  );
}
