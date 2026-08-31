import { AutoLockInterval } from './types';

const LAST_ACTIVE_KEY = 'nyvessa_security_last_active_ts';

export class AutoLockManager {
  private static onLockCallback: (() => void) | null = null;
  private static autoLockMinutes: AutoLockInterval = 5;
  private static isInitialized = false;

  /**
   * Initializes lifecycle listeners for Auto-Lock.
   */
  public static init(params: {
    getAutoLockInterval: () => AutoLockInterval;
    isLocked: () => boolean;
    isAppLockEnabled: () => boolean;
    lockApp: () => void;
  }): void {
    if (this.isInitialized) return;
    this.isInitialized = true;

    this.onLockCallback = params.lockApp;

    // Track active timestamp on user interaction
    const updateActivity = () => {
      if (!params.isLocked()) {
        const now = Date.now();
        sessionStorage.setItem(LAST_ACTIVE_KEY, now.toString());
      }
    };

    ['pointerdown', 'keydown', 'touchstart'].forEach((event) => {
      window.addEventListener(event, updateActivity, { passive: true });
    });

    // Check when returning to foreground
    const handleVisibilityChange = () => {
      const isEnabled = params.isAppLockEnabled();
      if (!isEnabled) return;

      if (document.visibilityState === 'hidden') {
        // App went to background
        const now = Date.now();
        sessionStorage.setItem(LAST_ACTIVE_KEY, now.toString());
      } else if (document.visibilityState === 'visible') {
        // App returned to foreground
        this.evaluateBackgroundLock(params);
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('focus', () => this.evaluateBackgroundLock(params));
    window.addEventListener('blur', updateActivity);

    // Initial check
    updateActivity();
  }

  /**
   * Evaluates elapsed background time vs configured autoLockMinutes.
   */
  private static evaluateBackgroundLock(params: {
    getAutoLockInterval: () => AutoLockInterval;
    isLocked: () => boolean;
    isAppLockEnabled: () => boolean;
    lockApp: () => void;
  }): void {
    if (!params.isAppLockEnabled() || params.isLocked()) return;

    const interval = params.getAutoLockInterval();
    if (interval === -1) {
      // Never auto-lock
      return;
    }

    if (interval === 0) {
      // Immediate lock on background
      params.lockApp();
      return;
    }

    const lastActiveStr = sessionStorage.getItem(LAST_ACTIVE_KEY);
    if (!lastActiveStr) {
      params.lockApp();
      return;
    }

    const lastActive = parseInt(lastActiveStr, 10);
    const now = Date.now();
    const elapsedMs = now - lastActive;
    const thresholdMs = interval * 60 * 1000;

    if (elapsedMs >= thresholdMs) {
      params.lockApp();
    }
  }

  /**
   * Manually record user activity.
   */
  public static recordActivity(): void {
    sessionStorage.setItem(LAST_ACTIVE_KEY, Date.now().toString());
  }
}
