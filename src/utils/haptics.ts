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

export type HapticType =
  | 'selection' // tab/filter/segment selection
  | 'light'     // toggle, checkbox, close, drag
  | 'medium'    // capture, save, confirm
  | 'success'   // transaction saved, OCR complete
  | 'warning'   // destructive/invalid action acknowledged
  | 'error';    // failed operation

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
  if (triggerNativeHaptic(type)) return;
  vibrateFallback(type);
}
