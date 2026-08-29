/**
 * Subtle tactile haptics helper for mobile interactions
 */
export function triggerHaptic(type: 'selection' | 'light' | 'medium' | 'success' | 'error' = 'selection') {
  if (typeof window === 'undefined' || !navigator.vibrate) return;

  try {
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
