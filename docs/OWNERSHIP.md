# NYVESSA — Ownership Map (0.6.2)

Single owner per concern. If two places do the same job, that is a bug.

| Concern | Owner | Notes |
|---|---|---|
| Navigation (roots, stack, sheets, back) | `src/navigation/navigationStore.ts` + `routes.ts` | `activeTab` in `useAppStore` is a read-only mirror kept for legacy screens; nav store is the writer. |
| Boot lifecycle | `src/store/useBootStore.ts` | `BOOT → … → CORE_DATA_READY`, `idle/initializing/ready/error`. |
| Transaction querying | `src/store/useTransactionQueryStore.ts` over `TransactionRepository` | Cursor pages (`getTransactionsPage`), `searchTransactions`, `countTransactions`, `aggregateTransactions`. Canonical order `timestamp DESC, created_at DESC, id DESC`. One shared `buildFilterWhere` — listing/count/aggregate semantics identical. Search matches normalized + raw queries. `__injectTestDB` is a test-only seam (scripts only). |
| Transaction view state (search/sort/filter UI) | `src/store/useTransactionViewStore.ts` | Single filter owner; query store executes. |
| Analytics (period math) | `src/finance/*` (ledger, periodSummary, FinanceEngine, BudgetEngine) | Paise-first. UI never re-implements totals. `summarizePeriod` (pure, array) and `summarizePeriodScoped` (bounded reads) share one builder — bit-identical output. `PeriodAnalysisContext` for single-pass consumers. |
| Sheets | `SheetScaffold` (new) / `BottomSheet` (legacy, still dominant) | Tones: picker/form/confirm/review. Back registered via `useBackSurface`. Both restore focus to the opener on dismissal. |
| Dialogs | Native `confirm` for rare destructive acts | Sheets for selection/editing, routes for complex flows. |
| Toasts | `useToastStore` | |
| Review (OCR/share capture) | `useReviewStore` | `ReviewModal` is store-driven and renders wherever mounted. |
| Security (PIN/biometric/lock) | `src/security/*` + native Keystore | No secrets in `localStorage`. |
| Haptics | `src/native/haptics.ts` | No-op when unsupported. |
| Notifications | `src/domain/notifications/scheduler.ts` | One pending at a time; deep-links route via nav store. Persist-after-success; stale past-due pendings re-planned. |
| Backup / restore | `src/domain/backup/*` | Validate → preview → snapshot → single-transaction replace with in-txn pre-commit checks (`foreign_key_check`, counts, amount/orphan sanity) → verify → clear snapshot. Interrupted restores recover via safety-snapshot UI. |

## Routes

Roots: `home` (DashboardScreen) · `journal` (TransactionsScreen) · `capture` (CaptureScreen) · `insights` (InsightsScreen) · `vault` (SettingsScreen).

Secondary (all rendered by `SecondaryRouteView` in `App.tsx`):
`TransactionDetail` · `MoneyStory` · `MoneyTimeline` · `MonthlyReplay` ·
`FinancialHealth` · `AccountsHub` · `AccountDetail` · `BudgetDetail` ·
`ManualCompose` (stepped composer; replaces deleted `ManualAddModal`) ·
`OCRScanner` (embeds CaptureScreen) · `OCRReview` (embeds
store-driven `ReviewModal`) · `Search` · `Filter` (view-store filter sheet) ·
`PDFReport` (report modal) · `Profile` · `BackupRestore`
(embedded sheets as nested destinations) · `SettingsSection`
(`SettingsSections.tsx`: appearance/language/security/money/backup/
notifications/data/about — hub owns nothing but drill-down).
No declared-but-unrendered routes. Deleted: `ManualAddModal`,
`TransactionDetailModal`, `SplitBillSheet` (dup of `SplitBillModal`).

## Data rules

- Money: integer paise end-to-end; `parseRupeesToPaise` at boundaries.
- Unknown stays unknown: no phantom `UPI` / `cat_food` / account defaults.
- Transfers: net-neutral globally, leg-aware per account.
- Lists: cursor pagination + `VirtualList`; no full-table renders.
- No screen subscribes to the global full transaction array. Home/Insights/
  Story/Replay/Health/Accounts/Budgets/Settings use bounded repository reads
  (`getTransactions` range, `getTransactionsPage`, `aggregateTransactions`,
  `countTransactions`, `getPrePeriodAccountDeltas`) and re-fetch on
  `useTransactionStore.ledgerRevision`. Opening/closing balances stay
  history-correct via per-account pre-period SQL deltas. The only full-ledger
  readers are user-initiated backup/export and the store's own hydration.
