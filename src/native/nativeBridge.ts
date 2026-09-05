/**
 * Canonical Android native plugin contract (NyvessaNative).
 *
 * JS method name           Android @PluginMethod        Registered by
 * ------------------------ ---------------------------- --------------------------
 * secureSet/Get/Delete     secureSet/Get/Delete         NyvessaNativePlugin.java
 * isKeystoreAvailable      isKeystoreAvailable
 * isBiometricAvailable     isBiometricAvailable
 * authenticateBiometrics   authenticateBiometrics
 * setSecureWindow          setSecureWindow
 * ocrReceipt               ocrReceipt  (single canonical receipt OCR API — no ocrText alias)
 * ocrDocument              ocrDocument (universal document OCR with line boxes)
 * shareFile                shareFile
 *
 * MainActivity must call registerPlugin(NyvessaNativePlugin.class) and the
 * plugin must be annotated @CapacitorPlugin(name = "NyvessaNative") so that
 * window.Capacitor.Plugins.NyvessaNative resolves inside the APK.
 */
type NyvessaNativePlugin = {
  secureSet(opts: { key: string; value: string }): Promise<{ ok?: boolean }>;
  secureGet(opts: { key: string }): Promise<{ value?: string | null }>;
  secureDelete(opts: { key: string }): Promise<{ ok?: boolean }>;
  isKeystoreAvailable(): Promise<{ available?: boolean }>;
  isBiometricAvailable(): Promise<{ status?: string }>;
  authenticateBiometrics(opts: { reason?: string }): Promise<{ success?: boolean; canceled?: boolean; error?: string }>;
  setSecureWindow(opts: { enable?: boolean }): Promise<{ ok?: boolean }>;
  haptic?(opts: { type: 'selection' | 'light' | 'medium' | 'success' | 'warning' | 'error' }): Promise<{ ok?: boolean; reason?: string }>;
  analyzeImageQuality?(opts: { uri?: string; base64?: string; maxDim?: number }): Promise<{
    blur?: number;
    brightness?: number;
    glarePct?: number;
    edgeDensity?: number;
    skewDeg?: number;
    minDim?: number;
    tooBlurry?: boolean;
    tooDark?: boolean;
    tooBright?: boolean;
    highGlare?: boolean;
    lowRes?: boolean;
    skewed?: boolean;
  }>;
  ocrReceipt(opts: { uri?: string; base64?: string; maxDim?: number; mode?: 'receipt' | 'screenshot' }): Promise<{
    text?: string;
    lines?: string[];
    confidence?: number;
    usedDevanagari?: boolean;
    processingMs?: number;
  }>;
  ocrDocument?(opts: { uri?: string; base64?: string; maxDim?: number; mode?: 'receipt' | 'screenshot' }): Promise<{
    text?: string;
    lines?: string[];
    boxes?: Array<{ text: string; x0: number; x1: number; y0: number; y1: number }>;
    confidence?: number;
    usedDevanagari?: boolean;
    processingMs?: number;
  }>;
  /**
   * Hybrid router: ML Kit fast path + screenshot-safe enhanced candidates +
   * optional PaddleOCR fallback. Returns the common schema (winner text +
   * per-engine texts + boxes + escalation metadata). Absent on older APKs —
   * JS must fall back to ocrReceipt/ocrDocument.
   */
  hybridOcr?(opts: {
    uri?: string;
    base64?: string;
    maxDim?: number;
    sourceHint?: 'auto' | 'receipt' | 'screenshot' | 'document';
    budgetMs?: number;
  }): Promise<{
    engine?: string;
    text?: string;
    lines?: string[];
    boxes?: Array<{ text: string; x0: number; x1: number; y0: number; y1: number }>;
    engineTexts?: Array<{ engine?: string; text?: string; confidence?: number }>;
    confidence?: number;
    escalationScore?: number;
    candidatesTried?: number;
    processingMs?: number;
    fallbackAttempted?: boolean;
    fallbackStatus?: string;
    darkScreenshot?: boolean;
    sourceType?: string;
    usedDevanagari?: boolean;
  }>;
  /**
   * OPTIONAL escalation path: PaddleOCR-mobile ONNX (fully on-device).
   * Absent until the PP-OCR mobile models + ONNX Runtime are packaged.
   * JS must treat absence as "fallback unavailable", never as an error.
   */
  ocrOnnxFallback?(opts: { uri?: string; base64?: string; maxDim?: number }): Promise<{
    text?: string;
    lines?: string[];
    confidence?: number;
    model?: string;
  }>;
  shareFile(opts: { path: string; mime?: string; title?: string }): Promise<{ ok?: boolean }>;
  getDiagnostics(): Promise<{
    androidSdk?: number;
    androidVersion?: string;
    deviceModel?: string;
    packageName?: string;
    appVersionName?: string;
    webViewVersion?: string;
    biometricStatus?: string;
    keystoreAvailable?: boolean;
    mlKitLatin?: boolean;
    mlKitDevanagari?: boolean;
    hybridRouter?: boolean;
    onnxAvailable?: boolean;
    paddleReason?: string;
    paddleDetModel?: string;
    paddleRecModel?: string;
  }>;
  consumePendingShare(): Promise<{ text?: string; imageUri?: string; pdfUri?: string; fileUri?: string; empty?: boolean }>;
  consumePendingShares?(): Promise<{
    shares?: Array<{ kind?: 'text' | 'image' | 'pdf' | 'file' | 'empty'; text?: string; uri?: string; mime?: string }>;
    dropped?: number;
  }>;
  consumePendingOAuthRedirect(): Promise<{ uri?: string }>;
  inspectUri?(opts: { uri: string }): Promise<{ mime?: string; name?: string; size?: number }>;
  renderHtmlToPdf(opts: { html: string; fileName?: string }): Promise<{ path?: string; pages?: number }>;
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

export interface NyvessaPluginDiagnostics {
  platform: string;
  isNativePlatform: boolean;
  capacitorVersion?: string;
  pluginPresent: boolean;
  methods: Record<string, boolean>;
  missingReason?: string;
}

const REQUIRED_METHODS = [
  'secureSet',
  'secureGet',
  'secureDelete',
  'isKeystoreAvailable',
  'isBiometricAvailable',
  'authenticateBiometrics',
  'setSecureWindow',
  'haptic',
  'analyzeImageQuality',
  'ocrReceipt',
  'ocrDocument',
  'shareFile',
  'getDiagnostics',
  'consumePendingShare',
  'consumePendingShares',
  'consumePendingOAuthRedirect',
  'inspectUri',
  'renderHtmlToPdf',
] as const;

/**
 * Structured diagnostics for the NyvessaNative plugin inside the running
 * APK. Used by development diagnostics and by user-facing error messages so
 * a broken registration is never reported as a vague "unavailable".
 */
export function getPluginDiagnostics(): NyvessaPluginDiagnostics {
  const cap = (typeof window !== 'undefined'
    ? (window as unknown as {
        Capacitor?: {
          isNativePlatform?: () => boolean;
          getPlatform?: () => string;
          VERSION?: string;
          Plugins?: Record<string, unknown>;
        };
      }).Capacitor
    : undefined);
  const platform = cap?.getPlatform?.() || 'web';
  const isNativePlatform = Boolean(cap?.isNativePlatform?.());
  const plugin = cap?.Plugins?.NyvessaNative as Record<string, unknown> | undefined;

  const methods: Record<string, boolean> = {};
  for (const m of REQUIRED_METHODS) {
    methods[m] = typeof plugin?.[m] === 'function';
  }

  let missingReason: string | undefined;
  if (!isNativePlatform) {
    missingReason = 'not running inside the native app container';
  } else if (!plugin) {
    missingReason =
      'NyvessaNative plugin is NOT registered in this APK (MainActivity must call registerPlugin(NyvessaNativePlugin.class) BEFORE super.onCreate)';
  } else {
    const missing = REQUIRED_METHODS.filter((m) => !methods[m]);
    if (missing.length > 0) {
      missingReason = `plugin present but methods missing: ${missing.join(', ')}`;
    }
  }

  return {
    platform,
    isNativePlatform,
    capacitorVersion: cap?.VERSION,
    pluginPresent: Boolean(plugin),
    methods,
    missingReason,
  };
}

/**
 * Human-readable reason the native plugin is unavailable. Empty string when
 * the plugin is fully ready. Surfaced verbatim in user-facing errors so a
 * broken build is never silently reported as "feature unavailable".
 */
export function describePluginMissingReason(): string {
  const diag = getPluginDiagnostics();
  if (diag.pluginPresent && Object.values(diag.methods).every(Boolean)) {
    return '';
  }
  if (diag.platform === 'web') {
    return 'running in a browser — use the Android app for on-device scanning.';
  }
  return diag.missingReason || 'native plugin unavailable.';
}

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
      `[Nyvessa] Android detected but NyvessaNative plugin unresolved. Reason: ${describePluginMissingReason()}`
    );
  }
  return false;
}
