import React from 'react';

export interface CharacterAvatar {
  id: string;
  name: string;
  accent: string;
  svg: string;
}

export const CHARACTER_AVATARS: CharacterAvatar[] = [
  {
    id: 'char_amber',
    name: 'Aura',
    accent: '#f59e0b',
    svg: `<svg viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg">
      <circle cx="50" cy="50" r="48" fill="#1e1b4b" stroke="#f59e0b" stroke-width="3"/>
      <circle cx="50" cy="42" r="20" fill="#fde68a"/>
      <path d="M30 40 C30 25, 70 25, 70 40 C70 48, 65 52, 60 52 C55 52, 50 56, 50 56 C50 56, 45 52, 40 52 C35 52, 30 48, 30 40 Z" fill="#d97706"/>
      <circle cx="43" cy="43" r="2.5" fill="#1e1b4b"/>
      <circle cx="57" cy="43" r="2.5" fill="#1e1b4b"/>
      <path d="M47 48 Q50 51 53 48" stroke="#1e1b4b" stroke-width="2" stroke-linecap="round"/>
      <path d="M22 88 C22 70, 36 64, 50 64 C64 64, 78 70, 78 88" fill="#f59e0b"/>
      <path d="M40 64 L50 74 L60 64" stroke="#fef3c7" stroke-width="2.5" stroke-linecap="round"/>
    </svg>`,
  },
  {
    id: 'char_sage',
    name: 'Sage',
    accent: '#10b981',
    svg: `<svg viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg">
      <circle cx="50" cy="50" r="48" fill="#064e3b" stroke="#10b981" stroke-width="3"/>
      <circle cx="50" cy="42" r="19" fill="#d1fae5"/>
      <path d="M32 36 C32 20, 68 20, 68 36 C68 44, 60 48, 50 48 C40 48, 32 44, 32 36 Z" fill="#047857"/>
      <circle cx="42" cy="42" r="2.5" fill="#064e3b"/>
      <circle cx="58" cy="42" r="2.5" fill="#064e3b"/>
      <path d="M46 47 Q50 50 54 47" stroke="#064e3b" stroke-width="2" stroke-linecap="round"/>
      <path d="M24 88 C24 72, 36 66, 50 66 C64 66, 76 72, 76 88" fill="#10b981"/>
      <circle cx="50" cy="74" r="3" fill="#a7f3d0"/>
    </svg>`,
  },
  {
    id: 'char_indigo',
    name: 'Kael',
    accent: '#6366f1',
    svg: `<svg viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg">
      <circle cx="50" cy="50" r="48" fill="#18181b" stroke="#6366f1" stroke-width="3"/>
      <circle cx="50" cy="43" r="19" fill="#e0e7ff"/>
      <path d="M30 38 C30 22, 70 20, 70 38 C70 42, 66 45, 62 44 C56 42, 54 46, 50 46 C44 46, 38 43, 30 38 Z" fill="#4338ca"/>
      <circle cx="43" cy="43" r="2.5" fill="#18181b"/>
      <circle cx="57" cy="43" r="2.5" fill="#18181b"/>
      <path d="M47 48 Q50 51 53 48" stroke="#18181b" stroke-width="2" stroke-linecap="round"/>
      <path d="M22 88 C22 72, 35 65, 50 65 C65 65, 78 72, 78 88" fill="#6366f1"/>
      <path d="M44 65 L50 73 L56 65" stroke="#e0e7ff" stroke-width="2" stroke-linecap="round"/>
    </svg>`,
  },
  {
    id: 'char_rose',
    name: 'Mira',
    accent: '#f43f5e',
    svg: `<svg viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg">
      <circle cx="50" cy="50" r="48" fill="#4c0519" stroke="#f43f5e" stroke-width="3"/>
      <circle cx="50" cy="43" r="19" fill="#ffe4e6"/>
      <path d="M30 42 C28 26, 72 26, 70 42 C70 54, 62 56, 50 56 C38 56, 30 54, 30 42 Z" fill="#be123c"/>
      <circle cx="43" cy="44" r="2.5" fill="#4c0519"/>
      <circle cx="57" cy="44" r="2.5" fill="#4c0519"/>
      <path d="M46 49 Q50 52 54 49" stroke="#4c0519" stroke-width="2" stroke-linecap="round"/>
      <path d="M22 88 C22 72, 35 66, 50 66 C65 66, 78 72, 78 88" fill="#f43f5e"/>
      <path d="M42 66 L50 75 L58 66" stroke="#fff1f2" stroke-width="2" stroke-linecap="round"/>
    </svg>`,
  },
  {
    id: 'char_slate',
    name: 'Orion',
    accent: '#0ea5e9',
    svg: `<svg viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg">
      <circle cx="50" cy="50" r="48" fill="#0f172a" stroke="#0ea5e9" stroke-width="3"/>
      <circle cx="50" cy="42" r="19" fill="#e2e8f0"/>
      <path d="M32 35 C32 20, 68 20, 68 35 C68 45, 60 49, 50 49 C40 49, 32 45, 32 35 Z" fill="#0369a1"/>
      <circle cx="43" cy="42" r="2.5" fill="#0f172a"/>
      <circle cx="57" cy="42" r="2.5" fill="#0f172a"/>
      <path d="M47 47 Q50 50 53 47" stroke="#0f172a" stroke-width="2" stroke-linecap="round"/>
      <path d="M24 88 C24 72, 36 65, 50 65 C64 65, 76 72, 76 88" fill="#0ea5e9"/>
      <circle cx="50" cy="74" r="3" fill="#bae6fd"/>
    </svg>`,
  },
  {
    id: 'char_coral',
    name: 'Zia',
    accent: '#f97316',
    svg: `<svg viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg">
      <circle cx="50" cy="50" r="48" fill="#431407" stroke="#f97316" stroke-width="3"/>
      <circle cx="50" cy="43" r="19" fill="#ffedd5"/>
      <path d="M28 40 C28 22, 72 22, 72 40 C72 52, 62 55, 50 55 C38 55, 28 52, 28 40 Z" fill="#c2410c"/>
      <circle cx="43" cy="43" r="2.5" fill="#431407"/>
      <circle cx="57" cy="43" r="2.5" fill="#431407"/>
      <path d="M46 48 Q50 51 54 48" stroke="#431407" stroke-width="2" stroke-linecap="round"/>
      <path d="M22 88 C22 71, 35 65, 50 65 C65 65, 78 71, 78 88" fill="#f97316"/>
      <path d="M43 65 L50 74 L57 65" stroke="#ffedd5" stroke-width="2" stroke-linecap="round"/>
    </svg>`,
  },
];

/**
 * Neutral geometric avatar fallback when no photo or character is set.
 */
export const NEUTRAL_AVATAR_PLACEHOLDER = `data:image/svg+xml;utf8,${encodeURIComponent(`
<svg viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg">
  <circle cx="50" cy="50" r="48" fill="#f1f5f9" stroke="#cbd5e1" stroke-width="2"/>
  <circle cx="50" cy="40" r="16" fill="#94a3b8"/>
  <path d="M26 84 C26 68, 37 62, 50 62 C63 62, 74 68, 74 84" fill="#94a3b8"/>
</svg>
`)}`;
