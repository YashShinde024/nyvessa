# NYVESSA

**KNOW YOUR MONEY.**

*by NYXEN* · v0.5.2

Nyvessa is a private-by-default, offline-first personal finance companion for Android. Your money data lives on your device in an encrypted-capable local database — no account, no cloud, no tracking. Optional features (receipt scanning, Google Drive backup) run entirely on your own device and your own Google account.

> For layer-by-layer internals, data flows and design decisions, see **[ARCHITECTURE.md](./ARCHITECTURE.md)**.

---

## What Nyvessa Does

| Feature | How It Works |
|---|---|
| **Expense, Income & Transfers** | Manual entry with category/subcategory matching, running account balances in integer paise (no float drift). |
| **Instant UPI Capture** | Share any payment confirmation text from GPay / PhonePe / Paytm / SMS into Nyvessa — a deterministic parser extracts amount, merchant, UPI ID, UTR/reference, date & time and opens a review sheet. |
| **Receipt OCR (Scan)** | Photograph or pick a receipt. On-device ML Kit reads it, a receipt-specific parser extracts the total (never "largest number wins"), merchant, GST fields, UPI references and dates. Everything is reviewed before saving. |
| **Statement Import** | Bank statements in PDF / CSV / Excel are parsed locally — nothing is uploaded. |
| **Android Share Target** | Share payment text, screenshots, multiple images, or PDFs into NYVESSA. Items are queued natively until the app UI is ready, then reviewed before any ledger write. |
| **Dark payment OCR** | Screenshot-safe on-device OCR picks candidates using financial-field evidence, then asks for Review rather than auto-saving uncertain results. |
| **Budgets & Insights** | Budget envelopes, anomaly detection, recurring-payment discovery, subscriptions and month-over-month trends computed on-device. |
| **Split Bill** | Divide any expense across people and settle shares. |
| **Encrypted Backup** | Local `.enc` export (AES-256-GCM) and optional backup to **your own Google Drive**. |
| **Security** | PIN vault + biometric unlock (Android Keystore), auto-lock, screenshot blocking (FLAG_SECURE). |
| **Themes** | Signature Aurora (dark), Ivory (light), System, plus a Custom Theme Studio (accent, background mood, glass depth, corner style, ambient glow). |
| **Languages** | English, Hindi, Marathi UI. Receipt OCR supports Latin + Devanagari scripts. |

---

## Privacy Model

- **Core financial data never leaves the device.** Transactions, accounts, receipt images and OCR text are stored in local SQLite (WebAssembly SQLite persisted via IndexedDB inside the app sandbox).
- **OCR is fully on-device** (Google ML Kit, bundled in the APK). No AI/cloud OCR APIs are called. No Gemini, no OpenAI, no server.
- **Google Drive backup is optional and user-owned.** Backups are encrypted **on the device** with AES-256-GCM (PBKDF2-SHA256, 100,000 iterations) using your passphrase *before* upload, and land in **your own** Drive. Nyvessa never sees the file contents or your passphrase.
- **User corrections stay local.** When you fix a merchant/category after a scan, that learning is stored on-device only.
- No Firebase, no analytics SDKs, no cloud sync of financial data.

---

## Architecture

```
React 19 + TypeScript + Vite + Tailwind CSS 4 + Zustand + Motion
                    │
                    ▼
        Domain layer (pure TypeScript)
 ├─ parser/          UPI-share text parsing (extractors per field)
 ├─ ocr/             Receipt pipeline: normalization → source
 │                   classification → labeled amount candidates →
 │                   ranking → confidence engine
 ├─ backup/          Serializer · AES-256-GCM crypto envelope ·
 │                   validator · Google Drive REST client
 └─ finance/         Budgets · anomalies · recurring · insights
                    │
                    ▼
        Database (sql.js SQLite + IndexedDB persistence)
             repositories → parameterised SQL
                    │
                    ▼
        Native bridge (Capacitor plugin: NyvessaNative)
 ├─ Android Keystore + EncryptedSharedPreferences (PIN vault)
 ├─ BiometricPrompt (fingerprint / face)
 ├─ FLAG_SECURE screen privacy
 └─ OCR engine (OcrEngine.java + ML Kit Text Recognition v2)
```

### Receipt OCR pipeline (Android)

```
Capture → pre-check (rotate / auto-trim / retake)
        → resize to ≤2048px (single JPEG transport encode)
        → native multi-pass ML Kit:
             pass 1  original frame
             pass 2  grayscale + histogram contrast stretch + sharpen
             pass 3  adaptive threshold (auto-invert for thermal paper)
             + 90°/270° rotation rescue when almost no text is found
             + Devanagari re-recognition & merge for Hindi/Marathi
        → receipt parser: labeled candidates (TOTAL / SUB TOTAL / CGST /
          SGST / DISCOUNT / TIP), arithmetic check (subtotal + tax),
          GSTIN, invoice no., UPI VPA, UTR/Txn IDs, DD/MM/YYYY &
          YYYY-MM-DD dates, ₹/Rs/INR with Indian digit grouping
        → confidence score per field (internal 0–1 scale)
        → review sheet: low-confidence fields get a "verify" indicator;
          an uncertain total shows "Couldn't confidently identify the
          total" with a manual amount entry — OCR never silently invents data
        → duplicate check against SQLite (reference ID, amount+merchant+date,
          amount+date) → save on confirmation
```

Temporary bitmaps are recycled after every pass, OCR code loads lazily on first scan (never at app start), and only a 512 px thumbnail is kept for the review preview.

---

## Getting Started (Development)

Requirements: **Node 18+**, npm.

```bash
# 1. Install dependencies
npm install

# 2. Run the dev server (web preview)
npm run dev          # http://localhost:3000

# 3. Type-check (lint)
npm run lint         # tsc --noEmit

# 4. Production web build
npm run build        # outputs to dist/
```

> The web preview covers everything except native-only features (OCR scanning, Keystore-backed PIN vault, biometrics). The parser and backup logic can be exercised in the browser.

### Test Suites

```bash
# Receipt parser fixture suite (clean, blurry, dark, tilted, thermal, GST,
# UPI screenshots, Hindi/Marathi mixed, duplicates, OCR V3 golden dark
# screenshots, confusion repairs, consensus, cross-field, transfer flags)
npx tsx scripts/run-ocr-tests.ts

# Payment direction + transfer-signal + OCR date-repair suite
npx tsx scripts/run-direction-tests.ts

# Region-first spatial suite (zones, prominence, box alignment)
npx tsx scripts/run-region-tests.ts

# UPI share-text parser regression suite
npx tsx scripts/run-parser-tests.ts

# Statement document pipeline (classifier, amounts, dates, row
# reconstruction, balance-chain validation, Hindi/Marathi)
npx tsx scripts/run-document-tests.ts

# Balance invariants (paise integrity, transfer exclusion, ledger ops,
# split rules, duplicate detector)
npx tsx scripts/run-balance-tests.ts

# Input validation (UPI IDs, UTR/references, amount-not-phone, save gates)
npx tsx scripts/run-validation-tests.ts

# Local notification pool (100 unique EN/HI/Hinglish) + scheduler rules
# (6h gap, quiet hours, no-repeat-until-exhausted, fresh-install delay)
npx tsx scripts/run-notification-tests.ts

# Share-pipeline state (overlay machine, statement queue order, 120-row
# intra-batch duplicates, phone/UTR reference rejection)
npx tsx scripts/run-share-tests.ts

# Money Story invariants (opening→flows→closing, transfer-leg honesty,
# largest ranking) + Financial Health honesty + notification deep-link
# routing + search normalization
npx tsx scripts/run-story-tests.ts
```

---

## Android Build

```bash
npm install
npm run lint
npm run build
npx cap sync android

cd android
.\gradlew.bat clean assembleDebug
```

Output: `android/app/build/outputs/apk/debug/app-debug.apk`
Release APKs are build artifacts and are NOT committed to source control.

Install on a device:

```bash
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
```

| Build Detail | Value |
|---|---|
| Package / application ID | `in.nyxen.nyvessa` |
| versionName / versionCode | `0.5.2` / `7` |
| App label | Nyvessa |
| Min SDK / Target SDK | Capacitor 8 defaults |
| Native plugin | `NyvessaNative` (security, biometrics, OCR) |

---

## Google Drive Backup Setup (Maintainers)

Drive backup uses **direct Google OAuth 2.0** (no Firebase). You must configure an OAuth client that belongs to the Nyvessa Google Cloud project:

1. In Google Cloud Console → *APIs & Services* → enable **Google Drive API**.
2. Create **OAuth 2.0 Client IDs**:
   - **Android**: package name `in.nyxen.nyvessa` + your signing key SHA-1.
   - **Web** (for dev preview): authorized origin `http://localhost:3000` and redirect URI `http://localhost:3000/oauth2redirect`.
3. Put the client ID in `.env` (see `.env.example`):

   ```
   VITE_GOOGLE_CLIENT_ID=<your-nyvessa-oauth-client-id>
   ```

4. Configure the OAuth consent screen branding as **Nyvessa / NYXEN** — this is what users see on the account picker.

Flow details: implicit token response (`response_type=token`), scopes `drive.file` + `drive.appdata` (least privilege — only files Nyvessa creates), Android returns via the `in.nyxen.nyvessa://oauth2redirect` deep link, web returns via URL fragment. Disconnecting revokes the token at Google.

---

## Project Structure

```
├─ android/                    Capacitor Android project (plugin + manifest)
├─ src/│  ├─ components/              screens · modals · settings · ui
│  ├─ domain/
│  │  ├─ ocr/                  OCR service, receipt parser, normalizer,
│  │  │                        merchant dictionary, fixtures, test runner
│  │  ├─ parser/               UPI text extractors + share receiver
│  │  ├─ backup/               serializer · crypto envelope · Drive client
│  │  ├─ finance/              budgets · anomalies · recurring · insights
│  │  └─ statement/            PDF/CSV/Excel import
│  ├─ database/                SQLite engine, migrations, repositories
│  ├─ security/                PIN vault · biometrics · auto-lock · crypto
│  ├─ store/                   Zustand stores
│  ├─ i18n/                    en · hi · mr
│  └─ styles/                  design tokens + theme manager
├─ scripts/                    Node test runners (tsx)
└─ .env.example                Google OAuth client configuration
```

---

## Onboarding & Terms

First launch walks through a 10-step onboarding (identity → currency → theme → starting balance → account). The final step requires an **explicit checkbox acceptance** of the Terms of Use and Privacy Policy — Continue stays disabled until accepted, acceptance is never auto-checked, and the legal documents are readable in-app (also available any time from **Settings → Terms / Privacy Center**). Legal copy is marked as a Beta review draft; it makes no fabricated guarantees.

---

## Known Limitations (Beta)

- Google Drive OAuth must be configured with a Nyvessa-owned client ID before the backup flow works (the app shows a clear setup message otherwise).
- Device-specific OCR accuracy varies with photo quality; low-confidence fields are always flagged for review rather than auto-saved.
- A few internal storage identifiers retain legacy names for backward compatibility with existing installs and old backup files.
- Legal documents require final professional review before public release.

---

## Support

- Email: **hello@nyxen.in**
- Web: **https://nyxen.in**

---

Copyright © 2026 NYXEN. All rights reserved.
Nyvessa is a product of NYXEN.
