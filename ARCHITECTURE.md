# NYVESSA — System Architecture

*by NYXEN* · Beta v0.1

This document explains how Nyvessa is built: every layer, every data flow, and the reasoning behind the boundaries. It complements `README.md`, which covers product features and getting started.

---

## 1. High-Level Overview

Nyvessa is a **local-first mobile application**: a React single-page app running inside a native Android WebView (Capacitor), with a small native plugin surface for security and OCR. All financial data lives in an on-device SQLite database. There is no application server, no cloud database, and no account system.

```
┌──────────────────────────────────────────────────────────────┐
│                    ANDROID DEVICE                             │
│                                                               │
│  ┌────────────────────────────────────────────────────────┐  │
│  │              WEBVIEW (React SPA)                       │  │
│  │                                                        │  │
│  │  ┌──────────┐   ┌───────────┐   ┌──────────────────┐  │  │
│  │  │ UI Layer │──▶│  Stores   │──▶│  Domain Layer    │  │  │
│  │  │ (React)  │   │ (Zustand) │   │ (pure TS logic)  │  │  │
│  │  └──────────┘   └───────────┘   └────────┬─────────┘  │  │
│  │                                          │            │  │
│  │  ┌───────────────────────────────────────▼─────────┐  │  │
│  │  │            Database Layer (sql.js)              │  │  │
│  │  │   SQLite in WASM · persisted to IndexedDB       │  │  │
│  │  └─────────────────────────────────────────────────┘  │  │
│  └──────────────────────┬─────────────────────────────────┘  │
│                         │ JS bridge (Capacitor)              │
│  ┌──────────────────────▼─────────────────────────────────┐  │
│  │         NATIVE PLUGIN — NyvessaNative (Java)           │  │
│  │  OcrEngine (ML Kit) · Keystore vault · BiometricPrompt │  │
│  └────────────────────────────────────────────────────────┘  │
│                                                               │
│  Optional, user-initiated only:                               │
│    Google Drive REST API ◀── user's own OAuth token           │
└──────────────────────────────────────────────────────────────┘
```

**Why this shape?** Privacy is a structural property, not a policy. There is no backend to send data to. The only network egress paths are (a) the optional Google Drive backup using the user's own OAuth token and (b) font loading at startup. Everything else is local computation.

---

## 2. Layer-by-Layer Breakdown

### 2.1 UI Layer (`src/components/`)

Plain React function components styled with Tailwind CSS 4 and animated with Motion.

| Area | Contents |
|---|---|
| `screens/` | Dashboard, Transactions, Capture hub, Insights, Settings |
| `modals/` | Review sheet, Manual add, Backup/Restore, Onboarding, Terms/Privacy, Split bill, Statement import |
| `settings/` | Theme selector + Custom Theme Studio |
| `ui/` | Bottom sheets, toasts, pickers (category, account, payment method, date), photo cropper |
| `security/` | Lock screen components |

Rules the layer follows:

- **No business logic.** Components read state from stores and call domain functions; no SQL, no parsing, no crypto in JSX.
- **Review-before-commit.** Every extraction flow (OCR, share text, statement) lands in the Review sheet — the user edits and confirms before anything is written to the database.

### 2.2 State (`src/store/`)

Zustand stores, one concern each:

| Store | Responsibility |
|---|---|
| `useAppStore` | Settings, theme, onboarding state, persistence to `localStorage` |
| `useTransactionStore` | Transactions, accounts, categories; load/save orchestration |
| `useReviewStore` | The single "pending extracted transaction" awaiting user confirmation |
| `useToastStore` | Global toast notifications |

Settings persistence is debounced and sanitized. Transient data (OAuth tokens, decrypted backups) is deliberately **never** placed in a persisted store.

### 2.3 Domain Layer (`src/domain/`) — pure TypeScript

The heart of the product. These modules have **no React imports** and (with one deliberate exception) no database imports, which makes them unit-testable in Node via `tsx`.

#### `parser/` — UPI text capture
Pipeline for text shared from payment apps or SMS:

```
raw text
  → normalizer        (Unicode cleanup, ₹/Rs/INR unification)
  → type detector     (expense / income / self-transfer)
  → amount extractor  (₹-anchored, label-aware; ignores phone numbers/UTRs)
  → merchant extractor ("paid to X", VPA-derived, labeled fields)
  → UPI ID extractor  (VPA regex with known-handle allowlist)
  → reference extractor (UTR / Txn ID / UPI Ref / RRN patterns)
  → date-time extractor (DD/MM/YYYY, DD/MM/YY, ISO, word dates, 12/24h)
  → payment app/bank detector (GPay/PhonePe/Paytm handles, bank names)
  → category suggester (SQLite-learned rules first, then built-in dictionary)
  → confidence metadata (per-field high/medium/low/unknown + overall)
```

The category suggester imports the transaction repository **lazily** (dynamic `import()`) so the parser layer can run in isolation (tests) while still benefiting from learned rules at runtime.

#### `ocr/` — receipt scanning
Strictly separated stages (spec: OCR must never mix with database code):

| Module | Role |
|---|---|
| `preprocessor.ts` | Transport encoding: resize to ≤2048 px, single JPEG encode. **No filtering** — enhancement happens natively per pass. Also thumbnails and rotate/auto-trim helpers. |
| `ocrNormalizer.ts` | Post-OCR text cleanup: UI-chrome removal, ₹ misread repairs (with guards so `T260817…` IDs and `RETAIL` are not corrupted), label stitching. |
| `receiptParser.ts` | Receipt-specific extraction: source classification (receipt vs payment screenshot vs document), labeled amount candidates with weights, total ranking (semantic labels + arithmetic verification against subtotal/tax/discount — never "largest number wins"), merchant detection from top lines with OCR-spelling repair, GSTIN/invoice/UPI/reference/date/time extraction. Every field carries a 0–1 confidence. |
| `merchantDictionary.ts` | Extensible normalization: user-correction store (localStorage, device-only) → OCR distortion repair (`SWIGG Y` → Swiggy) → curated known-merchant map → title-case fallback. |
| `ocrService.ts` | Orchestrator: native-first recognition, 40 s timeout, typed error taxonomy (`unavailable`, `invalid_image`, `too_large`, `no_text`, `timeout`, `failed`), duplicate check via repository, review-store handoff. |
| `fixtures.ts` + `testRunner.ts` | 17 text-simulated fixtures covering the difficulty matrix (blur, darkness, tilt, thermal, mixed scripts, uncertain totals, duplicates). |

#### `backup/` — encrypted backup
```
SQLite tables ─▶ BackupSerializer (versioned JSON package)
             ─▶ CryptoService.encryptPayload (Web Crypto:
                AES-256-GCM, PBKDF2-SHA256 100k iters, random salt/IV,
                SHA-256 checksum)
             ─▶ EncryptedBackupEnvelope (.enc file)
                  ├─ local file export, or
                  └─ GoogleDriveService.uploadBackup (multipart REST)
```

`googleDriveService.ts` speaks **direct Google OAuth 2.0 + Drive REST v3** — no Firebase, no SDK. Details in §4.

#### `finance/` — deterministic engines
Budgets, anomaly detection, recurring-payment discovery, subscription inference, insights — all rule-based computation over local data. No ML, no network.

### 2.4 Database Layer (`src/database/`)

- **Engine:** `sql.js` (SQLite compiled to WASM) running in the WebView; the whole database is a byte blob persisted to **IndexedDB** (debounced writes + flush-on-hide hooks).
- **Migrations:** versioned `runMigrations()` on boot; schema documented in `schema.ts`.
- **Repositories:** `TransactionRepository`, `AccountRepository`, `CategoryRepository`, `BudgetRepository` — the only code allowed to write SQL. Parameterised statements throughout.
- **Money invariant:** all amounts stored as integer **paise** (`amount_paise`); floats never touch balances.
- **Duplicate detection:** `findPossibleDuplicate()` checks reference number → (amount+merchant+date) → (amount+date). Used by OCR and share flows before saving.

### 2.5 Security Layer (`src/security/`)

| Component | Mechanism |
|---|---|
| PIN vault | PIN hashed, stored via native **Android Keystore** (`EncryptedSharedPreferences`, AES-256-GCM); localStorage fallback for web preview |
| Biometrics | `BiometricPrompt` (BIOMETRIC_WEAK) through the native plugin |
| Auto-lock | Configurable idle timer; last-active timestamp tracked even when locked |
| Screen privacy | `FLAG_SECURE` toggling from Settings (blocks screenshots/recents preview) |
| Crypto | Single `CryptoService` (Web Crypto) shared by backups and hashing |

### 2.6 Native Plugin (`NyvessaNative`, Java)

One Capacitor plugin exposes five concerns; **all heavy work is lazy**:

| Method | Notes |
|---|---|
| `ocrReceipt({uri\|base64, maxDim})` | Multi-pass ML Kit pipeline — see §3 |
| `secureSet/Get/Delete`, `isKeystoreAvailable` | Keystore-backed encrypted preferences |
| `isBiometricAvailable`, `authenticateBiometrics` | BiometricPrompt wrapper |
| `setSecureWindow` | FLAG_SECURE toggle |

`MainActivity` owns the Android intent boundary. It accepts **ACTION_SEND**, **ACTION_SEND_MULTIPLE**, and direct file **ACTION_VIEW** for text, images, and PDFs. It extracts `EXTRA_STREAM` and `ClipData`, retains a persistable read grant only when the sender explicitly provides one, de-duplicates entries, and puts them into a bounded native queue. JS drains that queue atomically through `consumePendingShares` after its handlers are installed; warm starts receive only an availability signal. This avoids a WebView-ready race and ensures a shared item is not injected twice. OAuth returns on `in.nyxen.nyvessa://oauth2redirect` keep their separate queue.

Shared images/PDFs display the global Importing into NYVESSA state and remain entirely on-device. Receipt-like results open the transaction review flow; statement results activate Capture and open its selectable, atomic statement-import review.

### OCR candidate selection and avatar editing

The native OCR ladder always preserves the decoded original. Screenshot candidates are contrast-preserving (original, luminance/contrast enhancement, then inversion only for measured dark screenshots); unlike receipt photos, screenshots never enter the adaptive-binarization pass. Candidate selection is financial-field first: currency/amount evidence is corroborated with payment success, date, UPI/UTR/reference, and account/bank anchors before structural OCR confidence breaks ties. This keeps unrelated UI text from winning merely because it is longer.

The profile-photo cropper is pointer-event based: it captures pointers, disables scrolling only inside the crop surface, clamps pan to image coverage, supports pinch and double-tap zoom/reset, and generates its JPEG once from the same bounded crop geometry shown in the preview.

---

## 3. OCR Engine Internals (Android)

`OcrEngine.java` + the `ocrReceipt` method implement a bounded, memory-safe pipeline:

1. **Decode once, downsampled.** Bounds decode → `inSampleSize` for ≤2048 px → EXIF rotation applied → ARGB-8888. (URI input preferred; base64 accepted.)
2. **Multi-pass recognition** with early exit:
   - **Pass 1** — original frame.
   - **Pass 2** — grayscale + 2nd/98th-percentile contrast stretch + 3×3 unsharp mask (skipped for huge frames).
   - **Pass 3** — adaptive mean threshold (integral image, auto-invert for dark thermal paper).
   - Passes 2–3 run **only while** the pass confidence heuristic is < 0.72, so good images cost one pass.
3. **Rotation rescue** — if total text < 12 chars, tries 90°/270° and keeps the winner.
4. **Devanagari merge** — if Devanagari codepoints appear (Hindi/Marathi receipts), the best frame is re-recognized with the bundled Devanagari model and lines are merged.
5. **Confidence heuristic** — ML Kit v2 (stable) exposes no per-element confidence, so quality is estimated structurally: line count, currency/amount patterns, total/GST keywords, date patterns, average line length → 0–1 score.
6. **Memory safety** — recognizer clients are process-lifetime singletons (created on first OCR request, never at app startup); every intermediate bitmap is recycled deterministically in the pass flow and in a `finally` block.

---

## 4. Google Drive Backup Flow

```
Settings → Backup & Restore → Connect Google Drive
   │
   ├─ (config check) VITE_GOOGLE_CLIENT_ID present?
   │     └─ no → clear setup error, no network call
   │
   ├─ open system browser / Custom Tab
   │    https://accounts.google.com/o/oauth2/v2/auth
   │      response_type=token · scope=drive.file drive.appdata
   │      prompt=select_account            ← USER picks THEIR account
   │      redirect_uri=in.nyxen.nyvessa://oauth2redirect
   │
   ├─ Google consent → 302 to deep link with #access_token
   ├─ MainActivity → WebView → __handleNyvessaOAuthRedirect()
   ├─ userinfo endpoint fetched (email/name/picture — display only)
   │
   ├─ Backup now:
   │    SQLite → serialize → AES-256-GCM encrypt (device)
   │    → multipart upload to Drive REST v3 (user's Drive)
   │
   └─ Disconnect → token revoked at Google, memory cleared
```

Properties: **user-owned account** (no shared/developer Drive), **least-privilege scopes** (only files Nyvessa creates + hidden app-data folder), **no plaintext financial data on the network** (uploads are ciphertext), **no Firebase anywhere**. Tokens live in memory only; expiry is checked before every API call.

---

## 5. Data Flow: From Photo to Saved Transaction

```
File/Blob (camera or gallery)
  → OcrService.processScreenshot()
      → native ocrReceipt()              [raw text + confidence]
      → parseReceipt()                   [field candidates + confidences]
      → map to ExtractedTransaction      [review-sheet model]
      → createThumbnail(512px)           [full-res never retained]
      → TransactionRepository.findPossibleDuplicate()
      → useReviewStore.setPendingTransaction()
  → ReviewModal (user edits / confirms / cancels)
      → on confirm: local correction learning (device-only)
      → addTransaction() → SQLite → UI refresh
```

Nothing is written to the database without user confirmation, and unknown fields stay unknown (no fabricated payment methods, no guessed totals).

---

## 6. Error Handling & Resilience

- **Typed OCR errors** with user-facing copy and a `retryable` flag; the Capture hub offers **Retry** and **Enter manually**.
- **Offline behaviour:** Drive operations throw explicit offline messages ("Google Drive unavailable offline. Your local data is still available") — the app itself is fully functional offline by design.
- **Timeouts:** native OCR calls are raced against a 40 s promise; each ML Kit task awaits with a 25 s bound.
- **Backup validation:** every restore path parses, version-checks, checksums and previews before any write; restore never mutates data without confirmation.
- No error is swallowed silently in production paths; development builds log diagnostics via `console.warn` gated by `import.meta.env.DEV`.

---

## 7. Testing Strategy

| Suite | Command | Scope |
|---|---|---|
| OCR parser fixtures | `npx tsx scripts/run-ocr-tests.ts` | 17 scenarios: clean/blurry/dark/bright/tilted/long/thermal receipts, ₹ variants, GST breakdown, UPI screenshots, Hindi/Marathi mixed, small fonts, uncertain totals, discount+tax arithmetic, duplicates |
| Share-parser regression | `npx tsx scripts/run-parser-tests.ts` | UPI text parsing fixtures |
| Type check | `npm run lint` | Whole codebase |
| On-device | manual | Real receipts, Drive OAuth, terms/theme flows |

Domain purity is what makes the first two possible in Node: parser/OCR modules import no database code, so tests run without a browser or device.

---

## 8. Key Design Decisions (ADR Summary)

| Decision | Rationale |
|---|---|
| sql.js + IndexedDB instead of native SQLite | One storage implementation for web preview and Android; WASM SQLite is fully local and portable. Encrypted backup serializes the same byte format. |
| Firebase **removed** from Drive auth | The old flow surfaced a foreign Firebase auth page (`luma-smartexpense.firebaseapp.com`). Direct OAuth keeps identity with Nyvessa and the account with the user. |
| Native preprocessing instead of canvas filters | Canvas-based grayscale/contrast damaged fine text and forced large base64 payloads; native passes run per-need with proper bitmap lifecycle. |
| tesseract.js **removed** | Dead weight once native ML Kit became the primary path (~MBs of WASM, slow first-run model fetch). Web preview intentionally has no OCR. |
| Integer paise everywhere | Eliminates float rounding in balances and budget math. |
| Confidence-gated review UI | Honesty over automation: low-confidence extraction asks the user instead of guessing. |
| Legacy identifiers kept (`luma_pin_hash`, `smartexpense_offline_db`, `lumaEnvelope` …) | Renaming would orphan existing installs' PINs, databases and backups; they are invisible to users. |

---

## 9. Extension Points

- **New merchant normalizations:** add to `KNOWN_MERCHANTS` or ship user corrections (self-learning at runtime).
- **New parser extractors:** each field is an isolated module in `src/domain/parser/` with a typed result + confidence.
- **New native capabilities:** add a `@PluginMethod` to `NyvessaNativePlugin.java` and a typed wrapper in `src/native/nativeBridge.ts`.
- **New OCR passes:** extend the pass ladder in `ocrReceipt()` — the confidence-threshold loop already early-exits.

---

## 10. Runtime Characteristics (Design Targets)

- **Startup:** no OCR, no Drive, no Firebase code executes at boot; heavy modules are dynamically imported on first use.
- **OCR:** single-pass path for good images; ≤3 passes worst case; 40 s hard ceiling; thumbnails only in React state.
- **Memory:** one decoded bitmap at a time per pass with deterministic `recycle()`; transport payload capped at 2048 px JPEG.
- **Network:** only fonts at startup and user-initiated Drive calls; everything else works in airplane mode.

---

Copyright © 2026 NYXEN. All rights reserved.
