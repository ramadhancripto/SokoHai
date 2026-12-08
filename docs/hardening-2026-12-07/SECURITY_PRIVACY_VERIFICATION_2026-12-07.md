# SokoHai Security & Privacy Verification Report (2026-12-07)

**Scope:** Phase A (A1–A6) & Security Rules / Authorization / Financial Integrity Regression  
**Environment:** Local Firebase Auth (`:9099`) & Firestore (`:8085`) Emulators (`demo-sokohai`) — **zero production access or mutation**

---

## 1. Contact PII Protection & Private Subcollections (A1)

### Controls Implemented
- `firestore.rules` defines `listingContactKeys()` blocking 14 direct-contact keys (`phone`, `phoneNumber`, `tel`, `telephone`, `mobile`, `contact`, `contactPhone`, `contactEmail`, `email`, `whatsapp`, `whatsappNumber`, `driverPhone`, `ownerPhone`, `businessPhone`) on client **create** for:
  - `services/{id}`
  - `drivers/{id}`
  - `transport_profiles/{id}`
  - `logistics_companies/{id}`
- On **update**, `noNewContactKeys()` prevents adding or modifying any contact key while permitting owners of legacy pre-hardening documents to edit unrelated fields or strip legacy contact fields cleanly.
- Dedicated `/{collection}/{id}/private/contact` subcollections (`<= 12` keys) restrict read/write strictly to the **listing owner or verified admin**.
- `js/app/08-app-state.js` (`submitDelivery`) writes `delPhone` solely to `drivers/{id}/private/contact` and drops public `contact` from `drivers/{id}`.
- `tools/backfill_matching_indexes.mjs` includes safe `--dry-run` (default) detection of legacy public PII and optional `--strip-pii` migration to `private/contact` (refuses production without `--production-approved`).

### Emulator Verification Evidence
- `test_hardening_regression_emulator.mjs`:
  - `services`, `drivers`, `transport_profiles`, `logistics_companies` creates with `phone`/`contact`/`whatsapp`/`email` → **all HTTP 403 DENIED**.
  - Clean public `services` & `drivers` creates → **HTTP 200 ALLOWED**.
  - Owner write & read of `drivers/{id}/private/contact` → **HTTP 200 ALLOWED**.
  - Admin read of `drivers/{id}/private/contact` → **HTTP 200 ALLOWED**.
  - Other authenticated user read of `drivers/{id}/private/contact` → **HTTP 403 DENIED**.
  - Unauthenticated read of `drivers/{id}/private/contact` → **HTTP 403 DENIED**.
  - Legacy `drivers/{id}` with pre-existing `contact`: adding new `phone` → **HTTP 403 DENIED**; updating `name` → **HTTP 200 ALLOWED**.
- `tools/backfill_matching_indexes.mjs --dry-run` against emulator dataset: scanned `272` drivers (`piiFound: 1` accurately flagged legacy doc) & `267` services (`piiFound: 0`).

---

## 2. Schema Hardening & Firestore Rules Size Guard (A2)

- `validService(data)` enforces:
  - `data.keys().size() <= 75`
  - `data.title is string && data.title.trim().size() >= 2 && data.title.size() <= 140` *(trimmed whitespace check caught and fixed during emulator testing!)*
  - `data.price is number && data.price > 0`
  - Bounded optional strings (`description <= 4000`, `location <= 240`, `category <= 120`, `image <= 2000`, `activeRegions <= 35`)
  - Strict enum allowlists for `pricingModel` and `availabilityStatus`
- Shared `validTransportProvider()` helper consolidates transport listing validation without breaking legacy minimal `{ userId, name }` records (`test_repair_rules.mjs`: `140/0 PASS`).
- `finance_reconcile_reports/{id}` locked strictly to **admin read-only** (anon `403`, regular user `403`, admin client write `403`, admin read `200`).
- **Rules Size Guard (`tools/test_firestore_rules_size.mjs`):**
  - Pre-hardening baseline: `167,714 B` (`64.0%` of `262,144 B`)
  - Post-hardening actual: **`172,847 B` (`168.8 KB`, `65.9%` of `256 KB` hard limit, `2,728` lines)** — `6/6 PASS` (87.2 KB headroom below Firebase hard limit, 51.2 KB below 220 KB warning threshold).
  - Non-blocking compiler warnings logged by emulator on 3 pre-existing unused helper functions (`noNewPrivateKeys`, `launchUpdateOk`, `rideReleaseDriverOk`) — left documented rather than broadly refactoring legacy rules; zero compilation errors (`HTTP 200`).

---

## 3. Abuse Rate Limiting, Audit Trail & TTL Hygiene (A4)

| Bucket | Callable | Cap | Window | Key Scope |
|---|---|---|---|---|
| `delivery_request` | `deliverySubmitRequest` | `10` | `1 hour` | per `uid` |
| `delivery_remind_ride` | `deliveryRemindProviders` | `3` | `1 hour` | per `uid \| rideId` |
| `delivery_remind_user` | `deliveryRemindProviders` | `15` | `1 hour` | per `uid` (blocks rideId rotation) |
| `delivery_quote` | `deliverySubmitQuote` | `30` | `1 hour` | per `uid` |
| `delivery_select` | `deliverySelectQuote` | `20` | `1 hour` | per `uid` |
| `service_request` | `serviceSubmitRequest` | `10` | `1 hour` | per `uid` |
| `service_offer` | `serviceSubmitOffer` | `30` | `1 hour` | per `uid` |
| `service_select` | `serviceSelectOffer` | `20` | `1 hour` | per `uid` |

- `rate_limits` documents write **both** ISO `expiresAt` (backwards-compatible) and native Firestore `Timestamp` `ttlAt`. UIDs in `rate_limits` doc IDs are hashed (no raw UID in doc ID).
- Verified in emulator: 11th `serviceSubmitRequest` within 1 hour threw `resource-exhausted` (`RATE_LIMITED`), emitted structured log `{"metric":"rate_limit_hit","bucket":"service_request","fn":"serviceSubmitRequest","count":11,"max":10,"severity":"WARNING"}`, and persisted native `Timestamp` `ttlAt`.
- `clientErrorReport` verified: scrubs emails (`secret@example.tz` removed) and phones, writes `isMobile: true`, `viewportBucket: 'xs_phone'`, and native `Timestamp` `ttlAt` (30d on `client_errors`, 2h on `client_error_limits`).
- Declarative TTL `fieldOverrides` (`ttl: true` on `ttlAt`) added in `firestore.indexes.json` (`7` total overrides: existing 4 + `rate_limits`, `client_error_limits`, `client_errors`).
- **Note on `SKH_RATE_LIMITS=off`:** In `functions/audit-trail.js`, `SKH_RATE_LIMITS=off` is honored **only** when `FIRESTORE_EMULATOR_HOST` is set (production always enforces). Without it, high-frequency unit tests (`test_phase1_security`, `test_phase2_security`) accurately hit `financial` (`10/min`); with `SKH_RATE_LIMITS=off` in emulator they pass `57/0` and `41/0`.

---

## 4. Staged CSP-Report-Only & XSS Hardening (A5)

- Added `Content-Security-Policy-Report-Only` (699 chars) in **both** `netlify.toml` and `firebase.json` — **zero premature enforcing `Content-Security-Policy`**.
- **Static Baseline (`node tools/audit_xss_csp.mjs`):**
  - `index.html` inline `on*=` attributes: **`441`** (`327 onclick`, `52 onload`, `27 onchange`, `19 oninput`, `8 onkeydown`, `7 onsubmit`, `1 onblur`)
  - `index.html` inline `<script>` blocks: **`5`**
  - `js/app/*.js` `.innerHTML` assignments: **`1,181`** across `103/135` files (`45` single-line template heuristic flags)
  - `js/app/135-transport-services-flow.js`: replaced inline `onclick` calls inside rendered Transport & Services cards with a single delegated `data-skh-ts-action` click listener; verified all dynamic fields pass through `esc()` / `pill()` / `Number()`.
- **Empirical Live Playwright CSP-Report-Only Capture:**
  - Served `/` with the exact `Content-Security-Policy-Report-Only` header from `netlify.toml`.
  - Observed **`501` report-only console violations** on initial load (predominantly `Executing inline event handler violates 'script-src ...'`) and **`0` blocked app actions**.
  - **Conclusion:** Confirms our staged strategy — migrating the remaining `441` legacy inline `on*=` handlers in `html/*.html` + `5` inline `<script>` blocks (and verifying telemetry across staging traffic) is a hard prerequisite before switching to enforcing CSP.

---

## 5. Production Environment & App Check Safety Defaults (A6)

Verified in `functions/env.template.txt`:
- `APP_CHECK_ENFORCE=false` (local/staging safe default; staged checklist documents enabling only after reCAPTCHA Enterprise valid token rate `> 99%`).
- `PESAPAL_ALLOW_LIVE=false` (prevents accidental live payment charges in local/staging).
- `SKH_PUSH_ENABLED=0` (prevents unintended live FCM sends without VAPID approval).
- Live secrets/credentials: **none exposed, none invented, none accessed**.

---

## 6. Security Test Suite Tally (Emulator & Static)

| Suite | Result | Notes |
|---|---|---|
| `test_firestore_rules_size.mjs` | **6 pass / 0 fail** | `168.8 KB / 256 KB` (`65.9%`) |
| `audit_xss_csp.mjs` | **PASS** | `CSP-Report-Only: netlify=true firebase=true enforcing=false` |
| `test_hardening_regression_emulator.mjs` | **13 pass / 0 fail** | A1 PII, A2 `validService`, A3 >260, A4 rate-limit/TTL, B4, B7, B8, D1 |
| `test_phase1_security.mjs` (`SKH_RATE_LIMITS=off`) | **57 pass / 0 fail** | R1 walletAdjust, R2 escrowRelease, R4 SokoPay, R5 deliveryComplete |
| `test_phase2_security.mjs` (`SKH_RATE_LIMITS=off`) | **41 pass / 0 fail** | Dispute payouts, delivery token verification brute-force cap |
| `test_phase3_security.mjs` | **34 pass / 0 fail** | Phase 3 authorization & boundary checks |
| `test_security_oct30_regression_emulator.mjs` | **25 pass / 0 fail** | Oct-30 attack vectors denied |
| `test_c1_exposure_local.mjs` | **39 pass / 0 fail** | Public/private exposure matrix |
| `test_repair_rules.mjs` | **140 pass / 0 fail** | Full Firestore rules contract |
| `test_ride_privacy_rules.mjs` | **52 pass / 0 fail** | Ride & contact subcollection privacy |
| `test_listing_trust_rules.mjs` | **17 pass / 0 fail** | Listing trust & verified badges |
| `test_admin_authz_matrix_emulator.mjs` | **13 pass / 0 fail** | Admin callable RBAC matrix |
| `test_audit_rate_limits_emulator.mjs` | **12 pass / 0 fail** | Unified audit trail & rate limits |
| `test_sokohuru_launch_gates_emulator.mjs` | **19 pass / 0 fail** | Launch scope gates across 167 callables |
| `test_server_error_contract_emulator.mjs` | **15 pass / 0 fail** | Structured error sanitization |
| `test_order_wallet_pay.mjs` | **8 pass / 0 fail** | Atomic wallet → escrow payment |
| `test_dispute_refund_lifecycle.mjs` | **7 pass / 0 fail** | Atomic dispute refund lifecycle |
| `test_netlify_headers.mjs` | **PASS** | Part of `npm test` (`131/131`) |
| `test_firebase_env.mjs` | **PASS** | Part of `npm test` (`131/131`) |
| **Total dedicated security assertions above** | **498 pass / 0 fail** | Zero mocked DB substitutions |
