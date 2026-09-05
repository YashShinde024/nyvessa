# PaddleOCR-mobile fallback — model packaging contract

The hybrid router (`HybridOcrEngine` + `PaddleOcrFallback`) is **optional-safe**:
without the files below, the app behaves exactly as before (ML Kit only) and
`hybridOcr.fallbackStatus` / `ocrOnnxFallback.available` explain why.
Nothing here is downloaded at runtime. Default installs work fully offline.

## Files to place in THIS directory (`android/app/src/main/assets/ocr/`)

| File | What | Expected size (measure at packaging, do not trust blindly) |
|---|---|---|
| `ppocr_manifest.json` | Activation manifest (schema below) | < 1 KB |
| `det.onnx` | PP-OCRv4 **mobile** detection, ONNX opset 11+, single prob-map output | ~4–5 MB |
| `rec.onnx` | PP-OCRv4 **mobile** recognition (latin + Devanagari dict), `[1,T,C]` logits | ~10–15 MB |
| `rec_dict.txt` | Recognition charset, one char per line, blank NOT included | < 100 KB |

Use **mobile** (`*_mobile`) exports, never server models. Export with
`paddle2onnx` from the PaddleOCR `ch_PP-OCRv4_mobile_det` /
`{latin,devanagari}_PP-OCRv4_mobile_rec` inference models.

## `ppocr_manifest.json` schema

```json
{
  "det_model": "ocr/det.onnx",
  "rec_model": "ocr/rec.onnx",
  "dict": "ocr/rec_dict.txt",
  "det_input": "x",
  "rec_input": "x"
}
```

Paths are asset-relative. Input names must match the exported graph.

## Gradle enablement

1. In `android/app/build.gradle`, enable the guarded block:
   `-PnyvessaOnnxFallback=true` **and** uncomment the `implementation` line,
   or just uncomment it after measuring.
2. Version: `com.microsoft.onnxruntime:onnxruntime-android:1.20.1`
   (minSdk 21+ — project minSdk is 24, OK; AGP 8.13 OK).
3. Measure: APK delta (`apkanalyzer`), cold-start overhead, per-image
   inference ms on a mid-range arm64 device, peak RSS during fallback.
4. Validate ABIs actually shipped: `arm64-v8a` required, `armeabi-v7a`
   optional; do NOT ship `x86_64` .so files in the Play/AAB upload unless
   ChromeOS support is explicitly wanted (APK splits or
   `abiFilters` — measure first).

## Pre-commit checklist (all required)

- [ ] `hybridOcr` returns `fallbackStatus: "ok"` on a dark AMOLED screenshot
- [ ] Field-level accuracy vs ML Kit-only on the SAME golden set is recorded
- [ ] APK size delta recorded in the release notes
- [ ] `fallbackStatus: "unavailable: …"` still yields a correct ML Kit result
      (tested by temporarily renaming `assets/ocr/`)
- [ ] No network calls during fallback (verified offline / airplane mode)
