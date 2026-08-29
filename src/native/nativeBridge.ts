type NyvessaNativePlugin = {
  secureSet(opts: { key: string; value: string }): Promise<{ ok?: boolean }>;
  secureGet(opts: { key: string }): Promise<{ value?: string | null }>;
  secureDelete(opts: { key: string }): Promise<{ ok?: boolean }>;
  isKeystoreAvailable(): Promise<{ available?: boolean }>;
  isBiometricAvailable(): Promise<{ status?: string }>;
  authenticateBiometrics(opts: { reason?: string }): Promise<{ success?: boolean; canceled?: boolean; error?: string }>;
  setSecureWindow(opts: { enable?: boolean }): Promise<{ ok?: boolean }>;
  ocrText(opts: { base64: string }): Promise<{ text?: string }>;
};

function resolvePlugin(): NyvessaNativePlugin | null {
  if (typeof window === 'undefined') return null;
  const cap = (window as unknown as {
    Capacitor?: {
      Plugins?: Record<string, unknown>;
      isNativePlatform?: () => boolean;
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
