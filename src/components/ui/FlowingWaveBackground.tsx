import React from 'react';
import { motion } from 'motion/react';

interface FlowingWaveBackgroundProps {
  step: number;
}

export const FlowingWaveBackground: React.FC<FlowingWaveBackgroundProps> = ({ step }) => {
  // Compute dynamic wave parameters per step to convey natural environmental progression
  const waveConfigs = [
    { scale: 1.0, y: 0, opacity: 0.18, rotate: 0 },
    { scale: 1.05, y: -8, opacity: 0.22, rotate: 2 },
    { scale: 1.1, y: 4, opacity: 0.2, rotate: -3 },
    { scale: 1.15, y: -10, opacity: 0.24, rotate: 4 },
    { scale: 1.08, y: 2, opacity: 0.19, rotate: -2 },
    { scale: 1.12, y: -6, opacity: 0.22, rotate: 3 },
    { scale: 1.18, y: 6, opacity: 0.25, rotate: -4 },
    { scale: 1.14, y: -4, opacity: 0.21, rotate: 2 },
    { scale: 1.2, y: 8, opacity: 0.26, rotate: -5 },
    { scale: 1.25, y: 0, opacity: 0.28, rotate: 0 },
  ];

  const currentConfig = waveConfigs[Math.min(step - 1, waveConfigs.length - 1)] || waveConfigs[0];

  return (
    <div className="absolute inset-0 pointer-events-none overflow-hidden z-0 flex items-center justify-center">
      {/* Ambient Radial Accent Gradients (transform/opacity only — compositor friendly) */}
      <motion.div
        animate={{
          scale: [1, 1.08, 1],
          opacity: [0.06, 0.1, 0.06],
        }}
        transition={{ duration: 6, repeat: Infinity, ease: 'easeInOut' }}
        className="absolute top-1/3 -right-20 w-80 h-80 rounded-full bg-[var(--color-accent)] blur-3xl will-change-transform"
      />
      <motion.div
        animate={{
          scale: [1.08, 1, 1.08],
          opacity: [0.04, 0.08, 0.04],
        }}
        transition={{ duration: 7, repeat: Infinity, ease: 'easeInOut' }}
        className="absolute bottom-1/4 -left-20 w-72 h-72 rounded-full bg-teal-500 blur-3xl will-change-transform"
      />

      {/* Signature Multi-Layered Nyvessa Wave Geometry */}
      <motion.svg
        viewBox="0 0 500 500"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="w-[140%] h-[140%] opacity-[0.14] dark:opacity-[0.22] select-none"
        animate={{
          scale: currentConfig.scale,
          y: currentConfig.y,
          rotate: currentConfig.rotate,
        }}
        transition={{
          type: 'spring',
          stiffness: 45,
          damping: 18,
          mass: 0.8,
        }}
      >
        <defs>
          <linearGradient id="nyvessaWaveGrad1" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#10B981" stopOpacity="0.8" />
            <stop offset="50%" stopColor="#008F7A" stopOpacity="0.6" />
            <stop offset="100%" stopColor="#06B6D4" stopOpacity="0.2" />
          </linearGradient>
          <linearGradient id="nyvessaWaveGrad2" x1="100%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#008F7A" stopOpacity="0.6" />
            <stop offset="100%" stopColor="#10B981" stopOpacity="0.1" />
          </linearGradient>
        </defs>

        {/* Primary flow wave (static path; gentle compositor-friendly drift) */}
        <motion.g
          animate={{ rotate: [0, 3, 0], scale: [1, 1.02, 1] }}
          transition={{ duration: 9, repeat: Infinity, ease: 'easeInOut' }}
          style={{ originX: '50%', originY: '50%' }}
        >
          <path
            d="M 50 250 C 150 150, 250 350, 450 220 C 550 150, 450 450, 250 420 C 100 400, 0 350, 50 250 Z"
            fill="url(#nyvessaWaveGrad1)"
          />
        </motion.g>

        {/* Secondary counter-flow wave (static path; gentle counter-drift) */}
        <motion.g
          animate={{ rotate: [0, -3, 0], scale: [1.02, 1, 1.02] }}
          transition={{ duration: 11, repeat: Infinity, ease: 'easeInOut' }}
          style={{ originX: '50%', originY: '50%' }}
        >
          <path
            d="M 100 200 C 220 120, 280 300, 420 180 C 480 250, 380 400, 200 360 C 80 340, 40 260, 100 200 Z"
            fill="url(#nyvessaWaveGrad2)"
          />
        </motion.g>
      </motion.svg>
    </div>
  );
};
