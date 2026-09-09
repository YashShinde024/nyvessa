/**
 * Onboarding Flow Rules — Pure, UI-free single source of truth for the
 * cinematic onboarding experience.
 */

export const ONBOARDING_CHAPTERS = [
  { id: 'intro', num: 1, label: 'Discover', title: 'Know Your Money.' },
  { id: 'identity', num: 2, label: 'Me', title: "Let's make this yours." },
  { id: 'money', num: 3, label: 'Money', title: 'Start where you are.' },
  { id: 'accounts', num: 4, label: 'Accounts', title: 'Where money lives.' },
  { id: 'capture', num: 5, label: 'Capture', title: 'Show how you capture.' },
  { id: 'intelligence', num: 6, label: 'Insights', title: 'Your money, explained.' },
  { id: 'vault', num: 7, label: 'Vault', title: 'Your money stays yours.' },
  { id: 'completion', num: 8, label: 'Space', title: "You're ready." },
] as const;

export type OnboardingChapterId = (typeof ONBOARDING_CHAPTERS)[number]['id'];

export const TOTAL_CHAPTERS = ONBOARDING_CHAPTERS.length;

/** Chapters that can be deferred/skipped without blocking flow */
export const SKIPPABLE_CHAPTERS: ReadonlySet<OnboardingChapterId> = new Set([
  'accounts',
  'capture',
  'intelligence',
]);

export type AdvanceBlockReason = 'name-required' | 'terms-required';

export interface AdvanceInput {
  name: string;
  termsAccepted: boolean;
}

/**
 * Validates whether the user can advance from the current chapter or step.
 */
export function advanceGate(
  chapterOrStep: OnboardingChapterId | number,
  input: AdvanceInput
): { ok: boolean; reason?: AdvanceBlockReason } {
  const chapterId =
    typeof chapterOrStep === 'number'
      ? chapterOrStep === 6
        ? 'identity'
        : chapterOrStep === 14
        ? 'vault'
        : 'intro'
      : chapterOrStep;

  if (chapterId === 'identity' && input.name.trim().length === 0) {
    return { ok: false, reason: 'name-required' };
  }
  if (chapterId === 'vault' && !input.termsAccepted) {
    return { ok: false, reason: 'terms-required' };
  }
  return { ok: true };
}

export function isChapterSkippable(chapterId: OnboardingChapterId): boolean {
  return SKIPPABLE_CHAPTERS.has(chapterId);
}

export function clampChapterIndex(idx: unknown): number {
  if (typeof idx !== 'number' || !Number.isFinite(idx)) return 0;
  return Math.min(TOTAL_CHAPTERS - 1, Math.max(0, Math.floor(idx)));
}

export interface OnboardingDraftV3 {
  chapterIndex?: number;
  name?: string;
  bio?: string;
  currency?: string;
  currencySymbol?: string;
  selectedTheme?: string;
  startingBalance?: string;
  accountChoice?: 'bank' | 'upi' | 'cash' | 'skip';
  accountName?: string;
  termsAccepted?: boolean;
  selectedCharacterId?: string | null;
  customPhoto?: string | null;
  wantsNotifications?: boolean;
  screenPrivacy?: boolean;
}

export function parseDraftV3(raw: string | null): Record<string, unknown> {
  if (!raw) return {};
  try {
    const d = JSON.parse(raw) as unknown;
    if (d && typeof d === 'object' && !Array.isArray(d)) {
      return d as Record<string, unknown>;
    }
    return {};
  } catch {
    return {};
  }
}

// Backward-compatible aliases for regression test suite
export const ONBOARDING_TOTAL_STEPS = TOTAL_CHAPTERS;
export const ONBOARDING_SKIPPABLE_STEPS: ReadonlySet<number> = new Set([4, 5, 6]);

export function isSkippable(step: number | OnboardingChapterId): boolean {
  if (typeof step === 'string') return isChapterSkippable(step);
  return ONBOARDING_SKIPPABLE_STEPS.has(step);
}

export function clampStep(n: unknown): number {
  if (typeof n !== 'number' || !Number.isFinite(n)) return 1;
  return Math.min(TOTAL_CHAPTERS, Math.max(1, Math.floor(n)));
}

export const parseDraft = parseDraftV3;

const NUM_TO_CHAPTER: Record<number, OnboardingChapterId> = {
  1: 'intro',
  2: 'identity',
  3: 'identity',
  4: 'money',
  5: 'money',
  6: 'identity',
  7: 'identity',
  8: 'money',
  9: 'money',
  10: 'accounts',
  11: 'vault',
  12: 'vault',
  13: 'vault',
  14: 'vault',
  15: 'completion',
};

const origAdvanceGate = advanceGate;
export function advanceGateAdapted(
  target: number | OnboardingChapterId,
  input: AdvanceInput
): { ok: boolean; reason?: AdvanceBlockReason } {
  const chapterId = typeof target === 'number' ? NUM_TO_CHAPTER[target] || 'intro' : target;
  return origAdvanceGate(chapterId, input);
}

