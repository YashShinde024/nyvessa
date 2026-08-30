type NyvessaNativePlugin = {
  secureSet(opts: { key: string; value: string }): Promise<{ ok?: boolean }>;
  secureGet(opts: { key: string }): Promise<{ value?: string | null }>;
  secureDelete(opts: { key: string }): Promise<{ ok?: boolean }>;
  isKeystoreAvailable(): Promise<{ available?: boolean }>;
  isBiometricAvailable(): Promise<{ status?: string }>;
  authenticateBiometrics(opts: { reason?: string }): Promise<{ success?: boolean; canceled?: boolean; error?: string }>;
  setSecureWindow(opts: { enable?: boolean }): Promise<{ ok?: boolean }>;
  ocrReceipt(opts: { uri?: string; base64?: string; maxDim?: number }): Promise<{
    text?: string;
    lines?: string[];
    confidence?: number;
    usedDevanagari?: boolean;
    processingMs?: number;
  }>;
  shareFile(opts: { path: string; mime?: string; title?: string }): Promise<{ ok?: boolean }>;
};

function resolvePlugin(): NyvessaNativePlugin | null {
  if (typeof window === 'undefined') return null;
  const cap = (window as unknown as {
    Capacitor?: {
      Plugins?: Record<string, unknown>;
      isNativePlatform?: () => boolean;
      getPlatform?: () => string;
    };
  }).Capacitor;
  const plugin = cap?.Plugins?.NyvessaNative;
  return typeof plugin === 'object' && plugin !== null ? (plugin as NyvessaNativePlugin) : null;
}

export function getNativePlugin(): NyvessaNativePlugin | null {
  try {
    return resolvePlugin();
  } catch {
    return null;
  }
}

export function isNativeAndroid(): boolean {
  try {
    const cap = (window as unknown as {
      Capacitor?: { isNativePlatform?: () => boolean; getPlatform?: () => string };
    }).Capacitor;
    return Boolean(cap?.isNativePlatform?.()) && cap?.getPlatform?.() === 'android';
  } catch {
    return false;
  }
}

let warnedAboutMissingPlugin = false;

/**
 * Authoritative Android capability check.
 *
 * True only when the app runs inside the Android Capacitor container AND the
 * NyvessaNative plugin is actually registered. Android-critical features
 * (OCR, biometrics, secure storage, secure window) must gate on this instead
 * of silently degrading to browser behaviour.
 */
export function isAndroidNativeReady(): boolean {
  if (!isNativeAndroid()) return false;
  const plugin = resolvePlugin();
  if (plugin) return true;

  if (import.meta.env.DEV && !warnedAboutMissingPlugin) {
    warnedAboutMissingPlugin = true;
    // eslint-disable-next-line no-console
    console.error(
      '[Nyvessa] Running on Android but NyvessaNative plugin is not registered. ' +
      'Native features (OCR, biometrics, Keystore) are unavailable. ' +
      'Check MainActivity registerPlugin() and the installed APK build.'
    );
  }
  return false;
}
