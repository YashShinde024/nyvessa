import React from 'react';

/**
 * CaptureArtHero — Bespoke signature vector illustration for the NYVESSA Capture Center.
 * Depicts a floating cryptographic financial receipt with active holographic scanning lines,
 * flowing data particle orbits, and conversion into a secure verified ledger node.
 */
export const CaptureArtHero: React.FC<{ className?: string; isScanning?: boolean }> = ({
  className = '',
  isScanning = false,
}) => {
  return (
    <div className={`relative w-full max-w-[280px] mx-auto aspect-[16/11] flex items-center justify-center ${className}`}>
      <svg
        viewBox="0 0 280 200"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="w-full h-full drop-shadow-[0_12px_24px_rgba(0,143,122,0.14)]"
        role="img"
        aria-label="Capture Center Scanner Artwork"
      >
        <defs>
          <linearGradient id="docGrad" x1="50" y1="20" x2="190" y2="180" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="var(--bg-surface-elevated)" stopOpacity="0.95" />
            <stop offset="100%" stopColor="var(--bg-surface-2)" stopOpacity="0.7" />
          </linearGradient>

          <linearGradient id="laserBeam" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="var(--color-accent)" stopOpacity="0" />
            <stop offset="30%" stopColor="var(--color-accent)" stopOpacity="0.8" />
            <stop offset="50%" stopColor="#5EEAD4" stopOpacity="1" />
            <stop offset="70%" stopColor="var(--color-accent)" stopOpacity="0.8" />
            <stop offset="100%" stopColor="var(--color-accent)" stopOpacity="0" />
          </linearGradient>

          <linearGradient id="laserGlow" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--color-accent)" stopOpacity="0.35" />
            <stop offset="100%" stopColor="var(--color-accent)" stopOpacity="0" />
          </linearGradient>

          <filter id="glowFilter" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="3" result="blur" />
            <feComposite in="SourceGraphic" in2="blur" operator="over" />
          </filter>
        </defs>

        {/* Ambient Orbiting Wave Lines */}
        <path
          d="M 20 160 C 60 190, 110 180, 160 150 S 240 100, 265 120"
          stroke="var(--color-accent)"
          strokeWidth="1.5"
          strokeDasharray="4 4"
          strokeOpacity="0.35"
          className="nyvessa-flow-dash"
        />
        <path
          d="M 15 60 C 60 30, 120 40, 180 80 S 240 130, 265 80"
          stroke="var(--color-accent)"
          strokeWidth="1"
          strokeOpacity="0.25"
        />

        {/* Floating Perspective Document Base */}
        <g transform="translate(68, 22)">
          {/* Subtle Document Drop Shadow */}
          <rect
            x="4"
            y="8"
            width="136"
            height="156"
            rx="16"
            fill="#000000"
            fillOpacity="0.08"
            className="dark:fill-black dark:fill-opacity-40"
          />

          {/* Document Sheet Body */}
          <rect
            x="0"
            y="0"
            width="144"
            height="160"
            rx="16"
            fill="url(#docGrad)"
            stroke="var(--border-glass)"
            strokeWidth="1.5"
          />

          {/* Document Corner Accent Marks */}
          <path d="M 12 20 H 22 M 12 20 V 30" stroke="var(--color-accent)" strokeWidth="2" strokeLinecap="round" />
          <path d="M 132 20 H 122 M 132 20 V 30" stroke="var(--color-accent)" strokeWidth="2" strokeLinecap="round" />
          <path d="M 12 140 H 22 M 12 140 V 130" stroke="var(--color-accent)" strokeWidth="2" strokeLinecap="round" />
          <path d="M 132 140 H 122 M 132 140 V 130" stroke="var(--color-accent)" strokeWidth="2" strokeLinecap="round" />

          {/* Document Header lines (mock merchant & brand) */}
          <circle cx="28" cy="40" r="7" fill="var(--color-accent-muted)" stroke="var(--color-accent)" strokeWidth="1.5" />
          <rect x="42" y="36" width="56" height="8" rx="4" fill="var(--text-primary)" fillOpacity="0.75" />
          <rect x="42" y="48" width="36" height="5" rx="2.5" fill="var(--text-tertiary)" fillOpacity="0.5" />

          {/* Divider */}
          <line x1="20" y1="64" x2="124" y2="64" stroke="var(--border-subtle)" strokeWidth="1" strokeDasharray="3 3" />

          {/* Central Amount Hero Mock */}
          <rect x="32" y="78" width="80" height="16" rx="6" fill="var(--color-accent-muted)" stroke="var(--color-accent)" strokeWidth="1" strokeOpacity="0.4" />
          <rect x="44" y="83" width="56" height="6" rx="3" fill="var(--color-accent)" fillOpacity="0.9" />

          {/* Breakdown Lines */}
          <rect x="24" y="106" width="48" height="5" rx="2.5" fill="var(--text-tertiary)" fillOpacity="0.4" />
          <rect x="94" y="106" width="26" height="5" rx="2.5" fill="var(--text-secondary)" fillOpacity="0.5" />
          <rect x="24" y="118" width="38" height="5" rx="2.5" fill="var(--text-tertiary)" fillOpacity="0.4" />
          <rect x="94" y="118" width="26" height="5" rx="2.5" fill="var(--text-secondary)" fillOpacity="0.5" />

          {/* Micro QR/Barcode pattern at bottom */}
          <g transform="translate(48, 134)" opacity="0.6">
            <line x1="0" y1="0" x2="0" y2="10" stroke="var(--text-secondary)" strokeWidth="2" />
            <line x1="4" y1="0" x2="4" y2="10" stroke="var(--text-secondary)" strokeWidth="1" />
            <line x1="8" y1="0" x2="8" y2="10" stroke="var(--text-secondary)" strokeWidth="3" />
            <line x1="14" y1="0" x2="14" y2="10" stroke="var(--text-secondary)" strokeWidth="1.5" />
            <line x1="18" y1="0" x2="18" y2="10" stroke="var(--text-secondary)" strokeWidth="2" />
            <line x1="24" y1="0" x2="24" y2="10" stroke="var(--text-secondary)" strokeWidth="1" />
            <line x1="30" y1="0" x2="30" y2="10" stroke="var(--text-secondary)" strokeWidth="2.5" />
            <line x1="36" y1="0" x2="36" y2="10" stroke="var(--text-secondary)" strokeWidth="1.5" />
            <line x1="42" y1="0" x2="42" y2="10" stroke="var(--text-secondary)" strokeWidth="3" />
            <line x1="48" y1="0" x2="48" y2="10" stroke="var(--text-secondary)" strokeWidth="1" />
          </g>

          {/* Animated Laser Scanning Beam and Trail */}
          <g className="nyvessa-scan-sweep pointer-events-none">
            {/* Soft vertical gradient wash under beam */}
            <rect x="0" y="-30" width="144" height="30" fill="url(#laserGlow)" />
            {/* Crisp laser hairline */}
            <rect x="0" y="0" width="144" height="2.5" fill="url(#laserBeam)" filter="url(#glowFilter)" />
          </g>
        </g>

        {/* Orbiting Ledger Data Particles */}
        <circle cx="54" cy="95" r="4.5" fill="var(--color-accent)" opacity="0.9" />
        <circle cx="225" cy="75" r="3.5" fill="var(--color-accent)" opacity="0.8" />
        <circle cx="238" cy="142" r="5" fill="#5EEAD4" opacity="0.9" />
        <circle cx="42" cy="148" r="3" fill="var(--color-accent)" opacity="0.6" />

        {/* Connection flow lines between particles and document */}
        <path d="M 54 95 L 68 85" stroke="var(--color-accent)" strokeWidth="1" strokeOpacity="0.4" />
        <path d="M 212 90 L 225 75" stroke="var(--color-accent)" strokeWidth="1" strokeOpacity="0.4" />
        <path d="M 212 140 L 238 142" stroke="var(--color-accent)" strokeWidth="1.5" strokeOpacity="0.5" />
      </svg>
    </div>
  );
};
