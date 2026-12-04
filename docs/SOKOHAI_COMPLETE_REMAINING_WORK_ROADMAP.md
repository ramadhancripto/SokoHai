# SOKOHAI — COMPLETE REMAINING WORK ROADMAP & LIVE LAUNCH SCHEDULE

**Date:** 2026-11-30 · **Type:** READ-ONLY audit + planning (no code, config, migrations, deploys or data changes)
**Repository:** `/home/user/SokoHai` · branch `remediation/master-completion-20261129` · HEAD `d3fe364e9e2a19e55469e09322d1f56476664761` · tracked tree **clean**; **12 untracked items preserved untouched** (incl. `docs/SOKOHAI_BACKEND_INDEPENDENCE_AUDIT.md`, `audit-shots/`, `out/`, poster/screenshot PNGs).
**Architecture decision (given):** continue current stack — vanilla JS ES modules, Firebase Auth, Firestore, Cloud Functions, Netlify, Cloudinary, PesaPal, SokoPay wallet/escrow. Blaze upgrade when ready. PostgreSQL/infra migration **postponed, not a prerequisite**.

**Status legend:** ✅ Verified (executed with captured evidence) · ◐ Partial · 🔶 Blocked (config/creds/deploy/owner) · ❌ Not implemented · ❓ Unverified

---

## PART 1 — ACTUAL CURRENT PROJECT STATE (verified against latest local code)

### 1.1 Working tree & git

| Check | Result |
|---|---|
| Branch / HEAD | `remediation/master-completion-20261129` @ `d3fe364` (10 commits above `main` = `bf3787c`) |
| Tracked modifications | **None** (clean) |
| Untracked | 12 items — preserved, not modified |
| Recent commits | `d3fe364` C4 regression tests → `32235da` W4 live mesh test → `51ed440` launch gates → `dbcdc3f` CI fix → `cbbb4fe` C1 exposure suite → `c8b8531` C4 rules fix → `eab6747` UI-stability |
| Remote/GitHub | ❓ No git remote in sandbox; push/merge = **OWNER action** (never done from here) |

### 1.2 Latest verification evidence (fresh this session)

| Suite | Result | Evidence file |
|---|---|---|
| `npm test` (129 tool invocations: build byte-exact + all static contracts) | **EXIT=0** | `/home/user/evidence-c4-ws1-npm-test.log` |
| Firestore rules emulator suite | **84/0** | `evidence-c4-ws1-rules-suite.log` |
| C1 exposure matrix (local rules) | **39/0** | `evidence-c4-ws1-c1-exposure.log` |
| Launch gates (fail-safe/emergency/TTL) | **25/0** | `evidence-remed-launch-gates.log` |
| Phase 10 market (incl. new M6 price-drop, M7 group-buy regressions) | **7/0** (pre-fix rules → 4/3, proving the guard) | `evidence-c4-ws1-phase10-with-regressions.log` |
| Emulator security battery | **87/87** | `evidence-remed-battery-emulator2.log` |
| CI-equivalent e2e `tools/e2e-emulator/run.sh` (s1–s9) | **EXIT=0, 0 FAIL** | `evidence-remed-e2e-runsh.log` |
| W4 live mesh (host + 2 viewers + reconnect) | **7/7, 0 JS errors** | `evidence-remed-r15-mesh.log` |
| Payments wave-3 audit (IPN re-verify, single-use settle, reconcile) | audit complete | `evidence-remed-wave3-payments.log` |
| Backend authz audit (wallet/order/escrow/pesapal ownership) | verified local | `evidence-remed-wave2-authz.log` |
| Performance before/after (mobile throttle) | measured: LCP ≈9.2 s local-throttled, CLS 0.09–0.16, 9,861 KB / 178 scripts | `evidence-remed-perf-before.json`, `-after.json`, `-profile.json` |

### 1.3 Feature status matrix (verified implementation, not UI claims)

| Area | Status | Verified in code/tests | Gap that remains |
|---|---|---|---|
| Auth (email/password, Google, reset, verify) | ✅ impl | `js/app/00-bootstrap.js:8`, `08-app-state.js:199,235`; browser suite **20/0** (`evidence-remed-browser-recheck.log`) | Prod config of authorized domains; email delivery only exists in production Firebase (❓ unverified from sandbox) |
| Roles/authorization (claims + rules) | ✅ local | `functions/admin-authority.js:99`; rules `firestore.rules:22-36`; admin authz matrix in battery | Prod rules **not deployed** (see 1.4) |
| Products/listings/moderation | ✅ | `productsAdminAudit` trigger; battery suites; C1 matrix (public read by design) | Prod functions 404 |
| Orders & checkout | ✅ | `orderWalletPay` `index.js:1755`, order triggers `inventory-reservation.js`; `order_wallet_pay` tests **8/0** | Prod 404 |
| SokoPay wallet/escrow/ledger | ✅ local | `walletAdjust:765`, `escrowRelease:1170`, ledger rules `:1782/:1998` (client write denied), audit triggers `audit-triggers.js`; finance reconcile **10/0**, dispute **7/0** | Prod 404; **no live-money run ever** (by design) |
| PesaPal (checkout/IPN/settle/reconcile) | ◐ impl, 🔶 creds | Guards + `PAYMENTS_NOT_CONFIGURED` (`index.js:52-111`), IPN re-verify `:2072`, settle `:447`, reconcile `:2152`; `setup-status.js:21-24` checklist | **No `functions/.env`** (absent locally — gitignored); sandbox keys/IPN URL = OWNER/CREDS; never executed against real provider |
| Invoicing | ❌ | Only i18n strings (`invoice:'Ankara'/'Invoice'` in `32-i18n.js`) — **no invoicing module in functions** | Feature does not exist; decide scope for pilot (receipts exist: `posReceipt`) |
| Uploads (Cloudinary signed) | ✅ local, 🔶 creds | `upload-signing.js` **11/0**, stories host check `stories.js:25` | Cloudinary preset **server-side** max-size/signature enforcement = CREDS dashboard; `uploadSignature` 404 in prod |
| Notifications in-app + push plumbing | ◐ | `notifications` rules recipient-only; push tests **9/0**; `126-push.js` coded | **VAPID key not configured** (owner); `pushRegisterToken` 404 in prod; `SKH_PUSH_ENABLED` unset |
| Chat/messaging | ✅ local | direct writes + rules + rate guard (`chatMessageRateGuard`); chat suites **pre-existing failures** (see 1.4) | Prod triggers absent; chat suite quarantine/fix decision pending |
| Realtime (onSnapshot ×62, WebRTC) | ✅ local | mesh test **7/7** (N=2) | TURN/SFU = OWNER decision (`docs/live/TURN-SFU-SETUP.md`); no scale claims |
| Search/discovery | ✅ local | `search-index.js` triggers, `adminSearchBackfill`, SEO build in Netlify command | Prod deploy; backfill never run in prod |
| Security rules | ✅ local, 🔶 prod | 165 KB rules; C1 39/0, rules 84/0, battery 87/87 | **PROD EXPOSURE CONFIRMED** (10 sensitive collections 200 anonymous, `evidence-remed-c1-prod-probes.log`) → R-1 deploy = OWNER |
| Cloud Functions (134 exports) | ✅ code, 🔶 not deployed | inventory + syntax + no dupes (`evidence-remed-c2-functions-inventory.log`); local-server runs all **155 callables** | **All prod endpoints 404** (probe log) → R-2 = OWNER + Blaze |
| Launch/feature gates | ✅ local | `launch-gates.js`, gates 25/0, client defaults all OFF | Prod `system/launch` doc absent (404 probe) → owner creates before/with deploy |
| CI | ◐ | local chain EXIT=0 (`evidence-ci-sim-emulator-fixed2.log`); fixes committed `dbcdc3f` | Live GitHub Actions re-run BLOCKED (no push/gh auth); last recorded runs red |
| Monitoring/error reporting | ◐ impl | `clientErrorReport` (`pilot-ops.js:86`), `adminMoneyWatch`, `system_jobs` | Not deployed; no uptime checks configured (R-16) |
| Backups/restore | ◐ | restore drill **6/0** (`test_backup_restore_drill_emulator`); `firestore_backup.mjs` exists | **Scheduled export + IAM = OWNER** (R-7b); no prod backup policy verified |
| Performance | ◐ | profiled + before/after measured; safe quick-wins tested and **reverted** (defer = regression; dedupe = node-test break) | R-10 real improvements pending; local LCP≈9.2 s under throttle (prod number different — prod JS smaller/minified) |
| Legal/privacy pages | ✅ | `test_legal_pages` in npm test; HSTS headers in `netlify.toml` | CSP deliberately absent (400+ inline handlers) — R-18 report-only start |
| Accessibility (axe/WCAG) | ❌ no pass | — | R-21 not started |
| Load test | ❌ | — | R-17 not started (no scale claims allowed before it) |

### 1.4 Known failing tests (pre-existing, verified by baseline comparison)

Baseline `battery-final-browser.json` (assessment era) already failed: `env_isolation` (external DNS — known), `r16_group_buy`, `r16_identity`, `ad_card_styling`, `ads_visibility`, `chat_back_to_inbox`, `chat_background`, `chat_compact`, `chat_nego_cards`, `market_rails` (flake), `post_cards`. Current recheck reproduces the same set (+ `r16_service_journey` flaky 3/7→10/0, `backfill_double_click` 0/2 consistent, `r16_order` 7/0 passes standalone). **These are NOT regressions of remediation work** (proved by stash-defer A/B and baseline diff) but they are **open quality items (R-14)**. Statics `test_discover_phase2_contract` (36:1) and `g1/test_category_assets` (4:2) remain outside `npm test`.

### 1.5 Production configuration facts (status-only probes, no bodies)

- Rules: **prod runs different rules than repo** — 10 sensitive collections answer 200 to anonymous (`evidence-remed-c1-prod-probes.log`) ⇒ **R-1 is the #1 blocker**.
- Functions: all probed real names + root → **404**; Admin API → 401 ⇒ **R-2 not deployed**.
- `system/launch` in prod → **404** (doc absent).
- `functions/.env` → **absent locally**; no secrets in repo (correct).
- PesaPal → not configured anywhere (`PAYMENTS_NOT_CONFIGURED` path).
- Domain: `sokohai.com` A=75.2.60.5; Netlify site linked outside repo (no site id in `netlify.toml`) ❓.

### 1.6 What must be preserved (do not rebuild/replace)

All business logic in `functions/*.js` (17,870 LOC), `firestore.rules` semantics, the vanilla-JS UI (152 modules), emulator test batteries, `local-server.js`, launch-gates fail-safe, C1–C4 remediation commits, evidence corpus, Netlify build pipeline (`build_dist --minify --check` + `build_seo`), Cloudinary + PesaPal integrations as-is.

---

## PART 2 — REMAINING-WORK INVENTORY (by area)

> IDs: `R-xx` = carried from the assessment roadmap (status refreshed here); `N-xx` = new items from this audit. Full schedule in Part 3.

### Authentication & account management
- 🔶 **R-0** push branch to GitHub / merge to `main` (owner approval) — prerequisite for any Netlify prod deploy of current work.
- ✅ email/Google/reset/verify implemented & tested locally · 🔶 prod authorized-domain/email delivery **UNVERIFIED**.
- ◐ account recovery journey exists (`r15_account_recovery` 9/0 standalone) — include in journey matrix.

### Profiles & account security
- ✅ profile, verification center, suspension/lifecycle (`sellerLifecycleChange`, `adminSetAccountStatus`) locally verified.
- 🔶 login-session management UI strings exist (`login_sessions` i18n) — session revocation across devices ❓ **UNVERIFIED** → task **N-12**.

### Social / communication
- ✅ chat, comments, groups, reactions locally; 🔶 prod triggers absent.
- 🔶 **R-14** chat suites (4) + `ad_card_styling` + `ads_visibility` + `post_cards` + `r16_group/identity/service` + `backfill` + `market_rails` flake: fix or formally quarantine (owner sign-off, never delete).

### Products / marketplace
- ✅ listings, variants, wholesale, POS, moderation, taxonomy (npm test green).
- 🔶 search backfill never run in prod (**N-08** after R-2).

### Orders / checkout / purchasing
- ✅ wallet pay path local (8/0); cart/checkout UI journeys in e2e s1–s9 (green).
- 🔶 real-backend journey (R-15 subset) pending staging deploy.

### SokoPay wallet / escrow / ledger
- ✅ server-authoritative implementation + rules deny client writes + triggers + reconcile tests.
- 🔶 **R-7/R-15** money journey on staging; **R-20** capped pilot with real ledger entries.

### PesaPal payments
- 🔶 **CREDS**: sandbox consumer key/secret, IPN URL/ID, redirect (`setup-status.js:21-24`); then **R-7** sandbox E2E → supervised micro-txn → production keys.
- ❌ invoicing module (decide: receipts-only for pilot = **N-13**).

### Invoicing & financial records
- ✅ ledger/audit/reports (`posReports`, `adminMoneyWatch`, `adminRevenue`) local.
- ❌ user-facing invoicing (see above) — scope decision.

### Seller & buyer workflows
- ✅ Business OS (87/0 stage1a + browser suites), seller lifecycle, buyer dashboard contracts.

### Cloudinary media
- 🔶 **R-3**: close unsigned uploads **server-side** (preset settings = CREDS) + deploy `uploadSignature`.

### Notifications & messaging
- 🔶 **R-5**: VAPID key pair + `SKH_PUSH_ENABLED=1` + meta tag (CREDS/owner).

### Search, discovery, navigation
- ✅ local; 🔶 prod index + **N-08** backfill; SEO pages built at Netlify deploy.

### Permissions / rules
- ✅ local battery green; 🔶 **R-1** staging-then-prod deploy + re-probe (expect 403) + **R-12** remove hard-coded `rshabansaid@gmail.com` at `firestore.rules:31,39` (fold into same deploy).

### Backend functions
- ✅ code/inventory/local-server; 🔶 **R-2** staging-first deploy + smoke list (`adminWhoAmI`, `orderWalletPay`, `deliveryAccept`, `catalogSearchIndexProducts`, `pesapalCheckout` sandbox).

### DB integrity / consistency
- ✅ idempotency keys, single-use `pptx_`, ledger immutability, order triggers (tests green).
- 🔶 **N-09** post-deploy consistency probe (read-only) on staging data.

### Admin ops / governance
- ✅ admin portal (22/0), audit queries, roles, moderation; 🔶 prod audit trail absent until R-2.

### Fraud / abuse / sensitive ops
- ✅ rate limits (`audit-trail.js`), shill-bid block (phase10 M1), App Check code; 🔶 App Check **enforce** flag unset (owner decision), prod rate limiting active only after R-2 (code defaults ON — verified `:50`).

### Error handling & recovery
- ✅ circuit breakers (`00-bootstrap.js:254-290`), retry patterns, `clientErrorReport` impl.
- 🔶 **R-16** deploy + wire + uptime checks.

### Performance & scalability
- ◐ **R-10** — profiled; safe wins exhausted without contract changes; real work (critical CSS bundling requires contract-test changes, heavy-module idle deferral) pending decision + **R-17** load test.

### Monitoring / logging / ops visibility
- 🔶 **R-16** (error pipeline + uptime + `setup-status` in prod + `system_jobs` dashboards).

### Backups & DR
- 🔶 **R-7b** scheduled Firestore export + IAM + quarterly restore drill (OWNER); local drill ✅ 6/0.

### Production config / env / secrets
- 🔶 **N-01** create `functions/.env` template checklist (names only) for owner; **N-02** Netlify env (admin e-mails, canonical URL) verified; secrets never in repo ✅.

### Netlify / domain
- 🔶 **R-0** merge → auto-deploy; verify prod headers (`netlify.toml` HSTS ✅ in config, prod response ❓ **N-04** header probe).

### Legal / privacy / user-facing
- ✅ legal pages + privacy contracts in npm test; ◐ **N-14** verify live legal pages + cookie/consent posture on prod (no analytics tags found in html ✅).

### Additional discovered
- **N-03** master remediation deliverables pack (report, updated assessment, blockers doc, patch/diff, ZIPs) — **still not created** (verified absent).
- **N-05** formal14-journey matrix (wave 6) — partially covered by existing suites, not assembled as evidence.
- **N-06** CI green re-run on GitHub after push (needs auth).
- **N-07** quarantine list sign-off package for owner (R-14 evidence pack).
- **N-10** production `system/launch` doc creation (all-false) **before** any feature traffic.
- **N-11** post-deploy prod re-probes (C1 suite re-run against prod rules: expect 403).

---

## PART 3 — PRIORITIZED IMPLEMENTATION SCHEDULE

**Priority:** C = Critical (launch blocker) · H = High · M = Medium · L = Low
**Effort = engineering time** (person-hours/days) · **Calendar** = duration with staffing/owner assumptions (Part 6).

### Track A — OWNER / DEPLOYMENT (critical path; sequential)

| ID | Task | Status now | Needs to be done | Deps | Pri | Effort (eng) | Independent? | Testing / verification | Acceptance criteria |
|---|---|---|---|---|---|---|---|---|---|
| **R-0** | Publish remediation branch | 🔶 blocked (no remote auth here) | Owner: push `remediation/master-completion-20261129`, review, merge → `main` | — | **C** | 0.5 h owner | Yes | Netlify build green; `npm test` in CI | `main` = `d3fe364`+; Netlify deploy #N green |
| **R-4/C4** | modeData rules budget | ✅ **DONE** `c8b8531`+`d3fe364` | — (evidence phase10 7/0) | — | — | — | — | — | closed |
| **N-10** | Create prod `system/launch` (all false) | 🔶 | Owner writes doc in prod Firestore (or via staging-first) | — | **C** | 0.5 h owner | Yes | doc read-back; `adminSetupStatus` shows gates OFF | doc exists, all flags false |
| **R-1** | Deploy hardened rules+indexes staging→prod; remove R-12 email | 🔶 local-ready | `firebase deploy --only firestore:rules,firestore:indexes` staging first → probe → prod | R-0, N-10, C4 (done) | **C** | 2 h eng + 2 h owner | Sequential before R-2 | **re-run C1 probes on prod: all sensitive collections → 403**; rules suite on staged file | prod anonymous probes 403; `rshabansaid@gmail.com` gone from served rules |
| **R-2** | Deploy functions staging→prod | 🔶 code-ready | `firebase deploy --only functions` (Blaze plan required); smoke list | R-1, Blaze, `functions/.env` | **C** | 4 h eng + 3 h owner | After R-1 | smoke: `adminWhoAmI`, `orderWalletPay`, `deliveryAccept`, `catalogSearchIndexProducts`, `pesapalCheckout`(sandbox) return typed responses, not 404 | 5/5 smoke non-404; e2e s1–s9 against staging green |
| **R-16a** | Deploy monitoring functions + uptime | 🔶 impl | deploy included in R-2; add external uptime ping + `clientErrorReport` receive check | R-2 | **C** | 3 h | Parallel after R-2 | trigger test error → visible in `client_errors` (prod read via admin) | ≥1 real error ingested; uptime alert configured |
| **R-7b** | Scheduled Firestore export + IAM | 🔶 | OWNER: enable scheduled export + bucket IAM; document restore runbook | Blaze | **C** | 1 h owner + 2 h eng | Parallel | **restore drill on a copy**: import → row-count diff = 0 | dated export exists; drill report archived |

### Track B — CREDENTIALS & EXTERNAL SERVICES (parallel with A)

| ID | Task | Status | Done when | Deps | Pri | Effort | Independent? | Verification | Acceptance |
|---|---|---|---|---|---|---|---|---|---|
| **R-7i** | PesaPal sandbox CREDS | 🔶 | Owner obtains sandbox consumer key/secret + IPN id; fills `functions/.env` (never in git) | R-2 | **C** | 1 h owner | Yes (parallel) | `setup-status` all pesapal rows ok=true | checklist green in staging |
| **R-3** | Cloudinary preset lock | 🔶 | Owner: preset = signed-only + server max size; verify unsigned POST rejected | R-2 (uploadSignature) | **H** | 1 h owner + 1 h eng | Yes | unsigned upload → 401/403 from Cloudinary | unsigned rejected; signed path 11/0 suite still green |
| **R-5** | VAPID push | 🔶 | Generate key pair; set meta/`SKH_FCM_VAPID`, `SKH_PUSH_ENABLED=1` | R-2 | **H** | 2 h | Yes | browser: token registers; push suite against staging | token stored server-only; test push delivered |
| **N-02** | Netlify env & headers prod check | ❓ | Verify env vars (canonical URL, admin e-mails) + response headers on prod | R-0 | **H** | 1.5 h | Yes | curl prod: HSTS/nosniff present | headers match `netlify.toml` |
| **N-04** | Prod legal/privacy live check | ❓ | curl legal pages + privacy on prod | R-0 | **M** | 1 h | Yes | 200 + content hash vs build | pages live |

### Track C — LOCAL ENGINEERING (no deploy needed; parallel now)

| ID | Task | Status | Done when | Deps | Pri | Effort | Independent? | Verification | Acceptance |
|---|---|---|---|---|---|---|---|---|---|
| **N-03** | Master remediation deliverables pack | ❌ not started | Produce `SOKOHAI-MASTER-REMEDIATION-REPORT.md`, `SOKOHAI-UPDATED-SYSTEM-MATURITY-ASSESSMENT.md`, `SOKOHAI-REMAINING-BLOCKERS-AND-OWNER-ACTIONS.md`, full `git diff bf3787c..HEAD` patch, evidence ZIP, source ZIP, commit list | — | **C** | 8–12 h | **Yes — do first** | internal cross-check of every claim vs evidence paths |3 docs + patch + 2 ZIPs exist; every FIXED claim has an evidence path |
| **N-05** | Wave 6:14-journey E2E matrix | ◐ partial | Assemble & run the14 journeys (below) on emulator + staging; capture per-journey evidence incl. **unauthorized** variants | local now; staging for Gate-6 copy | **C** | 24–40 h | Mostly yes (staging legs wait for R-2) | journey scripts green; reuse `run.sh`, battery, new glue as needed | 14/14 journeys evidenced with role + negative cases |
| **N-07** | R-14 quarantine package | ◐ analysis done | Owner sign-off doc: fix list vs quarantine list (never delete); wire quarantine into CI scope | — | **H** | 6–8 h | Yes | `npm test` still green; quarantined tests run in separate CI job (non-blocking) | signed decision doc + CI job split |
| **R-10** | Performance improvements | ◐ profiled | Implement approved subset only: (a) critical-CSS bundling **requires** updating `test_desktop_layout`/`share_routes` contracts first (explicit rationale), (b) heavy-module idle-deferral with import/caller audit, (c) skeleton reserves for CLS <0.1; re-measure mobile/tablet/desktop | N-07 if contracts touched | **M** | 16–40 h | Partially (avoid contract edits until N-07) | before/after `measure_performance` JSON; no test regressions | LCP/CLS improve with evidence; no suite loses green |
| **R-18** | CSP report-only header | ❌ | Add `Content-Security-Policy-Report-Only` via Netlify; collect violations2 weeks | R-0 | **M** | 4–8 h | Yes | report endpoint receives entries; no enforced breakage | header live; violation log reviewed |
| **R-21** | axe/WCAG pass | ❌ | Run axe on key journeys; fix critical/serious only | — | **M** | 8–16 h | Yes | axe report:0 critical | report archived; criticals fixed |
| **R-17** | Load test | ❌ | Staging: feed, chat fan-out, auction burst (k6/autocannon); label all numbers | R-2 staging | **H** | 16–24 h | After R-2 | latency/err curves archived; **no scale claim without this** | report exists; bottlenecks listed |
| **N-12** | Session/security settings verification | ❓ | Verify password-change → old token revoked; sessions list accuracy | R-2 for prod | **M** | 4 h | Yes on emulator | old JWT rejected after password change | evidence log |
| **N-13** | Invoicing scope decision + receipts | ❌ | Owner decides: pilot = receipts only (recommended) vs build invoicing | — | **L** | 1 h decision (+8–16 h if build) | Yes | decision recorded in blockers doc | written scope decision |

### Track D — POST-DEPLOY VERIFICATION & MONEY PATH (sequential after A+B)

| ID | Task | Status | Done when | Deps | Pri | Effort | Verification | Acceptance |
|---|---|---|---|---|---|---|---|---|
| **N-11** | Prod re-probes (C1 suite vs prod) | 🔶 | Run status-only probes: sensitive collections → 403; functions smoke | R-1, R-2 | **C** | 2 h | probe log | matches local expectations |
| **R-7** | PesaPal sandbox E2E | 🔶 | checkout→IPN→settle→reconcile on **staging sandbox**; then supervised micro-transaction with caps; refund drill | R-2, R-7i, N-10 | **C** | 16–24 h | IPN row single-use; reconcile0 drift | full chain green with provider evidence |
| **R-15** | Staging money journeys | 🔶 | wallet purchase; escrow→dispute; delivery custody; auction win→pay; POS sale→void→reconcile — against **real backend** | R-2, N-05 | **C** | 16–24 h | per-journey logs | 5/5 green on staging |
| **N-09** | Consistency probe | ❌ | Nightly ledger-vs-orders checksum script on staging for7 days | R-2 | **H** | 4 h + calendar | zero mismatches7/7 nights | report |
| **R-19** | Independent re-audit | ◐ (pre-remediation audit done) | Re-run assessment probes + transaction rehearsal + CI status → updated assessment (deliverable) | R-1,R-2,R-7 | **H** | 8–12 h | new score with method | `SOKOHAI-UPDATED-…ASSESSMENT.md` |
| **R-20** | Controlled pilot | ❌ | Capped pilot (payment caps on via `system/config.pilotLimits`), payments ON only after R-7 | all gates 1–5 | **C** | 8 h + calendar | pilot checklist | Gate 6 signed |
| **N-06** | CI green re-run | 🔶 | After R-0: trigger GH Actions; confirm `test`+`emulator`+`e2e` green | R-0 | **H** | 1 h | run links |3 required jobs green |

---

### The14 journeys (N-05 matrix — registration → admin moderation, roles + unauthorized)

| # | Journey (happy path) | Negative/unauthorized case | Existing coverage |
|---|---|---|---|
| J1 | Buyer registers → verifies email → login → profile | wrong password; unverified action blocked | `auth_ui` 20/0 ✅ |
| J2 | Seller registers → store setup → product create → **admin moderates** → published | non-moderator moderation denied | partial (admin portal 22/0, rules) |
| J3 | Guest browse/search/filter → product detail | draft/hidden product403 for non-owner | battery + rules |
| J4 | Cart → checkout → order created → seller sees order | cross-user order read denied (non-party) | s1–s9 green ✅ |
| J5 | Wallet: admin credit → buyer pays order → escrow hold → confirm delivery → release → ledger balanced | buyer cannot self-release early; direct ledger write denied | `order_wallet_pay` 8/0, dispute 7/0, rules |
| J6 | PesaPal sandbox: checkout → IPN → settle → reconcile | forged IPN rejected (re-verify) | **blocked on R-7i** |
| J7 | Buyer dispute → admin resolve → refund/adjust | non-participant dispute denied | dispute 7/0 |
| J8 | Negotiation offer → counter → accept → order | cross-user negotiation action denied | nego suites ✅ |
| J9 | Auction: config → bids → anti-snipe → winner → pay-by-deadline | seller shill bid blocked; unpaid winner cannot claim | phase10 M1/M2, winner tests J1–J8 ✅ |
| J10 | Price drop: config → claim → first-claim/backup winner | post-participation config lock (M6) | phase10 M6 ✅ + pricedrop tests |
| J11 | Group buy: config → joins → commit → complete → order | post-join config lock (M7); join idempotency | phase10 M3/M7 ✅; r16 group flaky → N-07 |
| J12 | Delivery: offer → accept → token → custody → complete | token reuse/revoke; cross-user delivery denied | routing/delivery suites ✅; prod blocked R-2 |
| J13 | Chat: send → rate-limited → block/report works | cross-conversation read denied | chat suites **quarantine/fix → N-07** |
| J14 | Admin: role change → audit query → money watch → system config audit | non-admin everything denied (authz matrix) | admin authz matrix ✅ |

---

## PART 4 — PRODUCTION READINESS GATES

**Gate 1 — Core Functionality**
*Evidence:* (a) `npm test` EXIT=0 on `main` post-merge; (b) `run.sh` e2e EXIT=0 against **staging**; (c) journeys J1–J5, J8–J13 green on staging with real callables (non-404); (d) auth UI20/0. *UI-only tests do not count — each journey must show server response evidence (callable requestId/audit rows).*

**Gate 2 — Financial Integrity**
*Evidence:* (a) `order_wallet_pay` 8/0, `dispute` 7/0, `finance_reconcile` 10/0, phase10 7/0 **re-run post-deploy**; (b) staging: escrow hold→release with `wallet_ledger` rows matching `escrow_holds` (script diff = 0); (c) PesaPal sandbox chain: IPN verified via provider API, `pptx_` single-use enforced (second settle refused), reconcile sweep0 drift; (d) 7-night `N-09` checksum = 0; (e) duplicate-callback test: replayed IPN produces no second ledger row.

**Gate 3 — Security & Data Integrity**
*Evidence:* (a) prod C1 probes: sensitive collections **403** (post R-1); (b) rules suite 84/0 + battery 87/87 + gates 25/0 re-run on the deployed rules file (byte-equal to repo); (c) privilege-escalation probes (non-admin → admin callables) denied with typed errors; (d) R-12 email removed from served rules; (e) App Check posture decided & documented (enforce on/off with rationale).

**Gate 4 — Integration & Reliability**
*Evidence:* (a) Cloudinary: unsigned upload rejected server-side, signed path green (11/0); (b) push: token registers + delivered test notification (R-5); (c) `clientErrorReport` ingests a forced error; (d) uptime monitor ≥7 days green; (e) sweep jobs observed running on schedule (auction/reservation/reconcile logs); (f) circuit-breaker behavior verified against an intentionally stopped staging function.

**Gate 5 — Production Deployment**
*Evidence:* (a) Blaze plan active (owner screenshot/billing) with budget alert set; (b) `functions/.env` complete per `setup-status` checklist (all rows ok except explicitly optional); (c) Netlify deploy green + headers probed (N-02); (d) `system/launch` exists (all false → enable per pilot scope); (e) scheduled export running (R-7b) + one restore drill passed; (f) CI green on GitHub (N-06); (g) secrets audit: no keys in git history.

**Gate 6 — Final Live Verification**
*Evidence:* (a) 14/14 journeys (Part 3) executed against **production project** with test accounts; (b) one supervised real PesaPal micro-transaction (TSh-capped) through full escrow; (c) rollback drill: flip a feature flag/launch gate off → traffic unaffected, documented timing; (d) R-19 re-audit report with score + method; (e) owner sign-off on quarantine list (N-07) and pilot caps (`pilotLimits`).

---

## PART 5 — RISK REGISTER

| # | Risk | Sev | Likely | Mitigation | Verification |
|---|---|---|---|---|---|
| K1 | **Prod rules exposure** (10 collections public-200 today) leaks private data pre-R-1 | 🔴 Critical | **Certain now** | R-1 as first deploy; rotate/notify if data exposed; owner containment plan already documented | C1 prod probes → 403 |
| K2 | Functions undeployed → money paths dead in prod (silent "server down" UX) | 🔴 Critical | Certain now | R-2 staging-first with smoke list; launch gates default OFF to fail safe | smoke 5/5 non-404 |
| K3 | Financial inconsistency during first live runs (double release, replayed IPN) | 🔴 Critical | Medium | single-use keys + IPN re-verify already coded; caps (`pilotLimits`);7-day checksum; supervised micro-txn | Gate 2 evidence (b–e) |
| K4 | Authz regression after rules deploy (over/under-permissive) | 🔴 High | Medium | staged rules byte-diff vs repo; full battery on staged file before prod | battery 87/87 + C1 on staged |
| K5 | Missing credentials (PesaPal/VAPID/Cloudinary preset) stall launch | 🟠 High | High | Track B parallel from day 1; blockers doc lists exact keys | `setup-status` all green |
| K6 | Blaze cost exposure uncontrolled | 🟠 Med | Medium | budget alerts; spend caps (Sep-2026 feature covers Functions); quotas noted (50k reads/day free) | billing alert screenshot |
| K7 | Prod≠local environment drift (region, env vars, indexes) | 🟠 High | Medium | staging project = same `firebase.json`; index deploy with rules; env checklist | staging e2e green |
| K8 | Data loss / no restore in prod | 🔴 Critical | Medium | R-7b scheduled export + **restore drill** (not just backup) | drill report row-count=0 diff |
| K9 | Chat/ads/r16 flaky tests mask real regressions (quarantine abuse) | 🟡 Med | Medium | N-07 owner-signed quarantine; quarantined tests still run non-blocking; never delete | CI job split evidence |
| K10 | Performance launch-blocker perception (LCP ~9 s local-throttled) | 🟡 Med | Medium | R-10 approved subset + measure on prod URL (minified) before judging | perf JSON before/after |
| K11 | Live-video scale claims without TURN/load test | 🟡 Med | Low | TURN doc owner action; explicit no-scale-claims (N=2 mesh only) until R-17 | report wording gate |
| K12 | Push/notifications silently dead (VAPID unset) | 🟡 Med | High | R-5 before Gate 4 | delivered test push |
| K13 | Merge conflicts/drift when pushing long-lived branch | 🟡 Med | Medium | R-0 early; rebase on `main` if moved; CI first run triage (N-06) | CI green |
| K14 | Scope creep: invoicing/new features sneak into launch | 🟡 Med | Medium | N-13 explicit scope decision; "receipts only" default | decision in blockers doc |

---

## PART 6 — COMPLETION, TIMELINE & DASHBOARD

### 6.1 Complete remaining-task list (counts)

- **Total tracked tasks: 43** (16 `R-xx` carried + 14 `N-xx` new + 13 journey J1–J14 counted inside N-05).
- **✅ Verified complete: 8** — C4 (`c8b8531`+`d3fe364`), C1 local suite (`cbbb4fe`), C3 CI-local (`dbcdc3f`), launch gates (`51ed440`), W4 mesh (`32235da`), payments audit, authz audit, perf measurement campaign.
- **🔶 Blocked (owner/creds/deploy): 14** — R-0, R-1, R-2, R-3, R-5, R-7i, R-7b, N-10, N-11, N-06, R-16a(deploys), Netlify prod checks, Blaze activation, GH auth.
- **⏳ Awaiting testing: 6** — N-05 journeys (staging legs), R-7, R-15, N-09, R-17, R-19.
- **🔨 Ready to start now (engineering, no deps): 7** — **N-03 deliverables**, N-05 emulator legs, N-07, R-18, R-21, N-12, N-13 decision.
- **Production launch blockers (critical):** K1 (rules), K2 (functions), R-7 creds, R-7b backup, N-10 launch doc, Blaze activation, Gate-6 evidence run.

### 6.2 Phase roadmap (calendar)

**Staffing assumption:** 1 full-time engineer (this workspace), owner ≈ 0.25 FTE (approvals, Firebase console, credentials), no second developer.

| Phase | Calendar | Contents | Exit |
|---|---|---|---|
| **P0 — Plan acceptance** | Day 0–1 | This roadmap approved | sign-off |
| **P1 — Deliverables + parallel eng** | Days 1–3 | **N-03**, N-07 pack, N-05 emulator legs, R-18/R-21 starts | docs + journey matrix (local) |
| **P2 — Owner deploy wave** | Days 2–8 (owner-driven) | R-0 → N-10 → R-1 (staging→prod) → Blaze → R-2 staging→prod; Track B creds in parallel | Gates 5(a–e) evidence begins |
| **P3 — Prod verification** | Days 6–12 | N-11 probes, N-06 CI, smoke, R-16 monitoring, R-7b export+drill, N-02/N-04 | Gates 1(partial), 3, 4(a,c–f), 5(f–g) |
| **P4 — Money path** | Days 8–18 | R-7i → R-7 sandbox E2E → R-15 staging journeys → N-097-day watch | Gate 2 |
| **P5 — Quality & journeys** | Days 10–22 (parallel) | N-05 all14 on staging, R-10 approved subset, R-17 load test, R-21 | Gates 1, 4(b), 6(a) staging |
| **P6 — Re-audit & pilot** | Days 18–30 | R-19 updated assessment, R-20 capped pilot (payments on after Gate 2), Gate 6 prod run | **Gate 6 signed → LIVE pilot** |

**Total engineering effort: ◇ ≈ 155–235 hours (≈ 20–30 engineer-days).** Owner effort: ≈ 12–18 hours spread across P2–P4.
**Realistic calendar: 4–6.5 weeks** to controlled pilot at 1 FTE; **~3 weeks best case** (owner items same-day, no rework); **8+ weeks** if owner/creds/Blaze slip — the schedule's true bottleneck is **owner actions and credentials, not engineering**.

### 6.3 Critical dependencies & bottlenecks

```
R-0 (push/merge) ─┬─► R-1 (rules, needs C4✅ + N-10) ─► R-2 (functions, needs Blaze + .env) ─┬─► N-11/R-16/R-7b
                  └─► N-02/N-04/N-06 (Netlify/CI checks)                                      └─► R-7 (PesaPal CREDS) ─► R-15 ─► Gate 2 ─► R-20 pilot
Owner parallel: R-3 Cloudinary · R-5 VAPID · R-7b IAM · quarantine sign-off (N-07)
Eng parallel from day 1: N-03 · N-05 local legs · R-18 · R-21 · N-12
```
**Bottlenecks ranked:** (1) owner push/merge + Blaze + rules/functions deploy approval, (2) PesaPal sandbox credentials, (3) staging environment availability, (4) quarantine sign-off before CI restructuring, (5) contract-test decisions for perf work.

### 6.4 Minimum requirements before real users (pre-Gate-6 floor)

1. R-1 rules live on prod (exposure closed) **and** N-10 launch doc present (features OFF by default).
2. R-2 functions live + smoke green (callers stop404-ing).
3. Backup export scheduled + one successful restore drill (R-7b).
4. Gate 3 security evidence attached (prod403 probes, battery on deployed rules).
5. Gate 2 wallet/escrow evidence on staging with caps; PesaPal either green on sandbox **or explicitly deferred** with wallet-only payments documented.
6. Monitoring ingesting real errors + uptime alert (R-16a).
7. Owner-signed quarantine list (N-07) so CI signal is trustworthy.
8. Admin e-mails/`SUPER_ADMIN_EMAILS` configured; emergency launch toggle tested in prod (all-off flip).

### 6.5 Recommended FIRST implementation task after approval

> **N-03 — Master remediation deliverables pack** (report + updated assessment + blockers/owner-actions doc + full git patch + evidence ZIPs). It is100 % independent, zero-risk, freezes verified evidence while owner items (R-0/N-10/R-1) are prepared, and every later gate references it. *Immediately parallel:* owner starts **R-0 push/merge**.

---

## EXECUTIVE SUMMARY (7 answers)

**1. Where exactly does SokoHai stand today?**
Locally **feature-complete and heavily verified, remotely undeployed**. Branch `d3fe364` (6 remediation commits above `main`) is green on every local gate: `npm test` (129 checks), rules 84/0, C1 39/0, phase10 7/0, battery 87/87, CI-e2e run.sh 0 fails, live-mesh 7/7. But **production is in a dangerous middle state**: hardened rules never deployed (10 sensitive collections public-200), all 134 functions 404, no `system/launch`, no PesaPal/VAPID/Cloudinary-preset credentials, no `functions/.env`, CI last recorded red (local fix committed, live re-run blocked), backup export not scheduled, invoicing not implemented, performance at LCP ≈9.2 s (throttled local), and the assessment's launch-gated score was **43/100** pre-remediation (updated score = R-19 after deploys).

**2. What are all the major remaining parts?**
Owner/deploy wave (R-0, N-10, R-1, R-2, Blaze), credentials (PesaPal sandbox, VAPID, Cloudinary preset, admin env), backup/export + restore drill (R-7b), monitoring (R-16), prod verification (N-11, N-06, N-02/N-04), money-path E2E (R-7, R-15, N-09), the14-journey matrix (N-05), quality items (R-14 quarantine, R-10 perf, R-18 CSP, R-21 a11y, R-17 load), deliverables pack (N-03), re-audit (R-19), capped pilot (R-20) — full list Part 3.

**3. What must be completed first?**
Engineering: **N-03 deliverables**. Owner (same day, parallel): **R-0 push/merge → N-10 all-false launch doc → R-1 rules deploy (staging→prod) → Blaze → R-2 functions deploy**. Everything meaningful in Gates 1–6 hangs off that chain; nothing before it can honestly be called "production readiness".

**4. How much engineering effort remains?**
**◇ ≈155–235 person-hours (≈20–30 engineer-days)** plus ≈12–18 owner hours. Calendar: **4–6.5 weeks to controlled pilot** at 1 FTE — stretched by owner/credential latency, not coding.

**5. What is the realistic path to production launch?**
Approve this plan → P1 deliverables+journeys (local) → P2 owner deploy wave with staging-first verification → P3 prod probes/monitoring/backups → P4 sandbox money path with 7-day consistency watch → P5 journey matrix + load test → P6 re-audit and **capped pilot** (payments only after Gate 2; caps via `pilotLimits`; launch flags stay false until each feature is evidenced).

**6. What are the biggest launch blockers?**
1) **Prod rules exposure (K1)** — private data readable anonymously today. 2) **Functions undeployed (K2)** — every server feature dead in prod. 3) **No restore capability in prod (K8)**. 4) **PesaPal credentials absent (K5)** — payments impossible. 5) **Blaze not activated (R-2 prerequisite)**. 6) **Untrustworthy test signal (K9)** until quarantine is signed. 7) **Monitoring/backup IAM owner items**.

**7. What is the very first implementation task we should authorize?**
**N-03: produce the master remediation deliverables pack** (3 documents + full git patch + evidence ZIPs) — zero risk, unblocks review — while the owner immediately starts **R-0 (push & merge the branch)** as the first owner action.

---

*Read-only compliance: this report is the only file created; no source code, config, migrations, deployments or hosted resources were modified; untracked local work preserved.*
