/**
 * Screen Privacy Manager.
 * Coordinates Android FLAG_SECURE window flag and background app switcher obfuscation.
 */
import { getNativePlugin } from '../native/nativeBridge';

export class ScreenPrivacyManager {
  private static isScreenPrivacyActive = false;

  /**
   * Enables or disables screen privacy (FLAG_SECURE & screenshot protection).
   */
  public static async setScreenPrivacy(enabled: boolean): Promise<void> {
    this.isScreenPrivacyActive = enabled;

    // Native Android FLAG_SECURE via Capacitor plugin
    const native = getNativePlugin();
    if (native) {
      try {
        await native.setSecureWindow({ enable: enabled });
      } catch {}
    }
  }

  /**
   * Returns current active status.
   */
  public static isEnabled(): boolean {
    return this.isScreenPrivacyActive;
  }
}
