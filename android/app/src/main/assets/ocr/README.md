# PaddleOCR-mobile fallback — SHIPPED in v0.3.0

The hybrid router (`HybridOcrEngine` + `PaddleOcrFallback`) is **active**:
`onnxruntime-android 1.20.0` is bundled via `android/app/libs/` and the
PP-OCRv4 **mobile** models are packaged in THIS directory. Nothing is
downloaded at runtime; default installs work fully offline.

## Packaged files (measured)

| File | Size | Source |
|---|---|---|
| `ppocr_manifest.json` | 189 B | this repo |
| `det.onnx` | 4.53 MB | `ch_PP-OCRv4_det_infer.onnx` (paddle2onnx export, SWHL/RapidOCR mirror) |
| `rec.onnx` | 10.36 MB | `ch_PP-OCRv4_rec_infer.onnx` (paddle2onnx export, SWHL/RapidOCR mirror) |
| `rec_dict.txt` | 26 KB | `ppocr_keys_v1.txt` (6623 chars, PaddleOCR Apache-2.0) |

## Verified model contract

- det: input `x` [1,3,H,W] float32 NCHW, (px/255 − mean)/std normalization,
  output `sigmoid_0.tmp_0` single prob map.
- rec: input `x` [1,3,48,W] float32, output `softmax_11.tmp_0` — **already
  softmaxed**, classes = 6625 (blank=0, dict 1..6623, space=last).
  `rec_classes` + `rec_output_softmax` are pinned in the manifest so the
  decoder fails closed on a model/dict mismatch instead of emitting garbage.
- Runtime: ONNX Runtime Android 1.20.0 (minSdk 21+; project minSdk 24),
  reflection-loaded by `PaddleOcrFallback.java`. Gradle ABI filter ships
  `arm64-v8a` + `armeabi-v7a` only (no x86/x86_64 in release APKs).

## Gradle

```
implementation files('libs/onnxruntime-android-1.20.0.aar')
ndk { abiFilters 'arm64-v8a', 'armeabi-v7a' }
```

## Release checklist status

- [x] `ppocr_manifest.json` + models packaged (no runtime download)
- [x] Decoder hard-fails on class-count mismatch (`class-mismatch` error)
- [x] Fallback stays optional-safe: `fallbackStatus: "unavailable: …"`
      still yields the ML Kit result on unsupported ABIs / missing assets
- [x] No network calls during fallback (models are assets; ORT is bundled)
- [ ] `hybridOcr.fallbackStatus == "ok"` observed on a dark AMOLED
      screenshot on real arm64 hardware (pending device verification)
- [ ] Field-level accuracy delta vs ML Kit-only on the golden set recorded
      from that device run (pending device verification)
