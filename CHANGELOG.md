# NYVESSA Changelog

## v0.6.3 release hardening (worktree)

No features. No redesign. Audit + proven fixes only:

- Finance: recurring average + OCR total boundaries strictly paise-first;
  full float/rounding/date-constructor audit across `src/finance`
  (remaining floats are display percentages or scale-invariant heuristic
  ratios with no ledger impact).
- Query: single shared filter builder (count/aggregate now match listing
  semantics); diacritic-tolerant search recall both directions; dead
  OFFSET pager deleted; cursor keyset verified over 100k rows with zero
  dupes/skips (new `run-query063-stress`, 19 checks).
- VirtualList: real-component windowing suite (new `run-vlist063`, 12 checks).
- Navigation: `legacyTabToRoot` deduplicated; edge suite
  (new `run-navigation063`, 22 checks).
- Dates: boundary suite (new `run-date063`, 28 checks: midnight, month/year
  transitions, leap days, strict parsing).
- Restore: in-transaction pre-commit checks (foreign_key_check, counts,
  amount sanity, orphan legs) + strict paise derivation + validator
  hardening (schema gate, dup IDs, allowlists); new `run-backup063`
  (27 checks). Interrupted-restore recovery UI verified present.
- Notifications: stale past-due OS pendings re-planned instead of wedging.
- Honesty: onboarding draft excludes photo data-URLs; settings quota
  failure toasts; PDF truncation already disclosed in-report; export reads
  range-bounded data.
- A11y/i18n: focus return on both sheet systems; new strings localized in
  en/hi/mr (parity suite at 211 checks).
- Security: log/storage/route audit clean (DEV-gated logs, salted PIN
  hash, IDs-only URLs); npm audit classified (xmldom build-time-only,
  uuid breaking-fix declined, xlsx contained, no upstream fix).
- NOT RUN (no device/SDK here): Android build/launch, camera OCR, Drive
  auth, notification delivery, interactive scroll/keyboard, long-text
  layout. See `docs/RELEASE-0.6.3-MATRIX.md`.

## v0.5.2 flagship pass (unreleased worktree)

Money Story flagship (`src/finance/moneyStoryModel.ts` +
`src/components/intelligence/MoneyStory.tsx`): pure paise-based narrative
model (opening → in → transfers with explicit in/out legs → out →
largest → remaining → key change), transfer-neutral net, honest
zero/insufficient states, localized in en/hi/mr (12 new `ms*` keys).
Insights feeds it live ledger data + MoM key change. New
`scripts/run-story-tests.ts`: 21/21 (story invariants incl.
opening+net+legs=closing, health honesty, notif routing, search norm).

Financial Health flagship: `HealthDimension` gains `explanation` +
`period` (evidence-derived, never invented); chart renders glyph+word
statuses with evidence window. No universal score — by design.

Replay: event counter ("Event n of m"), end-state becomes Replay
(restarts from 0), existing play/pause/scrub/reduced-motion kept.

Notifications: tap deep-link continuity (`destinationForMessage` +
`onTap` in delivery listener, wired in `App.tsx`): logging→Capture,
balance→Home, rest→Insights, unknown→Home. Silent delivery never
navigates. Lifecycle (planned vs delivered, quota-on-success-only,
durable IDs) untouched.

Search: FTS5 probed UNAVAILABLE in bundled sql.js — LIKE stays the
engine (documented in code). New shared `normalizeSearchQuery`
(`src/utils/search.ts`, case/diacritic/spacing tolerant) used by both
repository query paths.

Review/Detail/Onboarding/Capture/PDF: audited — per-field verify pills,
direction evidence, flow-diagram detail story, cinematic chapter
onboarding, staged capture, and disclosed PDF truncation already meet
the trust bar; left intact.

## v0.5.1 UI reimagination pass (unreleased worktree)

Design system 3.0 (additive): spacing 48/64/80, sheet/hero radii,
elevation, z-index, icon sizes, editorial section tokens
(`src/styles/designSystem.ts`). Typography 3.0 already editorial.

New editorial primitives (`src/components/ui/editorial.tsx`):
`SectionHeading`, `DirectionMark` (glyph+word, never color-only),
`ConfidenceBadge` (high/medium/low/unknown), `InsufficientData`
(honest fallback, never fabricated insight).

Home: enormous clamp-scaled balance anchor, localized position label,
deterministic "What changed" editorial block (no truncation).

Journal: sticky date headers, deterministic this-month spent/received
strip (paise-based, transfers excluded), localized period strings.

Navigation: Journal/Scan/Vault labels localized (en/hi/mr).

Insights: period tabs localized via existing period keys.

Localization: new keys navJournal/navScan/navVault, direction*,
conf*, insufficient*, whatChanged, periodLast30Days/ThisYear/AllTime,
monthSpent/monthReceived — all three locales.

No emoji UI (scanned: zero). No UTC shortcuts reintroduced. No finance
logic touched: ledger/validation/direction/date layers unchanged.

## v0.5.1 — Financial correctness foundation

Audited baseline: branch `main`, package 0.5.0, Android 0.5.0/vc5,
capacitor.config 0.2.0/vc2, migrations v1–v3. All version surfaces
synchronized to **0.5.1 / versionCode 6**.

### Finance
- Canonical Money utilities hardened (`parseRupeesToPaise` decimal-exact,
  `isValidPositivePaise`, `assertPositivePaise`, `addPaise`/`subPaise` with
  overflow discipline, `MAX_PAISE`). Paise remain authoritative end-to-end.
- Single/batch transaction validation unified: batch `amountPaise` that
  contradicts `amount` is now rejected (`Amount and amountPaise disagree`),
  not silently trusted. Explicit uncategorized category states accepted;
  nothing silently becomes Food.
- Ledger reconstruction (`finance/ledger.ts`) confirmed authoritative:
  opening = state before start, closing = state at end, transfers net-zero.
  `AccountRepository.getAccounts` uses one grouped aggregation (no N+1);
  `balance_paise` column treated as legacy cache, ledger-derived wins.
- Savings rate NOT clamped — negative net savings stay negative
  (`finance/periodSummary.ts`).

### Concepts
- Added additive `PaymentRail` / `IngestionSource` / `EvidenceSource` types
  plus `PAYMENT_RAIL_OF_METHOD` mapping. Persisted `payment_method` values
  (`UPI/Card/Cash/Bank/Other`, `Other` = explicit unknown) are NOT renamed;
  no migration required.

### Phantom defaults removed
- Review sheet no longer defaults unknown category to Food
  (`uncategorized` explicit state, user resolves before save).
- Transaction detail rail label falls back to `Other`, never `UPI`.
- Budget sheet no longer falls back to `cat_food`.
- No `accountId || acc_*` fallbacks in persistence paths (seed ids remain
  seed data only, never implicit assignment).

### Dates
- `CashflowGraph` UTC shortcuts (`toISOString().split('T')[0]`,
  `new Date('YYYY-MM-DD')`) replaced with local-date utils
  (`localDateISO`, `localDatePlusDays`, `parseLocalDate`).

### Scale
- `TransactionRepository.getTransactionsPaged` added: filtered SQL,
  `COUNT(*)` total, deterministic `ORDER BY timestamp DESC, id DESC`,
  bounded limit (≤500).

### Direction
- `directionReasoner` remains the single authority: actor evidence only,
  generic success → unknown + review confirmation, never auto-persisted.

### Housekeeping
- `*.apk` / `*.idsig` ignored; release APKs untracked (build artifacts,
  not source). README/ARCHITECTURE/manifest version references updated.

### Verification
- `npm run lint` (tsc), parser/OCR/direction/balance/validation suites.
- Forbidden-pattern rescan: no `|| 'UPI'`, `|| 'cat_food'`,
  `|| 'acc_*'`, UTC-date shortcuts in ledger paths.
