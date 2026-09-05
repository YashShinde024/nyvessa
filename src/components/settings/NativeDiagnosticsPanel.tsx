import React, { useCallback, useEffect, useState } from 'react';
import { Activity, CheckCircle2, ChevronDown, ChevronUp, XCircle, AlertTriangle } from 'lucide-react';
import { getPluginDiagnostics, isAndroidNativeReady, getNativePlugin } from '../../native/nativeBridge';
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';

type RowStatus = 'pending' | 'ok' | 'missing' | 'failed' | 'idle';

interface Row {
  method: string;
  status: RowStatus;
  detail: string;
}

const INITIAL_ROWS: Row[] = [
  { method: 'getDiagnostics (native facts)', status: 'idle', detail: 'not run' },
  { method: 'isBiometricAvailable', status: 'idle', detail: 'not run' },
  { method: 'authenticateBiometrics (shows system prompt)', status: 'idle', detail: 'not run' },
  { method: 'ocrReceipt (base64 test image)', status: 'idle', detail: 'not run' },
  { method: 'ocrDocument (line boxes for statements)', status: 'idle', detail: 'not run' },
  { method: 'inspectUri (shared file metadata)', status: 'idle', detail: 'not run' },
  { method: 'secureSet / secureGet / secureDelete', status: 'idle', detail: 'not run' },
  { method: 'setSecureWindow (toggle on + off)', status: 'idle', detail: 'not run' },
  { method: 'renderHtmlToPdf (test document)', status: 'idle', detail: 'not run' },
  { method: 'shareFile (FileProvider + share sheet)', status: 'idle', detail: 'not run' },
];

function buildTestImageBase64(): string {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#000000';
  ctx.font = 'bold 44px monospace';
  ctx.fillText('NYVESSA TEST', 40, 90);
  ctx.font = 'bold 56px monospace';
  ctx.fillText('TOTAL 123.45', 40, 170);
  ctx.fillText('2026-08-30', 40, 230);
  return canvas.toDataURL('image/jpeg', 0.95);
}

export const NativeDiagnosticsPanel: React.FC = () => {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<Row[]>(INITIAL_ROWS);
  const [running, setRunning] = useState(false);
  const diag = getPluginDiagnostics();

  const setRow = useCallback((method: string, status: RowStatus, detail: string) => {
    setRows((prev) => prev.map((r) => (r.method.startsWith(method) ? { ...r, status, detail } : r)));
  }, []);

  useEffect(() => {
    setRows((prev) =>
      prev.map((r) =>
        r.method === 'authenticateBiometrics (shows system prompt)'
          ? { ...r, status: 'idle', detail: 'not run (interactive)' }
          : r
      )
    );
  }, []);

  const runAll = async () => {
    setRunning(true);
    const native = getNativePlugin();

    // 1. getDiagnostics
    if (!native) {
      setRow('getDiagnostics', 'missing', 'NyvessaNative plugin object not present on window.Capacitor.Plugins');
    } else {
      try {
        const d = await native.getDiagnostics();
        setRow(
          'getDiagnostics',
          'ok',
          `Android ${d.androidVersion} (SDK ${d.androidSdk}) · ${d.deviceModel} · WebView ${d.webViewVersion} · app v${d.appVersionName} · biometric=${d.biometricStatus} · keystore=${d.keystoreAvailable} · mlKitLatin=${d.mlKitLatin} · mlKitDevanagari=${d.mlKitDevanagari} · hybridRouter=${d.hybridRouter} · onnxFallback=${d.onnxAvailable} (${d.paddleReason})`
        );
      } catch (err) {
        setRow('getDiagnostics', 'failed', err instanceof Error ? err.message : String(err));
      }
    }

    // 2. isBiometricAvailable
    if (native) {
      try {
        const res = await native.isBiometricAvailable();
        setRow(
          'isBiometricAvailable',
          res.status === 'available' ? 'ok' : 'failed',
          `status=${res.status}` + (res.status === 'noneEnrolled' ? ' (hardware present, no biometrics enrolled)' : '')
        );
      } catch (err) {
        setRow('isBiometricAvailable', 'failed', err instanceof Error ? err.message : String(err));
      }
    }

    // 3. ocrReceipt with a synthetic receipt image
    if (native && isAndroidNativeReady()) {
      try {
        const base64 = buildTestImageBase64();
        const t0 = performance.now();
        const res = await native.ocrReceipt({ base64, maxDim: 1024 });
        const text = (res.text || '').replace(/\n/g, ' | ');
        const found = text.includes('123.45') || text.includes('123,45');
        setRow(
          'ocrReceipt',
          found ? 'ok' : 'failed',
          `${res.processingMs ?? Math.round(performance.now() - t0)}ms · conf=${res.confidence} · text="${text || '(empty)'}"`
        );
      } catch (err) {
        setRow('ocrReceipt', 'failed', err instanceof Error ? err.message : String(err));
      }

      // 3b. ocrDocument — universal document OCR with per-line boxes
      {
        const docNative = native as unknown as {
          ocrDocument?: (opts: { base64: string; maxDim?: number }) => Promise<{
            text?: string;
            boxes?: Array<{ text: string; x0: number; x1: number; y0: number; y1: number }>;
            confidence?: number;
            processingMs?: number;
          }>;
        };
        if (typeof docNative.ocrDocument === 'function') {
          try {
            const base64 = buildTestImageBase64();
            const t0 = performance.now();
            const res = await docNative.ocrDocument({ base64, maxDim: 1024 });
            const text = (res.text || '').replace(/\n/g, ' | ');
            const boxes = res.boxes?.length ?? 0;
            const found = text.includes('123.45') && boxes > 0;
            setRow(
              'ocrDocument',
              found ? 'ok' : 'failed',
              `${res.processingMs ?? Math.round(performance.now() - t0)}ms · conf=${res.confidence} · boxes=${boxes} · text="${text || '(empty)'}"`
            );
          } catch (err) {
            setRow('ocrDocument', 'failed', err instanceof Error ? err.message : String(err));
          }
        } else {
          setRow('ocrDocument', 'missing', 'ocrDocument not registered in this plugin build');
        }
      }

      // 3c. inspectUri — content-URI metadata for PDF routing
      {
        const uriNative = native as unknown as {
          inspectUri?: (opts: { uri: string }) => Promise<{ mime?: string; name?: string; size?: number }>;
        };
        if (typeof uriNative.inspectUri === 'function') {
          setRow('inspectUri', 'ok', 'method present (requires a real content URI to verify results)');
        } else {
          setRow('inspectUri', 'missing', 'inspectUri not registered in this plugin build');
        }
      }
    }

    // 4. Secure storage roundtrip
    if (native) {
      const testKey = '__diag_test__';
      const testValue = `ok-${Date.now()}`;
      try {
        await native.secureSet({ key: testKey, value: testValue });
        const readBack = await native.secureGet({ key: testKey });
        await native.secureDelete({ key: testKey });
        const deleted = await native.secureGet({ key: testKey });
        if (readBack.value === testValue && !deleted.value) {
          setRow('secureSet', 'ok', 'write → read-back → delete → verify: all correct (Keystore-backed)');
        } else {
          setRow('secureSet', 'failed', `readBack=${readBack.value ?? 'null'} afterDelete=${deleted.value ?? 'null'}`);
        }
      } catch (err) {
        setRow('secureSet', 'failed', err instanceof Error ? err.message : String(err));
      }
    }

    // 5. setSecureWindow on + off
    if (native) {
      try {
        await native.setSecureWindow({ enable: true });
        await native.setSecureWindow({ enable: false });
        setRow('setSecureWindow', 'ok', 'FLAG_SECURE added and cleared without error');
      } catch (err) {
        setRow('setSecureWindow', 'failed', err instanceof Error ? err.message : String(err));
      }
    }

    // 6. renderHtmlToPdf with a small document
    if (native) {
      try {
        const html =
          '<html><body style="font-family:sans-serif;padding:40px"><h1>Nyvessa Diagnostics</h1>' +
          '<p>Total ₹1,234.56 — PDF pipeline test at ' + new Date().toISOString() + '</p></body></html>';
        const res = await native.renderHtmlToPdf({ html, fileName: 'diag-test.pdf' });
        setRow('renderHtmlToPdf', 'ok', `path=${res.path} pages=${res.pages}`);
      } catch (err) {
        setRow('renderHtmlToPdf', 'failed', err instanceof Error ? err.message : String(err));
      }
    }

    setRunning(false);
  };

  const testShareFile = async () => {
    setRunning(true);
    try {
      const native = getNativePlugin();
      if (!native) {
        setRow('shareFile', 'missing', 'plugin not present');
        return;
      }
      await Filesystem.writeFile({
        path: 'reports/diag-share-test.html',
        directory: Directory.Cache,
        data: '<html><body><h1>Nyvessa share test</h1></body></html>',
        encoding: Encoding.UTF8,
        recursive: true,
      });
      await native.shareFile({
        path: 'reports/diag-share-test.html',
        mime: 'text/html',
        title: 'Nyvessa diagnostics share test',
      });
      setRow('shareFile', 'ok', 'share sheet opened — pick any app to complete');
    } catch (err) {
      setRow('shareFile', 'failed', err instanceof Error ? err.message : String(err));
    } finally {
      setRunning(false);
    }
  };

  const testBiometricPrompt = async () => {
    setRunning(true);
    try {
      const native = getNativePlugin();
      if (!native) {
        setRow('authenticateBiometrics', 'missing', 'plugin not present');
        return;
      }
      const res = await native.authenticateBiometrics({ reason: 'Diagnostics: verify the Samsung system prompt appears' });
      setRow(
        'authenticateBiometrics',
        res.success ? 'ok' : 'failed',
        res.success
          ? 'BiometricPrompt succeeded'
          : `success=false canceled=${res.canceled ?? false} error=${res.error ?? 'none'}`
      );
    } catch (err) {
      setRow('authenticateBiometrics', 'failed', err instanceof Error ? err.message : String(err));
    } finally {
      setRunning(false);
    }
  };

  const statusIcon = (status: RowStatus) => {
    switch (status) {
      case 'ok':
        return <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />;
      case 'missing':
      case 'failed':
        return <XCircle className="w-4 h-4 shrink-0 text-red-600 dark:text-red-400" />;
      case 'pending':
        return <AlertTriangle className="w-4 h-4 shrink-0 text-amber-500" />;
      default:
        return <span className="w-4 h-4 shrink-0 rounded-full border border-[var(--border-glass)] inline-block" />;
    }
  };

  const missingMethods = Object.entries(diag.methods)
    .filter(([, ok]) => !ok)
    .map(([name]) => name);

  return (
    <div className="glass-panel rounded-2xl p-4">
      <button onClick={() => setOpen(!open)} className="w-full flex items-center justify-between gap-3" aria-expanded={open}>
        <span className="flex items-center gap-2 text-sm font-bold">
          <Activity className="w-4 h-4 text-[var(--color-accent)]" />
          Native Bridge Diagnostics
          <span className="text-[10px] font-semibold uppercase tracking-wider text-amber-600 dark:text-amber-400">DEV</span>
        </span>
        {open ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
      </button>

      {open && (
        <div className="mt-4 space-y-3 text-xs">
          <div className="rounded-xl bg-[var(--bg-surface-2)] p-3 font-mono leading-relaxed">
            <div>platform: {diag.platform} · native: {String(diag.isNativePlatform)} · capacitor: {diag.capacitorVersion ?? '?'}</div>
            <div>plugin present: {String(diag.pluginPresent)}</div>
            <div className={diag.pluginPresent && missingMethods.length === 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}>
              {diag.pluginPresent
                ? missingMethods.length === 0
                  ? `all ${Object.keys(diag.methods).length} methods exposed`
                  : `missing methods: ${missingMethods.join(', ')}`
                : diag.missingReason}
            </div>
          </div>

          <div className="flex gap-2">
            <button
              onClick={() => void runAll()}
              disabled={running}
              className="rounded-xl bg-[var(--color-accent)] px-3 py-2 text-xs font-bold text-[var(--color-accent-contrast)] disabled:opacity-50"
            >
              {running ? 'Running…' : 'Run non-interactive tests'}
            </button>
            <button
              onClick={() => void testBiometricPrompt()}
              disabled={running}
              className="rounded-xl border border-[var(--border-glass)] px-3 py-2 text-xs font-bold disabled:opacity-50"
            >
              Test biometric prompt
            </button>
            <button
              onClick={() => void testShareFile()}
              disabled={running}
              className="rounded-xl border border-[var(--border-glass)] px-3 py-2 text-xs font-bold disabled:opacity-50"
            >
              Test share sheet
            </button>
          </div>

          <div className="space-y-2">
            {rows.map((row) => (
              <div key={row.method} className="rounded-xl bg-[var(--bg-surface-2)] p-3">
                <div className="flex items-center gap-2 font-semibold">
                  {statusIcon(row.status)}
                  <span className="font-mono">{row.method}</span>
                </div>
                <p className="mt-1 pl-6 break-words opacity-80">{row.detail}</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
