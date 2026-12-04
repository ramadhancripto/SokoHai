# SOKOHAI — BACKEND INDEPENDENCE & FIREBASE BLAZE PLAN ELIMINATION FEASIBILITY ASSESSMENT

**Date:** 2026-11-30 (read-only audit; no code changes, no migrations, no hosted-resource changes)
**Repository audited:** `/home/user/SokoHai`, branch `remediation/master-completion-20261129`, HEAD `d3fe364e9e2a19e55469e09322d1f56476664761`, tracked tree clean at audit time.
**Authority:** local working directory treated as authoritative (not GitHub).

**Status legend used throughout:**
- ✅ **Verified** — inspected directly in this repository/audit with captured output.
- ◐ **Partially implemented** — exists but incomplete, gated, or not proven end-to-end here.
- ◇ **Proposed / estimated** — recommendation or estimate, not an implementation.
- ❓ **Unknown / unverified** — could not be determined from the local repository.

---

## 1. Executive summary

SokoHai **can** eliminate Firebase Cloud Functions and the Blaze plan, and **can** run on its own Node.js backend + PostgreSQL on owned VPS infrastructure — but the dominant cost is **not** Cloud Functions. It is the **direct client↔Firestore data plane**: ~2,500 Firebase data-API call sites across 80 of 152 frontend modules, plus ~180 Firestore collections, ~2,900 lines of `firestore.rules`, and 58 composite indexes. Cloud Functions (134 exports, 17,870 LOC) are the *smaller*, more portable half — the repository already proves this with `functions/local-server.js` (1,446 lines), which runs the **same functions without Cloud Functions billing** over the Firebase callable protocol.

Key findings:

1. **The frontend is NOT React** (contrary to the brief). It is a vanilla-JS ES-module SPA: `package.json` self-describes as *"SokoHai static frontend (ES modules)… backend lives in functions/"*, no React package is installed (root deps: `acorn`, `firebase`, `firebase-tools` in the lockfile; dev: `jsdom`, `playwright`), and no React APIs are used (only native `document.createElement`).
2. **Blaze is required only because Cloud Functions exist.** Verified Firebase usage: Cloud Functions (Blaze-only), Firestore (free tier: 50k reads / 20k writes per day, 1 GiB), Auth (free to 50k MAU), Hosting (free tier), FCM push (free), App Check (free). **Firebase Cloud Storage is not used at all** (media = Cloudinary, signed uploads), so the Feb-2026 Blaze-only Storage change does not apply.
3. **An interim path already exists in the repo:** `functions/local-server.js` runs all callables + HTTPS + schedules *outside* Cloud Functions ("Cloud Functions bila Cloud Billing", header lines 1–15) — dropping Blaze for *compute* while still using Firestore/Auth on the Spark plan. This is **not** full independence (data/auth remain Google-hosted, subject to free-tier quotas).
4. **Recommended target architecture: Option B — custom Node.js + PostgreSQL + VPS**, because the business logic is already Node (`functions/*.js`, 17,870 LOC), an HTTP adapter already exists (`local-server.js`), and the callable client has a built-in redirect point (`skh.wrapCallable` → `skh.functionsBaseUrl`, `js/app/00-bootstrap.js:351`).
5. **Effort is dominated by the client data layer** (80 files calling Firestore directly, incl. chat message writes and 16 client-side transactions) and by porting `firestore.rules` semantics into API authorization. Honest estimate: **◇6–18 person-months** for full independence with phased cutover (Section 12), while Firebase stays live until each replacement is proven.
6. **Infrastructure cost of self-hosting is small** (◇≈ US$12–25/month, ≈ TSh 32,000–66,000/month at 1 USD ≈ 2,650 TSh) compared with the engineering effort. At pilot scale the current Firebase bill is likely ≈ US$0–20/month anyway (free quotas + Functions' 2M free invocations); the business case for independence is **control and vendor-risk**, not immediate savings.

**Bottom line:** Feasible. Retain React? — N/A (not used); retain Netlify? — yes. Own PostgreSQL + backend? — yes, with a multi-phase strangler migration. Best option: **Node.js (Option B)**, with self-hosted Supabase considered only as a *component supplier* (Auth/Realtime) if build-vs-buy later favors it — not as the default.

---

## 2. Verified current architecture

| Layer | Verified finding | Evidence |
|---|---|---|
| Frontend framework | **Vanilla JS ES modules — NOT React** | `package.json` `"name": "sokohai-static"`, description; `js/` + `js/app/` = 152 modules; `index.html` 420,949 bytes; no `node_modules/react` in `package-lock.json`; no React API usage |
| Frontend build | Python HTML assembler + minifier + SEO builder | `tools/build_html.py` (byte-exact contract), `tools/build_dist.mjs --minify --check`, `tools/build_seo.mjs` |
| Frontend hosting | **Netlify** (primary per config); Firebase Hosting also configured | `netlify.toml` (build command, `publish = "dist"`, security headers incl. HSTS); `firebase.json` → `"hosting": {"public": "dist"}`; deploy docs `HANDOVER.md:100-102` (`firebase deploy --only functions/rules/hosting`) |
| Canonical domain | `https://sokohai.com` | `tools/test_canonical_domain.mjs:10,34,38`; DNS A record = `75.2.60.5` |
| Serving host of sokohai.com | ❓ Not verifiable from sandbox (Netlify vs Firebase Hosting both configured; A-record IP not conclusively attributable here) | — |
| Database | **Cloud Firestore** (project `sokonet-3b847`, `.firebaserc`) | `firebase.json` rules/indexes; ~180 top-level collections in `firestore.rules`; 58 composite indexes (`firestore.indexes.json`) |
| Auth | **Firebase Authentication** — email/password, Google popup, reset, e-mail verification, custom tokens | `js/app/00-bootstrap.js:8`, `js/app/08-app-state.js:199,235`, `js/admin/portal.js:165` |
| Roles/authorization | Custom claims (`superAdmin` etc.) + document-level rules | `functions/admin-authority.js:99` (`setCustomUserClaims`); `firestore.rules:22-36` (`isAdmin()` reads `request.auth.token.superAdmin`) |
| Backend compute | **Firebase Cloud Functions**, Node 22, region `europe-west1` | `firebase.json` `"functions"` block; `functions/package.json` engines `node: 22` |
| Function inventory | **134 exports**; ≈17,870 LOC across `functions/*.js` | `grep -c '^exports\.' functions/index.js` → 134; `wc -l functions/*.js` |
| Triggers | 7 `onDocumentWritten`, 5 `onDocumentCreated`, 2 `onDocumentUpdated`, 5 `onRequest` | `functions/audit-triggers.js`, `inventory-reservation.js`, `push.js`, `search-index.js`, `system-audit.js`, `user-cards.js`, `index.js` (pesapalIpn:2072, sitemapXml:4417) |
| Scheduled jobs | ≈8–9 (`every 5/10/15/60 minutes`, hourly), tz `Africa/Dar_es_Salaam` | `ads-delivery.js:735`, `commerce-modes.js:598`, `group-buy.js:249`, `inventory-reservation.js:349`, `routing.js:209`, `index.js:2153,2205,2219` |
| Launch gating | 47 callables + 5 schedules wrapped by fail-safe gates | `functions/launch-gates.js:95-122` (verified in remediation wave 2, tests 25/25) |
| Realtime | **Firestore listeners** (62 `onSnapshot` sites) + **WebRTC P2P** (calls, live video) with Firestore signaling | `js/` grep; `js/app/105-calls.js`, `js/app/125-live-video.js`; signaling collections `rtc`, `negotiations` in `firestore.rules`; `negotiationSendOffer` in `functions/index.js` |
| Payments | **PesaPal** (env-gated; not live) — checkout, IPN (HTTP), single-use settlement, reconcile sweep | `functions/index.js:52-111` (`PAYMENTS_NOT_CONFIGURED` guards), `:447` settle, `:1872` checkout, `:2072` IPN (`onRequest`), `:2152` reconcile; `functions/setup-status.js:21-24` |
| Wallet/escrow | Server-authoritative callables + immutable ledger; rules deny client writes | `functions/index.js` `walletAdjust:765`, `escrowRelease:1170`, `orderWalletPay:1755`; `firestore.rules:1782` (`wallet_ledger`), `:1998` (`escrow_holds` → `allow write: if false`) |
| Media | **Cloudinary** signed uploads (SHA-1 signature) — no Firebase Storage anywhere | `functions/upload-signing.js:63`, `functions/stories.js:25`, `functions/verification.js:73`; grep for `firebase/storage` → none |
| Push | **FCM web push** (dynamic `firebase-messaging.js` + Firebase VAPID) → server `sendEachForMulticast` | `js/app/126-push.js:8,40`, `functions/push.js:142`; token registration server-only (`push_tokens` write:false in rules) |
| App Check | ReCaptcha Enterprise, per-env site key, `APP_CHECK_ENFORCE` gate | `js/app/00-bootstrap.js:716-726`; `functions/setup-status.js:29` |
| Rate limiting | Server-side audit rate limits; `SKH_RATE_LIMITS=off` honored **only** with emulator | `functions/audit-trail.js:50` |
| Local/offline dev | Full emulator suite + **`functions/local-server.js`** (runs all functions without Cloud Billing, serves frontend) | `firebase.json` emulators; `local-server.js:1-15` (header), 1,446 LOC |
| CI | GitHub Actions: npm-test, emulator, e2e (scheduled), no deploy step | `.github/workflows/ci.yml` |
| Secrets | Env-only (dotenv in functions); no service-account keys in repo (deploy ignore lists) | `firebase.json` functions.ignore (service-account patterns); `functions/setup-status.js` env checklist |

**Architecture as it actually runs:**

```
Browser (vanilla ES modules, index.html + js/*)
 ├─ Firebase JS SDK v10.8.1 (CDN) ──► Firebase Auth          (identity, claims)
 │        │                            Firestore (≈180 collections, direct reads/writes
 │        │                            + onSnapshot realtime, enforced by firestore.rules)
 │        └─ skh.wrapCallable / callFunction ──► Cloud Functions (134 exports, europe-west1)
 │                                               ├─ callables (wallet, escrow, PesaPal, orders, admin…)
 │                                               ├─ onRequest (pesapalIpn, sitemapXml)
 │                                               ├─ Firestore triggers (audit, search index,
 │                                               │   inventory reservation, push fan-out, user cards)
 │                                               └─ ~9 schedules (sweeps, reconcile, stats)
 ├─ WebRTC P2P (calls, live video) — signaling via Firestore docs
 ├─ Cloudinary (signed uploads)  ◄── third-party, independent of Firebase
 └─ PesaPal (checkout/IPN)       ◄── third-party, independent of Firebase
Netlify (dist/ build)  +  Firebase Hosting (dist/, also configured)
```

---

## 3. Complete Firebase dependency inventory

### 3.1 Client-side (browser)

| Dependency | File / module | What it does | Essential? | Blaze? | Replaceable? | Migration effort |
|---|---|---|---|---|---|---|
| `firebase-app`, `firebase-auth` (CDN v10.8.1) | `js/app/00-bootstrap.js:8` | App init, email/password, Google, reset/verify, custom token, emulator wiring (`:736-737`) | Yes (as-is) | No (Auth free ≤50k MAU) | Yes — own session/JWT auth | ◐ Medium (auth UX flows already abstracted behind `skh.*`) |
| `firebase-firestore` (CDN) | `js/app/00-bootstrap.js:9` | Exposes `skh.collection/doc/query/where/getDocs/onSnapshot/updateDoc/addDoc/setDoc/runTransaction/writeBatch/…` used by **80 files**, ≈2,500 call sites (423 `collection`, 400 `doc`, 285 `query`, 284 `where`, 266 `getDocs`, 247 `getDoc`, 243 `updateDoc`, 135 `addDoc`, 81 `setDoc`, 62 `onSnapshot`, 16 client transactions) | Yes (as-is) | No (free tier; Blaze only if quota exceeded) | **Yes — but this is the single largest migration surface** | ◎ Very large (see §5.3, §12) |
| `firebase-functions` (CDN) | `js/app/00-bootstrap.js` | `httpsCallable` / `httpsCallableFromURL` wrappers | Yes | **Yes (server side)** | Yes — any HTTP API | ◇ Small: `skh.wrapCallable` (`00-bootstrap.js:351`) already supports a **custom base URL** (`skh.functionsBaseUrl` + `httpsCallableFromURL`) — the client choke point for callables (67 distinct names used browser-side: 90 `wrapCallable`, 17 `callFunction`, 8 `httpsCallable` sites) |
| `firebase-app-check` (CDN) | `js/app/00-bootstrap.js:11,716-726` | ReCaptcha Enterprise attestation; `X-Firebase-AppCheck` header | Hardening (gated by `APP_CHECK_ENFORCE`) | No | Drop with Functions (replaced by API gateway auth/rate limits) | ◇ Small at cutover |
| `firebase-messaging` (dynamic import) | `js/app/126-push.js:8,26-40` | FCM token + web push subscription (Firebase VAPID `window.SKH_FCM_VAPID`) | Optional feature (button disabled without it) | No (FCM free) | Yes — standard Web Push with own VAPID keys | ◐ Medium (service worker already exists; `push_tokens` server registration via `pushRegisterToken`) |

**Not used client-side (verified by grep):** `firebase/database` (RTDB), `firebase/storage`, `firebase/analytics`, `firebase/crashlytics`, `firebase/performance`.

### 3.2 Server-side (Cloud Functions)

| Dependency | Files | What it does | Essential? | Blaze? | Replaceable? | Migration effort |
|---|---|---|---|---|---|---|
| `firebase-functions` (v5) | all of `functions/*.js` | `onCall`, `onSchedule`, `onRequest`, `onDocument*` triggers | Yes on GCP | **Yes — Cloud Functions is Blaze-only** | Yes — HTTP handlers + cron + CDC | ◐ Medium: logic is mostly plain Node; transport shim already exists (`local-server.js` implements the callable protocol `POST /__fn/<name>`) |
| `firebase-admin` (v12) | 30 files | Firestore data access: ≈100 `runTransaction`/`batch` sites, auth verification (`requireAuth`), custom claims | Yes on GCP | No (admin SDK is a client library) | Yes — swap to `pg` driver/ORM; **data-access layer is the work** | ◎ Large (every query/transaction must be re-expressed in SQL) |
| Firestore triggers (`onDocumentCreated/Updated/Written`) | `audit-triggers.js` (wallet_ledger, escrow_holds, orders, support_requests, messages), `inventory-reservation.js` (orders ±), `push.js` (notifications), `search-index.js` (per-collection index writes), `system-audit.js` (announcements, adminMedia, system, generic), `user-cards.js` (users) | Audit rows, inventory release/reserve, push fan-out, search tokens, admin audit, user-card sync | Yes | **Yes** (functions) | Yes — outbox/CDC table + worker, or synchronous hooks in API | ◐ Medium (map each trigger to an explicit post-commit hook) |
| Scheduled functions | `ads-delivery.js:735` (60m), `commerce-modes.js:598` (15m), `group-buy.js:249` (15m), `inventory-reservation.js:349` (5m), `routing.js:209` (5m), `index.js:2153` (10m, PesaPal reconcile), `:2205` (hourly stats), `:2219` (5m system jobs), delivery sweep (60m) | Auction/price-drop/group-buy expiry, reservation release, offer expiry, payment reconcile, stats | Yes | **Yes** (Cloud Scheduler/Pub/Sub behind functions) | Yes — system cron / worker queue on VPS | ◇ Small–medium |
| HTTP functions (`onRequest`) | `index.js:2072` `pesapalIpn` (payment IPN webhook), `:4417` `sitemapXml` | Public webhook + SEO endpoint | Yes (IPN) | **Yes** | Yes — plain HTTP routes on own server | ◇ Small (keep PesaPal; just re-point IPN URL) |
| Launch gates | `launch-gates.js` | Fail-safe feature gating wrapping 47 callables + 5 schedules | Yes (safety) | via functions | Portable as middleware | ◇ Small |

### 3.3 Data, rules, indexes

| Item | Verified scale | Notes |
|---|---|---|
| `firestore.rules` | 165,419 bytes (≈2,900 lines) | The **entire authorization model**: ownership, roles, money-path denials (`escrow_holds` write:false), moderation, launch gates, rate-limit helpers. Must be re-implemented as API middleware (or Supabase RLS). |
| Collections (top-level, from rules) | ≈180 — incl. `users`, `products`, `services`, `orders`, `wallet_ledger`, `escrow_holds`, `sokopay_*`, `conversations` (+`messages` subcol), `notifications`, `push_tokens`, `negotiations`, `rtc`, `live_sessions`, `groupOrders`, `price_drop_*`, `adDelivery*`, `disputes`, `withdrawal_requests`, `system`, `system_jobs`, `rate_limits`, `admin_audit_log`, … | Full list obtainable via `grep -oE 'match /[a-zA-Z0-9_-]+/\{' firestore.rules` |
| Composite indexes | 58 (`firestore.indexes.json`) | Each maps to a PostgreSQL index or lateral/CTE query pattern |
| Subcollections | `conversations/{id}/messages`, `products/{pid}/bids`, `dashboard_hidden/{uid}/entries` | Natural JOIN/child-table candidates |
| Client transactions | 16 sites (e.g. `js/app/30-seller-products.js:905,997,1030`) | Client-side atomicity must become server-side API transactions |

### 3.4 Explicitly independent of Firebase (keep as-is)

- **Cloudinary** signed uploads — `functions/upload-signing.js` (7 files reference it).
- **PesaPal** payments — checkout/IPN/settle/reconcile are HTTP+env-based (`index.js:52-111`); works from any server.
- **Netlify** frontend hosting (or any static host) — builds `dist/` (`netlify.toml`).
- **WebRTC** media planes (calls/live) — P2P; only *signaling* is Firestore-bound.

---

## 4. Blaze billing dependency assessment

Pricing facts verified against multiple 2026 sources (Magora Firebase pricing 2026; Butterbase Firebase pricing 2026; Superapp.dev Nov 2026; procurementvms Firebase pricing guide) — see Appendix B:

| Firebase product | Plan requirement (2026) | SokoHai uses it? | Implication |
|---|---|---|---|
| **Cloud Functions** | **Blaze only** (Spark has no Functions) | **Yes — the reason Blaze exists here** | Eliminating Functions removes the Blaze requirement |
| Cloud Scheduler / Pub/Sub (used via functions) | Blaze | Yes (≈9 schedules) | Goes away with Functions |
| **Cloud Storage for Firebase** | **Blaze only since 2026-02-03** (default buckets included) | **No — zero references; media is Cloudinary** | Irrelevant to SokoHai |
| Firestore | Spark free: 50k reads/day, 20k writes/day, 20k deletes/day, 1 GiB stored, 10 GiB egress/mo | Yes (both planes) | Free tier *possible* at small scale; daily-reset quotas make spikes billable on Blaze. **Data must eventually leave Firestore for full independence anyway** |
| Authentication | Free ≤ 50k MAU (then from $0.0055/MAU); phone auth per-SMS (Blaze) | Yes (email/Google; **no phone auth found**) | Free tier adequate for pilot |
| Hosting | Free: 10 GB stored, 360 MB/day transfer | Configured (`firebase.json` hosting) | Free tier; primary host appears to be Netlify anyway |
| Cloud Messaging (FCM) | Free | Yes (push via FCM) | Free but Firebase-bound; standard Web Push is an alternative |
| App Check / Analytics / Crashlytics | Free | App Check yes | No billing impact |
| Emulators / local-server | Free | Yes (dev) | — |

**Direct answer:** *Blaze is required exclusively by Cloud Functions (and their Scheduler/Pub/Sub usage) in this codebase.* Firestore, Auth, Hosting and FCM can all run on Spark within free quotas at pilot scale — with the caveat that Firestore's **daily** quotas (50k reads/20k writes) are easy for a marketplace with images/feed traffic to exceed, and there is no hard spend cap on Firestore/Storage (spend caps introduced Sept 2026 cover AI/App Hosting/Functions/Extensions only).

**Verified interim lever (not implemented):** `functions/local-server.js` already runs the identical functions (no logic copy) over the Firebase callable protocol without Cloud Functions — the repo's own header: *"Inaendesha functions ZILEZILE za functions/index.js (hakuna nakala ya logic) … Data ni HALISI …Firestore/Auth ya project sokonet-3b847 (Spark plan — haihitaji billing)."* Deploying it on a VPS would drop Blaze for compute while keeping Firestore/Auth on Spark. Limitations: still fully Firebase-dependent for data/auth; requires granting the VPS a service-account key with Firestore access (new secret-management surface); Spark quota risk remains; **not full independence**.

---

## 5. Custom backend feasibility (own backend on own VPS)

### 5.1 Domain-by-domain

| Capability | Current implementation (verified) | Single backend can host it? | Separate infra needed? | Notes |
|---|---|---|---|---|
| Authentication & sessions | Firebase Auth (email/password, Google, reset, verify) — `00-bootstrap.js:8` | ✅ Yes | No | Replace with own JWT/session service + SMTP for verification/reset emails (today those emails are sent by Firebase). Google OAuth stays a third-party IdP. |
| Roles & permissions | Custom claims (`admin-authority.js:99`) + `firestore.rules` `isAdmin()`/`superAdmin` (`:22-36`) | ✅ Yes | No | Port to middleware + DB role tables/claims. This is a faithful but non-trivial port of ~2,900 rules lines. |
| Products & inventory | Client direct Firestore writes + `productsAdminAudit`, inventory callables + **orders triggers** (`inventory-reservation.js`) + sweep (5m) | ✅ Yes | Cron worker (same box OK) | Client's 16 local transactions must become API transactions. |
| Orders & status | `orders` collection + `onDocumentUpdated` audit (`audit-triggers.js`) + admin audit triggers | ✅ Yes | No | Server-authoritative state machine already exists server-side — port directly. |
| Payment processing & verification | PesaPal checkout (`index.js:1872`), **IPN re-verifies via API** (`:2072`, never trusts callback — wave-3 evidence), single-use settle (`:447` `pptx_<trackingId>`), reconcile sweep (`:2152`) | ✅ Yes | Public HTTPS endpoint for IPN (same server) | Keep PesaPal as provider; only the host changes. |
| SokoPay wallet & escrow | `walletAdjust:765` (admin-or-own + ledger key + CAP), `escrowRelease:1170` (buyer/admin + dispute guard), `orderWalletPay:1755` (buyer-only), immutable `wallet_ledger` (write:false in rules `:1998`), audit triggers | ✅ Yes | Postgres must provide serializable/row-locked transactions | Highest-risk port — migrate last with dual-ledger reconciliation (Phase 5/7). |
| Delivery & logistics | `routing.js` sweeps, delivery callables, `delivery_*` collections, tokens | ✅ Yes | Cron (same box) | — |
| Notifications | `notifications` doc → trigger `push.js:142` FCM multicast; in-app center | ✅ Yes | Optional: keep FCM (free) or self-host Web Push (own VAPID) | In-app list is plain DB reads. |
| Chat & realtime | Client writes messages directly (`52-transport-inbox.js:477`, `69-chat-groups.js:311` etc.), `onSnapshot` listeners (62 sites), rate-guard callable, message trigger | ⚠️ Needs realtime channel | **Yes — WebSocket/SSE infrastructure** (small service or embedded) | Postgres + LISTEN/NOTIFY or a realtime gateway; API must replace direct writes. |
| Background jobs & schedules | ≈9 `onSchedule` sweeps (auction, group buy, reservations, offers, reconcile, stats, ads, system) | ✅ Yes | Same box cron/worker; add supervision (systemd timers/worker) | — |
| Webhooks | `pesapalIpn` (`onRequest`) | ✅ Yes | Public TLS endpoint | — |
| Audit logs | `admin_audit_log`, `audit_events`, `*_AdminAudit` triggers (`audit-triggers.js`, `system-audit.js`) | ✅ Yes | No | — |
| App Check | ReCaptcha Enterprise | ➖ Not applicable | — | Replaced by gateway auth + rate limiting; drop at cutover. |
| Search | Firestore trigger index + backfill (`search-index.js`, `adminSearchBackfill`) | ✅ Yes | Postgres FTS/trigram (or Meilisearch later) | — |
| SEO sitemap | `sitemapXml` (`index.js:4417`) | ✅ Yes | — | — |

**Conclusion (B):** One Node.js backend process family (API + worker + cron) covers everything. Only **realtime** warrants a distinct process (WebSocket gateway), and **media/payments/email/OAuth** remain third-party by design.

### 5.2 Why Option B has a head start (evidence)

1. **Business logic is already portable Node** — `functions/*.js` uses plain JavaScript with `firebase-admin` isolated as the data layer (30 files import it); no GCP-only APIs beyond the Firebase SDK itself.
2. **An HTTP adapter already exists and is proven** — `functions/local-server.js` (1,446 LOC) implements the callable protocol, HTTPS functions, internal schedulers, and even serves the frontend. Tests exercise it (`tools/test_local_functions_server.mjs` in `npm test`).
3. **The client has a callable redirect switch** — `skh.wrapCallable` (`00-bootstrap.js:351-356`) uses `httpsCallableFromURL(skh.functionsBaseUrl + '/' + name)` when `skh.functionsBaseUrl` is set. Pointing it at `https://api.sokohai.com/__fn/<name>` switches transports **without touching the 67 call sites**.
4. **Local verification culture exists** — full emulator suites (security battery, rules suites, e2e `tools/e2e-emulator/run.sh`) provide the regression net a migration needs.

### 5.3 The hard part (must not be understated)

The **direct Firestore data plane** (80 files, ≈2,500 call sites, `onSnapshot` realtime, 16 client transactions, chat direct writes) has **no redirect switch**. Two honest strategies:

- **◇ Strategy 1 — repository refactor (recommended):** introduce a thin `skh.data` repository layer file-by-file, then back it with HTTP/SQL. Safer semantics; slower; touches 80 files.
- **◇ Strategy 2 — Firestore-shaped shim:** re-implement the *subset* used (`collection/doc/query/where/orderBy/limit/startAfter/getDocs/onSnapshot/…`) as a client library over your REST API + WebSocket changes. Avoids editing 80 files, but you are then **building and maintaining a mini-BaaS query engine** (query compiler, change feeds, consistency rules) — high risk, high upfront cost. Only justified if product velocity must not pause.

Neither is "a weekend". Both preserve business rules because the rules live server-side/`firestore.rules` and get ported once.

---

## 6. PostgreSQL suitability (preferred relational DB)

### 6.1 What the data actually looks like (verified from `firestore.rules` + code)

- **Entities:** users (roles, verification, lifecycle), businesses/stores/staff, products/variants/inventory (incl. decimal precision, reserved stock), services, orders (buyer/seller/status/dispute), wallet ledger (append-only), escrow holds, PesaPal transactions (`pptx_` single-use keys), deliveries/tokens/handoffs, negotiations, conversations/messages, groups (group buy, group chat), auctions/price-drops (modeData runtime), ads campaigns/delivery, notifications, admin audit.
- **Relationships:** strong relational core (user→store→product→order→payment→ledger) already implied by rules ownership checks and server business keys (e.g., ledger keys `u_<uid>_…`, idempotency keys, `clientBidId`).
- **Consistency patterns (verified server-side):** idempotent callables (duplicate `clientBidId`, single-use `pptx_`), ledger immutability, dispute guards, transactional escrow release, order-triggered inventory reserve/release, rate-limit windows. ≈100 transaction/batch sites in functions + 16 client transactions.
- **Query patterns:** composite-index-backed (`58 indexes`) — sorted feeds with filters (`where`+`orderBy`+`limit`+`startAfter`), count queries (`getCountFromServer`), nested messages, participant lookups. All map cleanly to btree/GIN indexes; keyset pagination maps to `startAfter` → `WHERE (created_at, id) < ($1,$2)`.
- **Scale reality:** a pilot marketplace (Tanzania) — PostgreSQL on a single 8 GB VPS handles this comfortably; no exotic distributed needs.

### 6.2 Transaction consistency

PostgreSQL is **stronger** than Firestore here: real multi-row ACID transactions, row locks (`FOR UPDATE`), constraints (UNIQUE idempotency keys, CHECK on ledger amounts), deferred constraints for escrow. The migration must convert Firestore's *transactional callback* style (`runTransaction`) into SQL transactions — mechanical but must be reviewed line-by-line for the money paths.

### 6.3 Migration complexity (Firestore → Postgres)

1. **Schema design:** ~180 collections → 40–80 tables (many collections are event/audit streams → append-only tables; `modeData` maps to typed columns + JSONB; arrays like `participants` → child tables or `text[]` with GIN).
2. **Data export:** Firestore export (managed export or emulator-dump for dev) → staged ETL into Postgres; **no migrations are run in this audit** — the plan is Phase 2/7.
3. **Backfill order:** users → stores/products → orders → ledger/escrow (dual-run) → history/audit.
4. **Indexes:** translate 58 composite indexes + rules-driven access patterns; add EXPLAIN-driven tuning.
5. **Backup/recovery:** `pg_dump` + WAL archiving (continuous), nightly encrypted off-box copies (e.g., object storage), quarterly restore drills (the remediation already practices restore-drill verification for Firestore backups).

### 6.4 Comparison

| | PostgreSQL | MySQL/MariaDB | Self-hosted Supabase (Postgres) |
|---|---|---|---|
| Fit for ledger/escrow | ✅ Best (ACID, constraints, window functions) | ⚠️ OK but weaker JSON/CTE/functional index story | ✅ Same engine as PG |
| Full-text search | ✅ built-in | ⚠️ older syntax | ✅ + integrations |
| JSONB (`modeData`) | ✅ | ⚠️ JSON only | ✅ |
| Operational surface | 1 process | 1 process | 8–10 containers |
| Extra value for SokoHai | — | — | Auth, REST, Realtime, Storage, RLS, Edge Functions bundled |

**MongoDB/NoSQL recommendation:** ❌ **not recommended.** SokoHai's requirements are relational (money, orders, ownership, idempotency constraints). Firestore's document model is being *left* precisely because of vendor lock and query rigidity; moving to another document DB would keep the same modeling problems without the benefit. The one JSON-ish shape worth keeping (`modeData`) is handled natively by Postgres JSONB.

---

## 7. Self-hosted Supabase assessment

**What self-hosted Supabase gives you** (open-source, Docker Compose): PostgreSQL, Auth (GoTrue), REST (PostgREST), Realtime (WAL→WebSocket), Storage, Edge Functions (Deno), Studio, plus RLS as the security layer.

| Firebase service | Supabase equivalent | Fit for SokoHai (verified usage) |
|---|---|---|
| Firestore (~180 collections, rules) | Postgres + **RLS policies** | ◐ Same DB engine, but **client API and query semantics differ entirely** — the 80-file data layer must be rewritten either way. Porting `firestore.rules` (≈2,900 lines) to RLS is comparable work to porting to API middleware. |
| Firebase Auth (email/Google/reset/claims) | Supabase Auth | ◐ Good feature parity (OAuth, magic links, JWT); custom claims → JWT metadata + RLS. Requires SMTP provider (third-party or self-hosted). |
| Cloud Functions | Edge Functions (Deno) | ⚠️ **Poor fit** — existing code is Node + `firebase-admin` (17,870 LOC); Deno/Edge would force a rewrite. Better: keep a Node service (i.e., Option B) even if Supabase hosts the DB/auth. |
| Firestore `onSnapshot` realtime | Supabase Realtime (Postgres changes) | ◐ Functional but **different semantics** (row changes vs document snapshots with query filters); client rewrite required regardless. |
| Cloud Functions schedules | Not included (cron + Edge/worker) | ➖ Same as B — need your own scheduler. |
| Firebase Storage | Supabase Storage | ➖ **Keep Cloudinary** (signed uploads already built; mission says don't remove). |
| FCM push | Not included | ➖ Keep FCM or move to standard Web Push. |
| App Check | Not included | ➖ Gateway rate limiting instead. |

**Self-hosting requirements & ops (2026 sources):** production floor **4 GB RAM / 2 vCPU**; real traffic **8–16 GB**; NVMe **80→160 GB**; Docker Compose stack (kong, gotrue, postgrest, realtime, storage, imgproxy, studio, postgres, optionally logflare). Backups/WAL/PITR, upgrades, and security patching are **entirely on you** (no managed PITR on self-host). No license cost (open source); cost is VPS + operator time.

**Does it reduce development effort vs Laravel/Node?** ◐ **Partially — and less than often assumed:**
- **Saves:** building Auth (passwords/OAuth/reset/verify/JWT), REST scaffolding, realtime plumbing, storage API, RLS tooling. Roughly the "platform plumbing" half.
- **Does not save:** the client data-layer rewrite (same as any option), porting business callables (Edge≠Node), the `firestore.rules`→RLS security port, schedulers, PesaPal/IPN wiring, Cloudinary integration, or the 67-callable domain logic.
- **Adds:** operational complexity of ~10 services on your VPS (patching, upgrades, monitoring) vs 2–3 processes in Option B.

**Verdict:** Self-hosted Supabase is a **credible component supplier** (especially Auth + Realtime + RLS) inside an Option-B Node API, but as a *whole* replacement it neither removes the client rewrite nor fits the existing Node function codebase (Edge Functions). Treat as ◇ optional acceleration, not the default.

---

## 8. Architecture comparison (three options)

| Dimension | **A: Laravel + PostgreSQL + VPS** | **B: Node.js + PostgreSQL + VPS** | **C: Self-hosted Supabase + VPS** |
|---|---|---|---|
| Code reuse from `functions/*.js` (17,870 LOC) | ❌ Near-zero (PHP rewrite) | ◐ **High** — same language; port data layer + transports; `local-server.js` proves HTTP shape | ⚠️ Low for Edge (Deno) — logic would move to a Node sidecar anyway |
| Client API rewrite (80 files) | Same cost (must define REST contract) | Same cost (contract defined once; callables switch via `skh.functionsBaseUrl`) | Same cost (Supabase client ≠ Firestore API) |
| Auth build effort | Laravel UI/socialite — moderate | Moderate (or adopt GoTrue standalone) | ✅ Included (Auth) |
| Realtime (chat `onSnapshot`, signaling) | Build (Soketi/Ratchet or SSE) | Build (ws/socket.io or PG NOTIFY) | ◐ Included but different semantics |
| Schedules/jobs | ✅ Laravel queues/scheduler (mature) | ✅ node-cron/BullMQ + systemd (fine) | ⚠️ Must add worker anyway |
| Security model port | Middleware + policies | Middleware (port of rules) | RLS policies (comparable port) |
| Performance | ✅ Excellent (PHP-FPM + PG) | ✅ Excellent (same PG; event-loop fine for this scale) | ✅ Same PG; extra hop via Kong/PostgREST |
| Maintainability for *this* team | ❌ New language in repo | ✅ One language across repo (JS/TS) | ⚠️ Two worlds (Deno edge + JS app + Compose ops) |
| Vendor independence | ✅ | ✅ | ✅ (open source; still self-operated) |
| Operational load | Low–medium (fpm+pg+cron) | Low–medium (node+pg+cron) | **Medium–high** (8–10 services, upgrades, PITR) |
| Infra cost (monthly, ◇) | $12–20 | **$12–20** | $15–30 (+ ops time) |
| Development effort (◇, full migration) | ◎ 12–24 person-months (language switch) | ◇ **6–18 person-months** | ◇ 6–15 person-months (if Edge avoided; auth/realtime saved) |
| Compatibility with current app | ❌ Worst | ✅ **Best** | ◐ Good for data/auth; weak for functions/realtime semantics |

**Recommendation (evidence-based): Option B — custom Node.js + PostgreSQL on owned VPS.**
Reasons: (1) preserves the existing language and business logic; (2) `local-server.js` + `skh.wrapCallable` base-URL switch already demonstrate the target transport; (3) smallest behavioral delta for the security model (rules → middleware mirrors existing tests); (4) lowest operational overhead vs Supabase stack; (5) Laravel's strengths (queues, ecosystem) do not offset a full-language rewrite of 17,870 LOC of proven, tested money logic.

**◇ Optional hybrid:** during Phase 3–6, adopt *individual* self-hosted Supabase components if they cut schedule (Auth first) — without adopting Edge Functions, and with the Node API remaining the business-logic home.

---

## 9. Estimated hosting and operational costs

Assumptions: 1 USD ≈ **2,650 TZS** (market rates 2,615–2,685, Nov 2026 — OFX/Paytm/Valuta); pilot→small-production scale; prices from 2026 vendor-published tables (Appendix B).

### 9.1 Monthly infrastructure — recommended Option B (single VPS + backups)

| Item | ◇ Option | Monthly USD | Monthly TZS |
|---|---|---|---|
| VPS (API + worker + cron + Postgres) | Hetzner CX32 (4 vCPU/8 GB) ≈ $7.60, or Contabo/CX22-class $4.35–5.49 | **$8–12** | 21,000–32,000 |
| Backup disk (80–160 GB NVMe / volume) | Hetzner volume ≈ $0.048/GB-mo + off-box copy | $4–8 | 11,000–21,000 |
| Object storage for off-site backups (optional) | S3-compatible (Hetzner/Backblaze B2 ≈ $6/TB) | $1–3 | 3,000–8,000 |
| Monitoring | Uptime Koma + Grafana self-hosted | $0 | 0 |
| Domain | ~$10–15/yr amortized | $1 | 2,600 |
| SSL | Let's Encrypt | $0 | 0 |
| Email (transactional: verify/reset) | Resend/Mailgun free tier → paid at volume | $0–5 | 0–13,000 |
| **Total (infrastructure only)** | | **≈ $14–29/mo** | **≈ 37,000–77,000/mo** |
| **Yearly** | | **≈ $170–350/yr** | **≈ 450,000–920,000/yr** |

### 9.2 Option C adjustment (self-hosted Supabase)

Same as B plus a larger node (8–16 GB) and extra disk: **◇ ≈ $20–40/mo** (53,000–106,000 TZS) — **plus** meaningfully higher operator time (upgrades, PITR, ~10 services).

### 9.3 Cost categories (explicit)

1. **Free/open-source software:** Node.js, PostgreSQL, Supabase (self-host), Linux, Caddy/Nginx, Uptime Koma, Let's Encrypt, the SokoHai codebase itself. **$0.**
2. **Paid infrastructure:** VPS, volumes/backups, optional object storage. **≈ $14–29/mo (Option B).**
3. **Usage-based services:** PesaPal per-transaction fees (provider-defined), email above free tier, bandwidth (VPS plans above include generous transfer — Hetzner 20 TB class), Cloudinary above free credits.
4. **Third-party providers that remain regardless:** **PesaPal** (payments), **Cloudinary** (media), **registrar/DNS**, **Google OAuth** (if Google login kept), optional **FCM** (or self-hosted Web Push), **Netlify** (if retained for frontend; free tier available, Pro ≈ $19/mo if needed).

**Honesty note:** hosting alone does **not** cover operational cost — engineering time (migration + on-call maintenance) dominates; and the *current* Firebase spend at pilot scale is likely already ≈ $0–20/mo (Blaze exists only because Functions are Blaze-only; Functions have 2M free invocations/mo). **The financial case for independence is modest; the control/vendor-risk case is the real one.**

---

## 10. Security and reliability risks

### 10.1 Current controls (verified in repo)

- **Server-authoritative money:** wallet/escrow/order-pay callables with ownership checks (`walletAdjust:765`, `escrowRelease:1170`, `orderWalletPay:1755`); `escrow_holds` client-write **denied** (`firestore.rules:1998`); append-only `wallet_ledger`; IPN **re-verification** via PesaPal API (`pesapalIpn:2072` — never trusts the callback body alone); single-use settlement keys; reconcile sweep.
- **Authorization:** ~2,900-line rules file + custom claims; emulator test batteries (rules suite 84/84, exposure matrix 39/39, security battery 87/87 — remediation evidence on file).
- **App Check** (ReCaptcha Enterprise) + `APP_CHECK_ENFORCE` gate; **rate limiting** enforced server-side (`audit-trail.js:50` — emulator-only opt-out).
- **Secrets:** env-only (no keys in repo; deploy ignore lists exclude service accounts).
- **Audit trails:** `admin_audit_log`, wallet/escrow/order audit triggers.
- **Headers:** Netlify security headers incl. HSTS (`netlify.toml`); CSP deliberately not set (400+ inline handlers — noted in config).

### 10.2 Risks introduced by migration (and mitigations)

| Risk | Severity | Mitigation (Phase-linked) |
|---|---|---|
| Ledger/escrow divergence during data move | 🔴 Critical | Dual-write + nightly reconciliation (existing `finance_reconcile` tooling as model); cutover only after N days of zero drift (Phase 5/7); rollback = freeze new writes, restore Postgres snapshot, replay |
| Authorization regression (rules → middleware) | 🔴 Critical | Port rules test-by-test (the existing emulator suites become the acceptance suite against the new API) |
| IPN webhook spoofing / double-settle | 🔴 Critical | Keep signature/re-verification logic verbatim; dual-webhook period with PesaPal pointing at new URL only after shadow verification |
| Client data-layer rewrite bugs (80 files) | 🟠 High | Strangler per-module cutover behind feature flags; contract tests per repository method |
| Realtime/chat divergence | 🟠 High | Parallel run (Firebase + new WS) with message-id dedupe |
| Secret sprawl on VPS | 🟠 High | Single secrets manager (age/sops or systemd credentials), no long-lived keys in env files; audit rotation |
| Single-VPS availability | 🟠 High | Nightly encrypted off-box backups + quarterly **restore drills**; systemd watchdog; status page; consider second warm VPS later |
| Loss of Firestore offline/latency characteristics | 🟡 Medium | Measure; add HTTP caching for feeds |
| Email deliverability ( leaving Firebase Auth emails) | 🟡 Medium | Adopt established SMTP provider early (Phase 3) |
| Spark/Firebase quota incidents *during* migration | 🟡 Medium | Keep Firebase live (mandatory) until Phase 9 |

**Non-negotiable invariants (carry into any backend):** balances and payment confirmations are **server-computed only**; frontend-submitted money values are never trusted; webhook handlers verify provider signatures/re-query; every wallet mutation is idempotent + audited; rate limits cannot be disabled outside test environments.

---

## 11. Recommended architecture (◇ proposed target)

```
React? No — existing vanilla ES-module SPA (index.html + js/*)  [UNCHANGED UI]
        │  Netlify (or static host)  →  CDN/static files
        │
        ├─ skh.wrapCallable ──────────►  API Gateway (Node, HTTPS)
        │     (base-URL switch           ├─ /__fn/<name>  ← callable protocol (drop-in)
        │      already exists)           ├─ REST /api/v1/*  ← repositories
        │                                ├─ auth middleware (JWT + roles)   ← port of firestore.rules
        │                                ├─ rate limiting, audit logging
        │                                └─ IPN webhook /ipn/pesapal
        │                                        │
        ├─ skh.data repositories ◄──►  WebSocket realtime (chat, feeds, signaling)
        │     (80 files, phased)              │
        │                                     ▼
        │                             PostgreSQL (owned VPS)
        │                               ├─ row-level money invariants (constraints)
        │                               ├─ append-only ledger + idempotency keys
        │                               └─ WAL backups → off-box object storage
        │
        ├─ Worker/cron (same VPS): auctions, group-buy, reservations, offer expiry,
        │   PesaPal reconcile, stats, search indexing, push fan-out
        ├─ Cloudinary (unchanged, signed uploads)
        ├─ PesaPal (unchanged; IPN URL re-pointed in Phase 5)
        └─ Web Push: keep FCM initially → own VAPID later (Phase 6)
Firebase Auth/Firestore/Functions stay LIVE and authoritative until Phase 9.
```

**Why this and not a big-bang:** the repo's own test batteries (security rules, callables, e2e journeys) can be re-run against each strangler slice; rollback at every phase is a config flip back to Firebase (Section 13).

---

## 12. Phased migration roadmap

> **Rule for every phase:** Firebase remains operational and authoritative until the replacement is proven in parallel; no phase merges without its rollback being rehearsed.

| Phase | Scope (◇) | Key exit criteria (evidence) | Rollback |
|---|---|---|---|
| **0 — Audit (this document)** | Dependency inventory, billing map, architecture decision | This report accepted | n/a |
| **1 — Backend foundation** | VPS provisioning, CI/CD for API, secrets management, health/metrics, reverse proxy, Postgres instance + PITR backups, restore drill #1 | API deploys; backup **restored** in drill; no product traffic | Decommission VPS; no impact |
| **2 — PostgreSQL schema & migration plan** | Schema for users/stores/products/orders/ledger/etc.; ETL tooling; dry-run import of a **staging copy** (never production-first); index translation of the 58 composite indexes | Staging import reconciles counts + checksums; EXPLAIN on hot queries | Drop staging DB |
| **3 — Auth & API foundation** | JWT sessions (email/password/Google), roles/claims port, first REST repositories (users, products read), callable facade on Node (`/__fn`) with **shadow mode** (call Firebase, compare responses) | Shadow-diff clean for N days on non-money callables | Point `skh.functionsBaseUrl` back to Firebase |
| **4 — Core commerce modules** | Products/inventory/orders/search/negotiation/delivery callables + repositories behind feature flags, per role (buyer/seller/admin) journey tests (reuse the14-journey battery) | All non-money journeys green against new backend in staging | Flag off per module |
| **5 — Payments, wallet, escrow** | PesaPal checkout/IPN/settle/reconcile port (logic verbatim), wallet/escrow/orderWalletPay with SQL idempotency + constraints; **dual-ledger run** (Firebase authoritative, new ledger shadow) | Zero drift over ≥2 weeks shadow; disaster-recovery rehearsal of ledger restore | Keep Firebase authoritative; new writes frozen |
| **6 — Notifications, realtime, jobs** | Chat WS + message API, feed change-streams, Web Push (keep FCM first), cron/worker port of ≈9 sweeps, audit triggers → hooks | Chat parity tests; sweeps idempotent under replay | Feature-flag realtime back to Firestore listeners |
| **7 — Parallel testing & reconciliation** | Full E2E (browser battery + e2e `run.sh`) against staging with production data copy; financial reconciliation report; load test (first real evidence for any scale claim) | Test suites match baseline pass set; recon = 0 drift | No cutover; fix forward |
| **8 — Controlled production cutover** | DNS/traffic split (e.g., canary % → 100%) per module; PesaPal IPN URL change **last** with dual-webhook overlap; monitor error budgets | Stable error rates; support inbox clean; rollback drill passed **before** cutover | DNS/flag revert to Firebase within minutes |
| **9 — Verify independence** | Remove Firebase SDK from bundle; delete Functions; verify no GCP calls (egress audit); cancel Blaze (only after confirmed zero Functions/Storage usage); keep nothing but… nothing (or optional FCM) | Byte-level bundle audit + production egress traces show zero `firebaseio/gstatic/googleapis` data-plane calls; Blaze closed with $0 due | Re-enable Firebase from last known-good tag (kept warm for 30 days post-cutover) |

**Firebase must stay live through Phase 8** — per mission requirement.

---

## 13. Migration risks and rollback plan (consolidated)

1. **Money first, always reversible until Phase 8:** wallet/escrow run in shadow-ledger mode from Phase 5; cutover requires two consecutive zero-drift reconciliation reports (tooling precedent: `tools/finance_reconcile.mjs`, tests `finance_reconcile` 10/0).
2. **Feature flags, not forks:** one flag per module (precedent: `launch-gates.js` fail-safe pattern — default-safe, TTL cache, emergency all-off — reuse the design).
3. **Data rollback:** Postgres snapshots + WAL; Firestore remains system-of-record until Phase 8, so rollback = stop writes to PG, resume Firebase path, reconcile any PG-only rows (exported back or discarded per audit log).
4. **Auth rollback:** JWTs issued by new backend include `iss` switchable; client can re-auth against Firebase (`signInWithCustomToken` path already exists in `00-bootstrap.js:8`).
5. **Webhook rollback:** PesaPal IPN URL change is a provider-side setting — revertible in minutes; during overlap, both endpoints verify independently and dedupe by `trackingId`.
6. **Never in scope for rollback pressure:** no production Firestore rules changes, no billing changes, no destructive migrations during Phases 0–7 (staging only).
7. **Communication:** status page + admin dashboard section (precedent: `setup-status.js` shows live readiness booleans).

---

## 14. Explicit list of features that CANNOT safely be migrated yet

These must stay on Firebase (or be frozen) until their Phase exit criteria are met:

1. **SokoPay wallet, escrow release, order-wallet pay, withdrawals** (`walletAdjust`, `escrowRelease`, `orderWalletPay`, `withdrawalRequest/Resolve`) — until Phase 5 dual-ledger reconciliation is green; **never** migrate in the same step as cutover.
2. **PesaPal IPN ingestion** (`pesapalIpn`) — until dual-webhook shadow verification proves signature/re-query parity (Phase 5/8). Sandbox is not even enabled yet (`PAYMENTS_NOT_CONFIGURED`, `setup-status.js:21-24`) — migrate only after sandbox→live readiness, independently of backend work.
3. **Chat message writes & realtime** (direct `addDoc` to `conversations/.../messages`, 62 `onSnapshot`) — until Phase 6 WS parity + dedupe tests.
4. **Live-video & calls signaling** (`rtc`, `negotiations`, `negotiationSendOffer`, WebRTC in `125-live-video.js`/`105-calls.js`) — until signaling API parity; the WebRTC media path itself never migrates (it's peer-to-peer).
5. **Push notifications** — keep FCM until own-VAPID Web Push passes the existing push test suite (`test_push_emulator` 9/0 baseline).
6. **Client-side Firestore transactions (16 sites)** — must be redesigned server-side before their modules cut over (no partial migration).
7. **Search backfill/index** (`adminSearchBackfill`, `search-index` triggers) — until SQL search parity + a new backfill run on Postgres.
8. **≈9 scheduled sweeps** — until worker replay-safety (idempotent under double-fire) is demonstrated.
9. **App Check** — meaningless without Firebase callables; retire only in Phase 9 (replaced earlier by gateway auth/rate limits).
10. **Role/claims bootstrap** (`setCustomUserClaims`) — until JWT role source of truth switches with a tested re-issuance path.
11. **POS/offline flows** (`test_pos_offline_*` contracts) — verify offline queue semantics against the new API before touching (◐ behavior under new backend untested).
12. **Anything requiring production Firestore rules deployment** — explicitly out of scope; rules remain authoritative until their replacement passes the emulator battery port.

---

## 15. Final decision — direct answers

**1. Can SokoHai eliminate Firebase Cloud Functions and operate without the Blaze Plan?**
**Yes — technically feasible (✅ architecture verified).** All Blaze usage in this repo comes from Cloud Functions (+ their Scheduler/Pub/Sub). The logic is portable Node (17,870 LOC), an HTTP adapter already exists (`functions/local-server.js`), and Firestore/Auth/FCM/Hosting do not require Blaze at pilot scale (Storage isn't even used). *Caveat:* dropping Blaze while **still on Firestore** is possible short-term via `local-server.js` (Spark plan) but is **not** independence; full elimination of Google dependence additionally requires moving data (PostgreSQL) and auth off Firebase — the real project (◇6–18 person-months).

**2. Can we retain React and Netlify?**
**Netlify — Yes (✅ `netlify.toml` is the active build config).** **React — N/A:** SokoHai is not a React app (✅ verified: vanilla ES modules, no React package/APIs). The UI code stays unchanged either way; you retain the *frontend* as-is.

**3. Can we use our own PostgreSQL database and backend?**
**Yes (◇ recommended path).** PostgreSQL fits the relational/ledger workload better than Firestore (ACID, constraints, keyset pagination for the 58-index query patterns). One Node backend + worker covers all domains except realtime (a small WS service) and third-party stays (PesaPal, Cloudinary, SMTP, OAuth).

**4. Is Laravel, Node.js or self-hosted Supabase the best option?**
**Node.js + PostgreSQL + VPS (Option B) — best evidence-based fit:** same language as the existing tested business logic, existing callable transport (`/__fn` + `skh.functionsBaseUrl`), lowest rewrite cost, lowest ops burden. Laravel = full language rewrite (12–24 person-months ◇). Self-hosted Supabase = credible for Auth/Realtime/RLS but adds ~10-service ops load and its Edge runtime doesn't fit the Node functions; adopt optionally as components, not as the default core.

**5. What will the migration cost (development + infrastructure)?**
**Development ◇:** 6–18 person-months total (foundation2–3 wks; callable/API port 2–4 mo; client data layer 4–9 mo — the dominant item; rules→middleware 1–2 mo; realtime1–2 mo; money dual-run+cutover1–2 mo). **Infrastructure ◇:** ≈ **US$14–29/month** (≈ TSh 37,000–77,000; ≈ US$170–350/year ≈ TSh 450,000–920,000) for Option B; Supabase-self-host adds ~$6–15/mo plus operator time. Third parties (PesaPal fees, Cloudinary usage, domain, email, optional Netlify) remain.

**6. What functionality would we lose or need to rebuild?**
**Rebuild:** direct Firestore data access layer (80 files ≈2,500 call sites), `onSnapshot` realtime (62 sites) → WebSockets, `firestore.rules` (~2,900 lines) → API authorization/RLS, Firestore triggers → hooks/outbox, schedules → cron/worker, Firebase Auth → own auth (+ SMTP emails), App Check → gateway protection, FCM → (initially keep; later own VAPID). **Lose nothing of:** Cloudinary, PesaPal, WebRTC media, Netlify, the UI itself. **Do not lose:** any business rule — they are ported with the tests as the specification.

**7. What is the safest way to migrate without disrupting the existing application?**
**Strangler with Firebase authoritative throughout:** Phase 0 audit (done here) → foundation + staging schema (1–2) → auth + callable facade in *shadow mode* (3) → non-money commerce modules behind flags (4) → money in dual-ledger shadow until zero-drift (5) → realtime/jobs (6) → full parallel test + reconciliation + first honest load test (7) → canary cutover with rehearsed rollback, IPN URL last (8) → verify zero Firebase data-plane traffic, then close Blaze (9). Every phase has a config-level rollback (Section 13); no production Firebase resource, billing setting, or hosted database is touched before its phase exit criteria are evidenced.

---

## Appendix A — Evidence index (commands run during this audit)

```text
git branch/rev/status                 → remediation/master-completion-20261129 @ d3fe364, clean
grep package.json/package-lock        → no React (deps: acorn, firebase, firebase-tools; dev: jsdom, playwright)
wc -c index.html                      → 420,949 bytes; ls js/ js/app/ → 152 modules
cat firebase.json                     → rules/indexes, emulators, functions nodejs22 europe-west1, hosting dist
head netlify.toml                     → build: build_dist --minify --check + build_seo; publish dist; HSTS headers
grep -c '^exports\.' functions/index.js → 134 exports
grep trigger types functions/*.js     → onCall 161 sites, onSchedule 9, onDocumentWritten 7,
                                        onDocumentCreated 5, onDocumentUpdated 2, onRequest 5
wc -l functions/*.js                  → 17,870 total; local-server.js → 1,446
grep gstatic firebasejs js/            → only js/app/00-bootstrap.js + js/app/126-push.js
grep skh.callFunction/wrapCallable    → 17/8/90 sites; 67 distinct callable names
grep skh Firestore op counts          → 423 collection, 400 doc, 285 query, 284 where, 266 getDocs,
                                        247 getDoc, 243 updateDoc, 135 addDoc, 81 setDoc, 32 onSnapshot (bootstrap scope);
                                        62 onSnapshot across js/; 80 files touch data API; 16 client transactions
grep -o 'match /…' firestore.rules    → ≈180 top-level collections
python firestore.indexes.json         → 58 composite indexes
grep cloudinary / firebase/storage     → cloudinary in 7 files; firebase/storage: none
grep setCustomUserClaims              → functions/admin-authority.js:99
grep SKH_RATE_LIMITS functions/audit-trail.js:50 → emulator-only opt-out
dig/getent sokohai.com                → A 75.2.60.5 (hosting provider ❓)
```

## Appendix B — External sources used (pricing/billing facts)

1. Firebase Pricing 2026 (Magora) — Spark/Blaze quotas, Functions Blaze-only, Auth50k MAU — https://magora-systems.com/firebase-pricing/
2. Firebase Pricing 2026 (Butterbase) — worked cost tables — https://butterbase.ai/blog/firebase-pricing-2026
3. Firebase pricing Nov 2026 (Superapp.dev) — Functions2M free invocations, $0.40/M; Storage Blaze-only — https://superapp.dev/blog/firebase-pricing
4. Firebase pricing guide (procurementvms) — Feb 2026 Cloud Storage Blaze requirement — https://procurementvms.com/vendors/firebase-pricing-guide.html
5. Best VPS for Self-Hosted Supabase 2026 (Findstack) — Supabase self-host min4 GB prod / 8–16 GB real traffic,80–160 GB NVMe; provider prices — https://findstack.com/resources/best-vps-for-supabase-self-hosted
6. Best VPS for Self-Hosting 2026 (SelfhostSetup) — Hetzner CX22 €3.79, Vultr/DO/Contabo tables — https://selfhostsetup.com/posts/best-vps-for-self-hosting/
7. Best Cheap VPS 2026 (Deploy Handbook) — Hetzner CX32 $7.59 (4 vCPU/8 GB), volume pricing — https://deployhandbook.com/best/cheap/vps-hosting
8. USD→TZS Nov 2026 — 1 USD ≈ 2,615–2,685 TZS (OFX, Paytm, Valuta, Nov 16–26, 2026)

## Appendix C — Audit compliance statement

- Read-only: **no application code, rules, indexes, migrations, billing, or hosted Firebase/Supabase resources were modified**; the only file created is this report (`docs/SOKOHAI_BACKEND_INDEPENDENCE_AUDIT.md`).
- No database migrations run; no production probes beyond public DNS lookup; no GitHub assumed ahead of the local tree.
- All "✅ Verified" claims map to repository files/functions/configs listed above; estimates are marked ◇; unknowns (e.g., which host serves `sokohai.com`) are marked ❓ rather than guessed.
