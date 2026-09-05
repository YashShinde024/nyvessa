/**
 * Onboarding 2.0 flow rules — pure, UI-free single source of truth.
 * The modal renders; this module decides. Unit-tested headlessly.
 */

export const ONBOARDING_TOTAL_STEPS = 15;

/** Steps the user may skip (all others require Continue). */
export const ONBOARDING_SKIPPABLE_STEPS: ReadonlySet<number> = new Set([7, 9, 10, 11, 12, 13]);

export type AdvanceBlockReason = 'name-required' | 'terms-required';

export interface AdvanceInput {
  name: string;
  termsAccepted: boolean;
}

/**
 * Whether Continue may advance from `step`. Step 6 (profile) requires a
 * name; step 14 (terms) requires explicit acceptance. Everything else passes.
 */
export function advanceGate(
  step: number,
  input: AdvanceInput
): { ok: boolean; reason?: AdvanceBlockReason } {
  if (step === 6 && input.name.trim().length === 0) {
    return { ok: false, reason: 'name-required' };
  }
  if (step === 14 && !input.termsAccepted) {
    return { ok: false, reason: 'terms-required' };
  }
  return { ok: true };
}

export function isSkippable(step: number): boolean {
  return ONBOARDING_SKIPPABLE_STEPS.has(step);
}

/** Clamp any persisted step into the valid story range. */
export function clampStep(n: unknown): number {
  if (typeof n !== 'number' || !Number.isFinite(n)) return 1;
  return Math.min(ONBOARDING_TOTAL_STEPS, Math.max(1, Math.floor(n)));
}

export interface OnboardingDraft {
  step?: unknown;
  name?: unknown;
  bio?: unknown;
  currency?: unknown;
  currencySymbol?: unknown;
  selectedTheme?: unknown;
  startingBalance?: unknown;
  accountChoice?: unknown;
  accountName?: unknown;
  termsAccepted?: unknown;
  selectedCharacterId?: unknown;
  wantsNotifications?: unknown;
}

/** Parse a stored draft defensively — corrupt JSON never crashes onboarding. */
export function parseDraft(raw: string | null): Record<string, unknown> {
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
