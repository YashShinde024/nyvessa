import React, { useEffect, useRef, useState } from 'react';
import { prefersReducedMotion } from '../../styles/motion';

interface NyvessaNumberDisplayProps {
  value: number;
  format: (v: number) => string;
  className?: string;
  durationMs?: number;
}

/** Smooth number transitions — never an abrupt text swap. Transform-free, rAF-driven. */
export const NyvessaNumberDisplay: React.FC<NyvessaNumberDisplayProps> = ({
  value,
  format,
  className = '',
  durationMs = 420,
}) => {
  const [display, setDisplay] = useState(value);
  const fromRef = useRef(value);
  const rafRef = useRef<number>(0);

  useEffect(() => {
    const from = fromRef.current;
    if (from === value) return;
    if (prefersReducedMotion()) {
      setDisplay(value);
      fromRef.current = value;
      return;
    }
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / durationMs);
      // easeOut cubic
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplay(from + (value - from) * eased);
      if (t < 1) {
        rafRef.current = requestAnimationFrame(tick);
      } else {
        fromRef.current = value;
      }
    };
    cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafRef.current);
  }, [value, durationMs]);

  return (
    <span className={`tnum tabular-nums ${className}`} aria-live="polite">
      {format(display)}
    </span>
  );
};
