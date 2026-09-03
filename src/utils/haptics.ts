/**
 * Real Android haptics with a safe universal fallback.
 *
 * On Android the NyvessaNative.haptic plugin method drives the device
 * Vibrator directly (VibrationEffect predefined effects / waveforms), giving
 * genuine per-intensity haptic feedback. The call is fire-and-forget: it is
 * never awaited and can never reject, so a missing/broken vibrator can never
 * block or fail the calling UI action. On web the navigator.vibrate fallback
 * applies; on iOS it is a silent no-op.
 */

import { useAppStore } from '../store/useAppStore';

export type HapticType =
  | 'selection' // tab/filter/segment selection
  | 'light'     // toggle, checkbox, close, drag
  | 'medium'    // capture, save, confirm
  | 'success'   // transaction saved, OCR complete
  | 'warning'   // destructive/invalid action acknowledged
  | 'error';    // failed operation

/**
 * Minimum gap between two haptics of the same type. Rapid repeated touches
 * (e.g. holding a +/- stepper, fast scrolling taps) would otherwise fire one
 * native bridge call per event; short same-type gaps collapse them into the
 * first pulse without ever dropping a distinct intentional tap.
 */
const MIN_INTERVAL_MS: Record<HapticType, number> = {
  selection: 35,
  light: 40,
  medium: 60,
  success: 200,
  warning: 200,
  error: 200,
};

const lastFiredAt: Partial<Record<HapticType, number>> = {};

function shouldFire(type: HapticType): boolean {
  const now = Date.now();
  const last = lastFiredAt[type];
  if (last !== undefined && now - last < MIN_INTERVAL_MS[type]) {
    return false;
  }
  lastFiredAt[type] = now;
  return true;
}

function triggerNativeHaptic(type: HapticType): boolean {
  try {
    const native = (
      window as unknown as {
        Capacitor?: { Plugins?: Record<string, { haptic?: (o: { type: HapticType }) => Promise<unknown> }> };
      }
    ).Capacitor?.Plugins?.NyvessaNative;
    if (typeof native?.haptic === 'function') {
      // Fire-and-forget: swallow any rejection silently.
      void Promise.resolve(native.haptic({ type })).catch(() => undefined);
      return true;
    }
  } catch {
    // ignore — fall through to vibrate
  }
  return false;
}

function vibrateFallback(type: HapticType): void {
  try {
    if (typeof navigator === 'undefined' || !navigator.vibrate) return;
    switch (type) {
      case 'selection':
      case 'light':
        navigator.vibrate(8);
        break;
      case 'medium':
        navigator.vibrate(15);
        break;
      case 'success':
        navigator.vibrate([10, 30, 15]);
        break;
      case 'warning':
        navigator.vibrate([12, 40, 12]);
        break;
      case 'error':
        navigator.vibrate([20, 50, 20, 50, 20]);
        break;
      default:
        navigator.vibrate(10);
    }
  } catch {
    // Ignore unsupported environments
  }
}

export function triggerHaptic(type: HapticType = 'selection'): void {
  if (typeof window === 'undefined') return;
  if (!shouldFire(type)) return;
  // Respect the user setting (Settings → Haptics). Read lazily via getState
  // so this util stays importable from stores without a subscription.
  try {
    const enabled = useAppStore.getState().settings.hapticsEnabled;
    if (enabled === false) return;
  } catch {
    // Store unavailable (tests) — fall through and vibrate.
  }
  if (triggerNativeHaptic(type)) return;
  vibrateFallback(type);
}
