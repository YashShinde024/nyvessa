import React from 'react';
import { motion } from 'motion/react';
import { prefersReducedMotion } from '../../styles/motion';

export type OnboardingArtKind =
  | 'logo-reveal'
  | 'identity-node'
  | 'money-constellation'
  | 'accounts-formation'
  | 'capture-radar'
  | 'intelligence-ribbons'
  | 'vault-sanctuary'
  | 'completion-morph';

interface OnboardingArtworkProps {
  kind: OnboardingArtKind;
  className?: string;
  name?: string;
  currencySymbol?: string;
  balance?: string;
  accountCount?: number;
}

/**
 * Bespoke luxury vector artwork system for NYVESSA onboarding scenes.
 * Renders precise SVG topology, orbits, glowing nodes, and clean vector geometry.
 */
export const OnboardingArtwork: React.FC<OnboardingArtworkProps> = ({
  kind,
  className = 'w-full h-auto max-h-[220px]',
  name = 'You',
  currencySymbol = '₹',
  balance = '0',
  accountCount = 1,
}) => {
  const reduce = prefersReducedMotion();

  switch (kind) {
    case 'logo-reveal':
      return (
        <svg viewBox="0 0 280 200" fill="none" className={className} aria-hidden="true">
          {/* Background orbital rings */}
          <motion.circle
            cx="140"
            cy="100"
            r="70"
            stroke="var(--color-accent)"
            strokeWidth="1.2"
            strokeDasharray="4 4"
            opacity="0.25"
            animate={reduce ? undefined : { rotate: 360 }}
            transition={{ duration: 40, repeat: Infinity, ease: 'linear' }}
            style={{ transformOrigin: '140px 100px' }}
          />
          <motion.circle
            cx="140"
            cy="100"
            r="45"
            stroke="var(--color-accent)"
            strokeWidth="1.5"
            opacity="0.4"
          />

          {/* Converging Flow Curves */}
          <path
            d="M 30 140 C 70 140, 100 110, 140 100 S 210 60, 250 60"
            stroke="var(--color-accent)"
            strokeWidth="2.5"
            strokeLinecap="round"
            opacity="0.85"
            strokeDasharray="6 4"
            className="nyvessa-flow-dash"
          />
          <path
            d="M 30 60 C 80 60, 100 90, 140 100 S 200 140, 250 140"
            stroke="var(--color-accent)"
            strokeWidth="2"
            strokeLinecap="round"
            opacity="0.5"
          />

          {/* Central Logo Monogram Resolving Node with Real NYVESSA Icon */}
          <circle cx="140" cy="100" r="30" fill="var(--bg-surface-elevated)" stroke="var(--color-accent)" strokeWidth="2.5" />
          <image
            href="/brand/nyvessa-icon.png"
            x="118"
            y="78"
            width="44"
            height="44"
            preserveAspectRatio="xMidYMid slice"
            style={{ borderRadius: '12px' }}
          />

          {/* Orbital Satellites */}
          <circle cx="80" cy="80" r="5" fill="var(--color-accent)" />
          <circle cx="200" cy="120" r="5" fill="var(--color-accent)" />
        </svg>
      );

    case 'identity-node':
      return (
        <svg viewBox="0 0 280 180" fill="none" className={className} aria-hidden="true">
          {/* Identity Concentric Frames */}
          <rect
            x="95"
            y="25"
            width="90"
            height="90"
            rx="28"
            fill="var(--bg-surface-elevated)"
            stroke="var(--color-accent)"
            strokeWidth="2"
          />
          <rect
            x="85"
            y="15"
            width="110"
            height="110"
            rx="34"
            stroke="var(--color-accent)"
            strokeWidth="1"
            strokeDasharray="4 3"
            opacity="0.3"
          />

          {/* Initial / Name Glyph */}
          <text
            x="140"
            y="80"
            textAnchor="middle"
            fontFamily="sans-serif"
            fontWeight="800"
            fontSize="32"
            fill="var(--text-primary)"
          >
            {name.trim().charAt(0).toUpperCase() || 'Y'}
          </text>

          {/* Connecting Flow Stem */}
          <path d="M 140 115 L 140 160" stroke="var(--color-accent)" strokeWidth="2" strokeDasharray="3 3" />
          <circle cx="140" cy="160" r="4" fill="var(--color-accent)" />
        </svg>
      );

    case 'money-constellation':
      return (
        <svg viewBox="0 0 280 180" fill="none" className={className} aria-hidden="true">
          {/* Geometric Cashflow Mesh */}
          <path
            d="M 20 120 Q 80 40, 140 90 T 260 60"
            stroke="var(--color-accent)"
            strokeWidth="2.5"
            strokeLinecap="round"
            className="nyvessa-flow-dash"
            strokeDasharray="5 4"
          />
          <path d="M 20 150 Q 140 150, 260 100" stroke="var(--color-accent)" strokeWidth="1.2" opacity="0.35" />

          {/* Position Anchor Node */}
          <circle cx="140" cy="90" r="32" fill="var(--bg-surface-1)" stroke="var(--color-accent)" strokeWidth="2" />
          <text
            x="140"
            y="98"
            textAnchor="middle"
            fontFamily="monospace"
            fontWeight="800"
            fontSize="24"
            fill="var(--color-accent)"
          >
            {currencySymbol}
          </text>

          {/* Floating Markers */}
          <circle cx="60" cy="68" r="6" fill="var(--color-income)" />
          <circle cx="220" cy="74" r="5" fill="var(--color-accent)" opacity="0.8" />
        </svg>
      );

    case 'accounts-formation':
      return (
        <svg viewBox="0 0 280 180" fill="none" className={className} aria-hidden="true">
          {/* Vector Network joining into central YOU */}
          <path d="M 50 50 L 140 90" stroke="var(--color-accent)" strokeWidth="2" strokeDasharray="4 3" />
          <path d="M 50 130 L 140 90" stroke="var(--color-accent)" strokeWidth="2" strokeDasharray="4 3" />
          <path d="M 140 90 L 230 90" stroke="var(--color-accent)" strokeWidth="2.5" />

          {/* Left Account Nodes */}
          <rect x="20" y="30" width="60" height="40" rx="14" fill="var(--bg-surface-2)" stroke="var(--border-strong)" strokeWidth="1.5" />
          <text x="50" y="55" textAnchor="middle" fontSize="11" fontWeight="700" fill="var(--text-primary)">Bank</text>

          <rect x="20" y="110" width="60" height="40" rx="14" fill="var(--bg-surface-2)" stroke="var(--border-strong)" strokeWidth="1.5" />
          <text x="50" y="135" textAnchor="middle" fontSize="11" fontWeight="700" fill="var(--text-primary)">Cash</text>

          {/* Center User Hub */}
          <circle cx="140" cy="90" r="24" fill="var(--bg-surface-elevated)" stroke="var(--color-accent)" strokeWidth="2.5" />
          <text x="140" y="95" textAnchor="middle" fontSize="12" fontWeight="800" fill="var(--color-accent)">YOU</text>

          {/* Right Ledger Node */}
          <rect x="200" y="70" width="60" height="40" rx="14" fill="var(--bg-surface-1)" stroke="var(--color-accent)" strokeWidth="1.5" />
          <text x="230" y="95" textAnchor="middle" fontSize="11" fontWeight="700" fill="var(--color-accent)">Ledger</text>
        </svg>
      );

    case 'capture-radar':
      return (
        <svg viewBox="0 0 280 180" fill="none" className={className} aria-hidden="true">
          {/* Receipt Document Shape */}
          <rect x="80" y="20" width="120" height="140" rx="18" fill="var(--bg-surface-1)" stroke="var(--border-strong)" strokeWidth="1.5" />

          {/* Receipt Text Lines */}
          <rect x="98" y="40" width="40" height="6" rx="3" fill="var(--text-tertiary)" opacity="0.4" />
          <rect x="98" y="55" width="84" height="4" rx="2" fill="var(--text-tertiary)" opacity="0.25" />
          <rect x="98" y="65" width="60" height="4" rx="2" fill="var(--text-tertiary)" opacity="0.25" />
          <rect x="98" y="80" width="84" height="8" rx="4" fill="var(--color-accent)" opacity="0.8" />
          <rect x="98" y="100" width="70" height="4" rx="2" fill="var(--text-tertiary)" opacity="0.25" />
          <rect x="98" y="110" width="50" height="4" rx="2" fill="var(--text-tertiary)" opacity="0.25" />

          {/* Horizontal Laser Scanning Beam */}
          <motion.line
            x1="60"
            y1="84"
            x2="220"
            y2="84"
            stroke="var(--color-accent)"
            strokeWidth="2.5"
            animate={reduce ? undefined : { y1: [30, 140, 30], y2: [30, 140, 30] }}
            transition={{ duration: 3, repeat: Infinity, ease: 'easeInOut' }}
          />

          {/* Corner Viewfinder Targeting Brackets */}
          <path d="M 68 38 H 58 V 48" stroke="var(--color-accent)" strokeWidth="2.5" strokeLinecap="round" />
          <path d="M 212 38 H 222 V 48" stroke="var(--color-accent)" strokeWidth="2.5" strokeLinecap="round" />
          <path d="M 68 142 H 58 V 132" stroke="var(--color-accent)" strokeWidth="2.5" strokeLinecap="round" />
          <path d="M 212 142 H 222 V 132" stroke="var(--color-accent)" strokeWidth="2.5" strokeLinecap="round" />
        </svg>
      );

    case 'intelligence-ribbons':
      return (
        <svg viewBox="0 0 280 180" fill="none" className={className} aria-hidden="true">
          {/* Horizontal flowing analytics ribbons */}
          <path d="M 30 60 C 90 60, 110 40, 170 40 S 210 70, 250 70" stroke="var(--color-income)" strokeWidth="3" strokeLinecap="round" opacity="0.85" />
          <path d="M 30 100 C 80 100, 120 120, 160 120 S 210 90, 250 90" stroke="var(--color-expense)" strokeWidth="3" strokeLinecap="round" opacity="0.85" />
          <path d="M 30 140 C 70 140, 130 140, 190 140 S 220 130, 250 130" stroke="var(--color-accent)" strokeWidth="2" strokeDasharray="5 5" opacity="0.6" />

          {/* Metric Nodes */}
          <circle cx="170" cy="40" r="7" fill="var(--color-income)" />
          <circle cx="160" cy="120" r="7" fill="var(--color-expense)" />
          <circle cx="190" cy="140" r="5" fill="var(--color-accent)" />
        </svg>
      );

    case 'vault-sanctuary':
      return (
        <svg viewBox="0 0 280 180" fill="none" className={className} aria-hidden="true">
          {/* Geometric Architectural Fortress Shield */}
          <path
            d="M 140 20 L 210 50 V 105 C 210 145, 175 168, 140 178 C 105 168, 70 145, 70 105 V 50 Z"
            fill="var(--bg-surface-1)"
            stroke="var(--color-accent)"
            strokeWidth="2.5"
          />

          {/* Inner Vault Mechanism / Concentric Safe Rings */}
          <circle cx="140" cy="95" r="28" stroke="var(--color-accent)" strokeWidth="1.8" strokeDasharray="6 3" />
          <circle cx="140" cy="95" r="16" fill="var(--color-accent-muted)" stroke="var(--color-accent)" strokeWidth="2" />
          <circle cx="140" cy="95" r="5" fill="var(--color-accent)" />

          {/* Radiating Lock Spokes */}
          <line x1="140" y1="60" x2="140" y2="70" stroke="var(--color-accent)" strokeWidth="2" strokeLinecap="round" />
          <line x1="140" y1="120" x2="140" y2="130" stroke="var(--color-accent)" strokeWidth="2" strokeLinecap="round" />
          <line x1="105" y1="95" x2="115" y2="95" stroke="var(--color-accent)" strokeWidth="2" strokeLinecap="round" />
          <line x1="165" y1="95" x2="175" y2="95" stroke="var(--color-accent)" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );

    case 'completion-morph':
      return (
        <svg viewBox="0 0 280 180" fill="none" className={className} aria-hidden="true">
          {/* Expanded Universe converging into sharp center */}
          <circle cx="140" cy="90" r="75" stroke="var(--color-accent)" strokeWidth="1" opacity="0.2" />
          <circle cx="140" cy="90" r="50" stroke="var(--color-accent)" strokeWidth="1.5" opacity="0.4" strokeDasharray="5 5" />
          <circle cx="140" cy="90" r="26" fill="var(--color-accent)" opacity="0.15" />
          <circle cx="140" cy="90" r="14" fill="var(--color-accent)" />
          <polygon points="140,82 147,95 133,95" fill="var(--bg-canvas)" />
        </svg>
      );
  }
};
