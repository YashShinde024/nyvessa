# NYVESSA 0.6.3 — Release Hardening Matrix

Feature work ended at 0.6.2. This pass makes the existing product impossible
to distrust. Verdicts: PASS · FAIL · BLOCKED · NOT RUN. No vague "looks good".

## 0.6.3 changes (this pass)

- `recurringDetector`: paise-first average via `CoreCalculations.txPaise`
  (was float `amount` sum + `amount * 100` fallback).
- `receiptFinalizer`: strict `parseRupeesToPaise` boundary for OCR totals
  (was `Math.round(value * 100)`); unreadable totals fail extraction honestly.
- `TransactionRepository`: one shared `buildFilterWhere` for
  getTransactions/getTransactionsPage/countTransactions/aggregateTransactions
  (count/aggregate previously ignored category/payment/date/query/amount
  filters); search matches normalized AND raw-lowered queries (diacritic
  recall both directions); deleted dead OFFSET pager `getTransactionsPaged`.
- `SQLiteEngine.__injectTestDB`: test-only seam for Node stress suites.
- `legacyTabToRoot`: single definition in `routes.ts` (was duplicated in
  `testHooks.ts`).
- Restore: strict paise derivation for accounts/budgets/transactions +
  in-transaction pre-commit checks (`foreign_key_check`, row counts,
  amount sanity, orphan legs/categories) before COMMIT; validator gains
  schemaVersion gate, duplicate-ID checks for all collections, type/payment/
  source/period allowlists, negative-amount rejection, canonical paise totals.
- Scheduler: stale past-due OS pendings no longer wedge the planner
  (cancel + re-plan after one full min-gap overdue).
- Onboarding draft excludes photo data-URLs (quota protection).
- Settings persist failure surfaces an honest toast (was console-only).
- PDF export reads only the selected range from the repository.
- SheetScaffold + BottomSheet restore focus to the opener on dismissal.
- New localized keys (en/hi/mr): homeMonthNote, insightsTruncatedNote,
  drillStory/Timeline/Replay/Health, loadEarlier, sec* section strings.

## Test matrix

| Area | Suite | Verdict | Notes |
|---|---|---|---|
| FINANCE paise-first | lint + code audit | PASS | 1 violation found+fixed (recurring), 1 at OCR boundary fixed; anomaly detector floats are heuristic-only (no ledger impact), documented |
| FINANCE invariants | ledger06 (9), balance, validation | PASS | opening+net=closing, transfer neutrality, amountPaise-wins |
| FINANCE dates | date063 (28, new) | PASS | midnight/month/year/leap, strict parse rejects Feb 30 etc. |
| QUERY cursor | query063 stress (19, new, real sql.js) | PASS | 1k/50k/100k rows: full walk exact-once, DESC order, mutation-stable, invalid cursor throws |
| QUERY parity | query063 filters ×6 | PASS | walk==count==aggregate for type/category/payment/date/query/diacritic |
| QUERY latency (Node sql.js, NOT device) | measured | PASS | N=100k: first page 248ms, full 500-page walk 14s, search 74ms, aggregate+delta 320ms, heap 64MB |
| SEARCH recall | query063 | PASS | café↔cafe both directions; blank → [] |
| VIRTUAL LIST logic | vlist063 (12, new, real component) | PASS | 0/1/100/10k bounded windows, variable-height offsets exact, reset freshness |
| VIRTUAL LIST scroll/keyboard/IME | device only | NOT RUN | no emulator in this environment |
| NAVIGATION cascade | navigation061 (31), navigation063 (22, new) | PASS | nested sheet→sheet→route→root; invalid deeplinks → null; paramless pushes pop cleanly |
| NAVIGATION single owner | code audit | PASS | all route changes via navigationStore; history.replaceState only for OAuth/share URL hygiene; activeTab is a documented mirror |
| BOOT/FAILURE | code audit | PASS | idle/initializing/ready/error + retry reload; no financial state rendered before CORE_DATA_READY; no retry loops (single-shot boot, manual retry) |
| BACKUP validate | backup063 (27, new, pure) | PASS | malformed/newer-version/dups/dangling refs/allowlist/negative/drift-free parse |
| BACKUP crypto round-trip | device/WebCrypto | NOT RUN | validator + envelope format covered; no keystore here |
| RESTORE atomicity | code + pre-commit checks | PASS | safety snapshot + single transaction + in-txn verification; interrupted-restore recovery UI exists |
| RESTORE over existing data | code path | PASS | same atomic path (snapshot → replace → verify → clear) |
| NOTIFICATIONS lifecycle | notification suite | PASS | persist-after-success, single-pending, reboot re-plan, stale-pending guard, no double-count |
| NOTIFICATIONS on-device delivery | device only | NOT RUN | |
| OCR pipeline stress | parser/ocr suites | PASS | uncertainty stays visible; direction evidence-aware; no fabricated values |
| OCR on-device (camera/MLKit) | device only | NOT RUN | explicitly not claimed |
| SECURITY logs/storage | audit | PASS | DEV-gated logs, no PII; PIN = salted hash in Keystore (localStorage fallback web-only); settings strip pinHash; route URLs carry IDs only |
| SECURITY deps | npm audit | PASS with notes | xmldom HIGH = build-time only (Capacitor CLI plist, not shipped); uuid moderate = breaking-change fix declined; xlsx HIGH no-fix = contained (own file, 50MB cap, caught errors) |
| PERSISTENCE inventory | audit | PASS | localStorage: settings(draft-safe), onboarding draft (no photo), scheduler, merchant memory, merchant corrections, backup status, PIN-hash fallback; sessionStorage: last-active only; IndexedDB: SQLite binary (app-sandboxed, plaintext at rest — documented limitation), safety snapshot, quarantine |
| PERSISTENCE quota honesty | code | PASS | settings failure toasts; draft photo excluded |
| EXPORT/PDF | audit | PASS | totals cover all rows; 1500-row render cap disclosed in-report; range-bounded reads; user-initiated only |
| ERROR model | audit | PASS | throws are user-safe messages caught at UI boundaries (toasts/error states); no silent swallows except documented best-effort retries |
| A11Y | code | PASS | 44px targets, feed/dialog semantics, sr-only narratives, focus return on sheets, reduced-motion paths; screen-reader device pass NOT RUN |
| I18N | product062 parity (211) | PASS | en/hi/mr key parity incl. new keys; strict date rendering locale-independent |
| I18N layout (long text/narrow) | device | NOT RUN | |
| THEMES (Ivory/Aurora/custom/system) | code | PASS | semantic tokens only; no hardcoded finance colors in new code |
| RESPONSIVE | code | PASS | 720px/1024px adaptive composition, no desktop dashboard |
| RESPONSIVE devices | device | NOT RUN | |
| ANDROID build/launch/HW back/camera/Drive | device/emulator | NOT RUN | no SDK/emulator in this environment — REQUIRED before store submission |
| BUILD reproducible | npm run build | PASS | |
| LINT | tsc --noEmit | PASS | |

## Known release limitations (honest)

1. No physical-device or emulator validation yet (Android Back, camera OCR,
   Drive auth, notifications delivery, safe areas, keyboard, share sheet).
2. On-device OCR engines (ML Kit/Paddle) untested here — parser-level suites
   pass; device behavior unknown.
3. Ledger at rest (IndexedDB/sql.js) is plaintext inside the app sandbox;
   encryption boundary is at backup export (AES-256-GCM) + OS sandbox +
   optional app lock. Documented, not redesigned in this pass.
4. npm audit: 2 HIGH (xmldom build-time-only; xlsx no-fix-available,
   contained) + 3 moderate left in place with rationale above.
5. Interactive VirtualList scroll/keyboard/IME behavior and long-text layout
   need on-device QA.

## Reproduce

npm run lint && npm run build
npx tsx scripts/run-ledger06-tests.ts
npx tsx scripts/run-navigation061-tests.ts
npx tsx scripts/run-navigation063-tests.ts
npx tsx scripts/run-product062-tests.ts
npx tsx scripts/run-date063-tests.ts
npx tsx scripts/run-query063-stress.ts --scale=50000
npx tsx scripts/run-vlist063-tests.tsx
npx tsx scripts/run-backup063-tests.ts
npx tsx scripts/run-balance-tests.ts
npx tsx scripts/run-validation-tests.ts
npx tsx scripts/run-parser-tests.ts
npx tsx scripts/run-story-tests.ts
npx tsx scripts/run-direction-tests.ts
npx tsx scripts/run-share-tests.ts
npx tsx scripts/run-notification-tests.ts
