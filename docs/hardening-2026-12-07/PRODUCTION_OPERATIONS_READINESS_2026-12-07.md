# SokoHai Production Operations Readiness Report (2026-12-07)

**Scope:** Phase D (D1–D3) — Daily Financial Reconciliation, Cloud Monitoring & Alerting, Firestore Backup/PITR & Restore Drill  
**Status:** Implemented and verified **locally against Firebase Emulator**. **ZERO production infrastructure, schedules, buckets, PITR flags, or alerts modified.**

---

## 1. Daily Read-Only Financial Reconciliation (D1)

### Architecture (Single Source of Truth — Zero Duplication)
- **`functions/finance-reconcile.js`** holds the canonical read-only R1–R8 reconciliation engine:
  - **R1 / R2:** `users/{uid}.walletBalance === sum(wallet_ledger.amountTSh)` and non-negative (`BALANCE_MISMATCH`, `NEGATIVE_BALANCE`, `LEDGER_FOR_MISSING_USER`).
  - **R3 / R4 / R6:** `escrow_holds/order_*` release markers vs refund markers vs order status (`RELEASE_WITHOUT_MARKER`, `MARKER_WITHOUT_RELEASE`, `RELEASE_AND_REFUND`, `COMPLETED_NOT_RELEASED`).
  - **R5:** Paid orders without escrow holds (`PAID_WITHOUT_HOLD`) — skips explicitly unpaid offline service agreements (`paymentVerified === false && collectionName === 'services' && paymentStatus === 'unpaid'`).
  - **R7 / R8:** Wallet payment holds stuck in `'debited'` beyond `stuckMinutes` (default `60m`) or amount differing from ledger (`WALLET_PAYMENT_STUCK`, `WALLET_PAYMENT_AMOUNT`).
- **`tools/finance_reconcile.mjs`** now delegates directly to `functions/finance-reconcile.js` (`reconcile()`), eliminating any drift between CLI operator checks and the scheduled job.
- **`financeReconcileDaily`** exported from `functions/index.js`:
  - Schedule: `0 2 * * *` (`02:00 EAT` daily, `timeZone: 'Africa/Dar_es_Salaam'`, `region: 'europe-west1'`, `memory: '512MiB'`, `timeoutSeconds: 300`).
  - **Strict Financial Safety Invariant:** Read-only across `users`, `wallet_ledger`, `escrow_holds`, and `orders`. **Never** auto-adjusts a balance or releases/refunds funds.
  - Operational outputs written per run:
    1. `finance_reconcile_reports/{YYYY-MM-DD}` — deterministic daily report doc (counts, aggregate totals `totalWalletTSh`, `totalLedgerTSh`, `walletVsLedgerDiffTSh`, `activeEscrowTSh`, `byCode`, capped first 200 findings sample, `runCount`, `readOnly: true`). Protected by **admin read-only** Firestore rule (client writes denied even for admins).
    2. `system_jobs/financeReconcile` — heartbeat wired into `adminMoneyWatch` (`functions/pilot-ops.js`).
    3. `audit_events/finrec_{dateKey}_{status}_{findingsCount}` — deterministic append-style audit event (`category: 'financial'`).
    4. `notifications/finrec_{dateKey}_{adminUid}` — uses `.create()` so same-day retries **never** emit duplicate alert notifications to admins.
    5. Structured Cloud Logging payload: `[skh_metric] finance_reconcile_clean` (`INFO`) or `[skh_metric] finance_reconcile_discrepancy` (`ERROR`).

### Emulator Verification Evidence
- `tools/test_finance_reconcile_emulator.mjs`: **10 pass / 0 fail** (F1–F10: clean flows, read-only byte-identity proof, tampered balance, negative balance, release without marker, release+refund, paid without hold, completed not released, stuck/mismatched wallet payment, clean again).
- `tools/test_hardening_regression_emulator.mjs` (D1):
  - Clean dataset (`2026-12-06`): `status: 'clean'`, `findingsCount: 0`, `readOnly: true`.
  - Injected discrepancy (`users/{owner}.walletBalance = 50000` with `0` ledger rows, `2026-12-07`): detected `BALANCE_MISMATCH: 1`, `alertsCreated: 1`, **`walletBalance` verified still `50000` (zero auto-mutation)**.
  - Same-day re-run: `runCount: 2`, `alertsCreated: 0`, total admin alert docs in Firestore verified `=== 1` (strictly idempotent).
  - `system_jobs/financeReconcile` heartbeat updated with `lastStatus: 'discrepancies_found'`, `lastDateKey: '2026-12-07'`.
- `tools/test_triggers_schedules_emulator.mjs`: **20 pass / 0 fail** (verified `financeReconcileDaily` cron trigger & `europe-west1` region).
- `tools/test_pilot_ops_emulator.mjs`: **13 pass / 0 fail** (verified `adminMoneyWatch` integration).

---

## 2. Cloud Monitoring, Alerting & Client Error Reporting (D2)

### Reusable Structured Client Error Pipeline
- **`js/app/54-error-core.js`**: sends `viewportWidth: window.innerWidth` (non-PII integer) alongside `kind`, `message`, `source`, `line`, `page`, `appVersion`, `userAgent` to existing `clientErrorReport` callable.
- **`functions/pilot-ops.js`**:
  - Scrubs emails/phones/tokens before storage.
  - Classifies `isMobile` and `viewportBucket` (`xs_phone`, `sm_tablet`, etc.).
  - Enforces rate limits (`client_error_limits`, 2h `ttlAt` Timestamp) and deduplicates by fingerprint (`client_errors`, 30d `ttlAt` Timestamp).
  - Emits structured `logger.warn('[skh_metric] client_error', ...)`.
- **`firestore.indexes.json`**: declarative GCP TTL `fieldOverrides` (`ttl: true` on `ttlAt`) for `rate_limits`, `client_error_limits`, and `client_errors`.

### Ready-to-Import GCP Templates (`tools/ops/monitoring/`)
- `log_based_metrics.json` — **6** log-based metrics:
  1. `sokohai_callable_errors`
  2. `sokohai_rate_limit_hits`
  3. `sokohai_client_errors`
  4. `sokohai_finance_reconcile_discrepancy`
  5. `sokohai_finance_reconcile_clean`
  6. `sokohai_pesapal_ipn_errors`
- `alert_policies.json` — **8** alert policies (**3 P1 Critical, 5 P2 Error/Warning**):
  - P1: Daily Financial Reconciliation Discrepancy (`>= 1`)
  - P1: Daily Reconciliation Heartbeat Missing (`> 28h`)
  - P1: PesaPal IPN Webhook 5xx / Error Spike (`>= 3` in 10m)
  - P2: Cloud Functions Callable Error Spike (`>= 10` in 5m)
  - P2: Rate-Limit Abuse Spike (`>= 25` in 10m)
  - P2: Browser Client Error Spike (`>= 20` in 10m)
  - P2: Firestore Rules Denial Spike (`>= 50` in 10m)
  - P2: Cloud Run High p95 Latency (`> 5000ms` for 10m)
- `README.md` — concise operator import runbook using `PROJECT_ID_PLACEHOLDER` / `CHANNEL_ID_PLACEHOLDER` (no credentials).

---

## 3. Firestore Backup, PITR Plan & Restore Drill (D3)

### Recommended Production Targets
- **RPO:** `<= 1 minute` (via Firestore Point-in-Time Recovery, 7-day rolling window)
- **RTO:** `<= 60 minutes` (staging restore + automated count/SHA-256 + `finance_reconcile.mjs` validation prior to cutover)
- **Schedules (`tools/ops/backup-plan.sh`):**
  - PITR enabled on `(default)` database
  - Daily managed backup schedule (retention: `1w` / 7 days)
  - Weekly managed backup schedule (Sunday, retention: `14w` / 98 days)
  - Region-pinned GCS bucket `gs://sokonet-3b847-firestore-backups` (`europe-west1`, uniform bucket-level access, public-access prevention, versioning enabled) for pre-migration manual logical exports
  - Least-privilege separation: automated backup writer SA separate from human-approved restore operator SA; restore **always** targets a new/staging database first (`restore-drill-YYYYMMDD`).
- **Dry-run verification:** `bash tools/ops/backup-plan.sh` executes in read-only dry-run mode by default and refuses to run any `gcloud` mutating command unless `--production-approved` is explicitly supplied.

### Emulator Backup / Restore Drill Results (`tools/test_backup_restore_drill_emulator.mjs`)

| Step | Check | Result | Notes |
|---|---|---:|---|
| **D1** | Run real price-drop money journey (`8/0`) + typed values (Timestamp/GeoPoint/Bytes/arrays) | **PASS** | Real emulator state created |
| **D2** | Financial reconciliation clean before backup | **PASS** | `0` discrepancies |
| **D3** | Export snapshot → wipe emulator DB empty → restore from export | **PASS** | Uses existing `tools/firestore_backup.mjs` |
| **D4** | Restored DB identical (`SHA-256` across every document) + books still reconcile | **PASS** | **Bit-for-bit document fidelity confirmed** |
| **D5a** | Roll back `firestore.rules` to historical commit `ac22ddc` | **FAIL (BLOCKED — shallow clone)** | `fatal: invalid object name 'ac22ddc'` — shallow Git clone lacks older commit object |
| **D5b** | Roll forward to current hardened `firestore.rules` — Oct-30 attacks refused, legit flows pass | **PASS** | Current rules validated |

> **Honest Status:** **Emulator logical backup/restore is VERIFIED (`D1–D4 PASS`).** Production PITR & managed Cloud Firestore backup schedules are **NOT YET VERIFIED** (blocked by no live GCP credentials / production-modification prohibition) and remain pending operator execution + a real staging restore drill before claiming production backup verification.

---

## 4. Approval-Gated Production Go-Live Checklist

Execute **only** after explicit owner approval and staging verification:
1. Deploy `firestore.indexes.json` (`72` composite indexes + `7` TTL `fieldOverrides`) and wait for all indexes to reach `READY`.
2. Run `node tools/backfill_matching_indexes.mjs --dry-run` on production snapshot; after reviewing report, execute live backfill (with `--strip-pii` after confirming backups).
3. Deploy `firestore.rules` (`168.8 KB`, verified rules tests pass) and Cloud Functions (`167` callables, `9` schedules incl. `financeReconcileDaily`, `17` triggers, `2` HTTP, `europe-west1`).
4. Deploy `dist/` built with `SKH_BUNDLE=1 node tools/build_dist.mjs --minify --check` (with staged `Content-Security-Policy-Report-Only` — monitor reports before enforcing).
5. Enable Firestore PITR + daily/weekly backup schedules via `tools/ops/backup-plan.sh sokonet-3b847 --production-approved`, then run a **real staging restore drill** and verify with `tools/finance_reconcile.mjs`.
6. Import `tools/ops/monitoring/log_based_metrics.json` and `alert_policies.json` linked to active P1 notification channels.
7. Enable runtime production flags in order (`functions/env.template.txt`): `APP_CHECK_ENFORCE=true` (after `>99%` valid token telemetry) → `SKH_PUSH_ENABLED=1` (with VAPID key) → `PESAPAL_ALLOW_LIVE=true` (only with verified live PesaPal credentials & IPN test).
