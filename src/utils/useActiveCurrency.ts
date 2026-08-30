import { useAppStore } from '../store/useAppStore';

/**
 * Subscribes the calling component to the active display currency so that a
 * Settings > Currency change re-renders (and therefore re-formats) all
 * amounts rendered through formatINR/formatCompactINR.
 */
export function useActiveCurrency(): string {
  return useAppStore((s) => s.settings.currency || 'INR');
}
