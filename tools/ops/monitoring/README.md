# SokoHai Cloud Monitoring & Alerting Templates (Hardening D2)

**Status:** Templates ready for operator import (NOT applied to production yet).

## Files in this directory
- `log_based_metrics.json` — 6 structured Cloud Logging metrics matching exact emitted payloads in `functions/`:
  - `sokohai_callable_errors` (`severity>=ERROR` with `jsonPayload.fn`)
  - `sokohai_rate_limit_hits` (`jsonPayload.metric="rate_limit_hit"` — emitted by `functions/audit-trail.js`)
  - `sokohai_client_errors` (`jsonPayload.metric="client_error"` — emitted by `functions/pilot-ops.js`)
  - `sokohai_finance_reconcile_discrepancy` (`jsonPayload.metric="finance_reconcile_discrepancy"` — emitted by `functions/finance-reconcile.js`)
  - `sokohai_finance_reconcile_clean` (`jsonPayload.metric="finance_reconcile_clean"` — emitted by `functions/finance-reconcile.js`)
  - `sokohai_pesapal_ipn_errors` (`pesapalipn` Cloud Run service 5xx/ERROR)
- `alert_policies.json` — 8 alerting policy definitions (3 P1 critical, 5 P2 warning/error), covering financial reconciliation discrepancies & missing heartbeat, PesaPal IPN errors, callable error spikes, rate-limit abuse spikes, browser client errors, Firestore rules denials, and high p95 latency (>5s).

## Existing Client Error Pipeline (Reused)
- Browser: `js/app/54-error-core.js` listens on `window.error` and `unhandledrejection`, caps client volume, redacts query strings/tokens, and sends `{ kind, message, source, line, page, viewportWidth, appVersion, userAgent }` to `clientErrorReport`.
- Server: `functions/pilot-ops.js` (`clientErrorReport`) scrubs emails/phones/tokens, enforces per-IP+UID rate limit (`client_error_limits`, 2h `ttlAt`), deduplicates into `client_errors` (30d `ttlAt`) with non-PII `isMobile` & `viewportBucket`, and emits structured `logger.warn('[skh_metric] client_error', ...)`.
- TTL cleanup: declarative `fieldOverrides` (`ttl: true` on `ttlAt`) configured in `firestore.indexes.json` for `rate_limits`, `client_error_limits`, and `client_errors`.

## Operator Runbook (Apply only after explicit approval)
1. Replace `PROJECT_ID_PLACEHOLDER` and `CHANNEL_ID_PLACEHOLDER` (email / Slack / PagerDuty channel).
2. Create each log-based metric in `gcloud logging metrics create`.
3. Create each alert policy in `gcloud alpha monitoring policies create --policy-from-file=...`.
4. Verify test log ingestion in staging before connecting P1 paging.
5. Check `adminMoneyWatch` callable to view live `system_jobs` heartbeats including `financeReconcile`.
