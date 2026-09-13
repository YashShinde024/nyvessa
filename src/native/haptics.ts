import { Capacitor } from '@capacitor/core';

/**
 * Haptics — selection / success / destructive / scanner capture.
 * Graceful no-op when unsupported (web preview, no native bridge).
 */
async function vibrate(pattern: number | number[]): Promise<void> {
  try {
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      (navigator as Navigator & { vibrate: (p: number | number[]) => boolean }).vibrate(pattern);
    }
  } catch {
    /* no-op */
  }
}

export const haptics = {
  selection: () => vibrate(8),
  success: () => vibrate([0, 12, 40, 18]),
  destructive: () => vibrate([0, 25, 40, 25]),
  capture: () => vibrate(15),
  confirm: () => vibrate([0, 10, 30, 10, 30, 14]),
};

export function isNative(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}
