# SokoHai Admin Portal — Audit & Super Admin Provisioning (2026-12-24)

Branch: `feature/admin-superadmin-provisioning` (based on `main @ f758934`).
Scope: audit of the existing admin system from real code, then a safe, reviewable
one-time Super Admin bootstrap. **No production writes, role changes, or deploys were
made in this work.** No Super Admin e-mail is hard-coded anywhere; the request that
triggered this work still contained only the placeholder
`[WEKA EMAIL YANGU YA FIREBASE AUTH ILIYOTHIBITISHWA HAPA]`, and this workspace has no
Firebase credentials — the actual grant is an operator step (see D3).

## D1 — Completion per area (code evidence; runtime is NOT_VERIFIED without credentials)

| # | Area | Rating | Evidence / gap |
|---|------|--------|----------------|
| 1 | Portal & login | PARTIAL | `js/admin/portal.js` + `admin/index.html`: e-mail/password + Google sign-in, `browserSessionPersistence`, client session expiry (8 h absolute / 20 min idle → sign-out), TOTP MFA enrol + sign-in resolver, role taken from server `adminWhoAmI`, non-admins denied + signed out. Gap: production domain/Auth config unverified (D7); session expiry is client-side (server refresh tokens persist until revoked — portal sign-out on expiry is the control). |
| 2 | Roles & permissions | COMPLETE (code) | `functions/authz.js`: `superAdmin`, `admin`, scoped `financeAdmin/marketplaceAdmin/customerSupportAdmin(support)/moderationAdmin/securityAdmin` + permission map. Unverified e-mails never count. |
| 3 | Firebase Auth integration | PARTIAL | Sign-in/MFA flows implemented client-side; `requireMfa` checks `firebase.sign_in_second_factor` server-side. Depends on Identity Platform TOTP being enabled — console setting, NOT_VERIFIED. |
| 4 | Custom claims | COMPLETE (code) | Server-side only via Admin SDK: `adminSetRole`, `adminActivateMyClaims`, and the new bootstrap script. Rules read claims only ([D-05] e-mail is *not* authority in `firestore.rules`). |
| 5 | Firestore role docs | PARTIAL | Role state = custom claims + audit docs (`admin_audit_log`, `security_events`); no dedicated roles collection. `users.isApprovedAgent/agentApprovedBy` for agents. Acceptable pattern; noted, not changed. |
| 6 | Firestore Rules | COMPLETE (code) | `isAdmin()/isSuperAdmin()/isScopedAdmin()` claim-based; `admin_audit_log`/`security_events`/`audit_events` append-only (writes denied); narrow browser-written audit exception (`mod_*`/`promo_*`, strict schema, reason ≥ 5 chars); `system/{doc}` config writes superAdmin-only with `lastChangedBy` stamping. |
| 7 | Backend / callables | COMPLETE (code) | `functions/admin-authority.js` (agent approve/reject/status, account suspend, verification, trust badges w/ evidenceRef, listing moderation, escrow policy, audit query, whoami), + auction/group-buy admin, money-watch, search backfill, setup-status, media/orders/products/users audit triggers, location upsert (wired in `functions/index.js`). Sensitive actions: reason required + audit + mostly MFA-gated. |
| 8 | Super Admin provisioning | PARTIAL → implemented on this branch | Existing: env-policy self-activation (`adminActivateMyClaims`, audited, verified-e-mail only) + `adminSetRole` (superAdmin+MFA). Added here: one-time operator bootstrap script (below). Production grant BLOCKED until owner e-mail + credentials exist. |
| 9 | User management & suspension | COMPLETE (code) | Suspend disables the Auth user + revokes refresh tokens; self-suspend denied; only a Super Admin can suspend an admin. |
| 10 | Listing/service moderation | COMPLETE (code) | Server hide/restore + browser fallback w/ append-only audit; seller verification; trust badges require evidence reference. |
| 11 | Posts, reports, content | PARTIAL | `listing_reports`, `chatReports`, `support_requests` rules + portal sections (reports, chat-reports) exist; not every content surface was line-audited. |
| 12 | Orders / delivery / SokoPay / finance | COMPLETE (code) | `walletAdjust` (admin gate, self-credit denied, per-tx cap), `withdrawalResolve` (admin + optional dual approval from `system/config`), `escrowRelease` (buyer or admin; admin override needs reason ≥ 10 chars + audit; blocked during disputes), `finance-reconcile`. (Payments stay outside first-launch scope per owner decision; controls exist.) |
| 13 | Wallet / escrow / transactions | COMPLETE (code) | Ledger + escrow state covered by audit triggers (`auditWalletLedger`, `auditEscrowHolds`); rate-limited financial callables. |
| 14 | Notifications & support | PARTIAL | Support: `130-support-center.js`, support-request rate guard, `customerSupportAdmin` role. Notifications admin route is an "unavailable" placeholder in the portal. |
| 15 | Audit & security monitoring | COMPLETE (code) | Triple trail: `admin_audit_log` (append-only), `security_events`, unified `audit_events` (every callable outcome/denial + triggers); server rate limits; `adminSetupStatus` read-only checklist (booleans only). |
| 16 | Settings & config | PARTIAL | `system/{doc}` guarded as in #6; portal `settings` route is an unavailable placeholder (policy section in control center covers escrow). |
| 17 | Android / Web integration | PARTIAL | Admin is web-only at `admin.sokohai.com`; marketplace redirects there for owners (`js/app/01-market.js`). No native admin screen (WebView shell lives outside this repo) — NOT_VERIFIED on device. |

**Overall: ~85% code-complete. Production readiness is gated by operator actions (D8), not by missing code.**

Portal placeholder routes found (honest gaps, recommended follow-ups): `finance`,
`escrow`, `notifications`, `roles`, `settings` show "not available yet" UI. Role
management itself works inside the Accounts section (`98-admin-control-center.js` →
`adminSetRole`); finance actions exist as callables. Wiring those routes to the
existing views is a small follow-up, deliberately not bundled into this provisioning change.

## D2 — Does a Super Admin already exist?

**UNKNOWN — NOT_VERIFIED.** This workspace has no Firebase credentials, so production
claims cannot be listed from here. The existing system supports exactly two ways one
could already exist: (a) claims previously set via `adminSetRole`/`adminActivateMyClaims`
with `SUPER_ADMIN_EMAILS` configured, or (b) none yet. The new bootstrap script is safe
either way: it scans all Auth users first and **refuses to run if a Super Admin already
exists** (`--dry-run` shows this without writing).

## D3 — How the owner's e-mail gets the Super Admin role

Precondition: the owner has a Firebase Auth account whose e-mail is **verified**
(create it via normal sign-up if needed). Then, on a machine holding operator
credentials (ADC — never a key in Git), from the repo root:

```bash
node tools/provision-super-admin.mjs --email <OWNER-VERIFIED-EMAIL> --dry-run   # preview
node tools/provision-super-admin.mjs --email <OWNER-VERIFIED-EMAIL>             # one-time grant
```

The script verifies the account exists + e-mail verified → checks no Super Admin exists
→ sets `{admin:true, superAdmin:true, role:'superAdmin'}` (preserving other claims) via
the Admin SDK → revokes refresh tokens → writes an append-only `admin_audit_log` record
(`SUPER_ADMIN_BOOTSTRAPPED`, actor `operator-script`). Exit codes: `0` ok, `2` bad
target/args (nothing written), `3` bootstrap already closed (nothing written).
Use `--allow-existing` **only** to replace a lost Super Admin.

Alternative existing path (still valid): set `SUPER_ADMIN_EMAILS` in `functions/.env`,
deploy functions, sign in to the portal, and let `adminActivateMyClaims` materialise the
claims. Recommended order: run the script, confirm claims on a fresh sign-in, *then*
remove the e-mail from `SUPER_ADMIN_EMAILS` so the env door is closed too — claims persist.

## D4 — Login at admin.sokohai.com

1. Open `https://admin.sokohai.com` (marketplace owner link redirects there too).
2. Sign in with e-mail + password (or Google). Unknown URL knowledge alone is useless:
   without an admin role the portal denies access and signs the user out.
3. If the role requires MFA (admin-ish roles), enrol TOTP authenticator when prompted;
   thereafter every sign-in needs the 6-digit code (`sign_in_second_factor`).
4. The portal asks the server (`adminWhoAmI`); if claims are pending it offers the
   audited self-activation; then the dashboard opens with sections filtered by role
   (Super Admin sees all; scoped roles see only theirs).
5. Session auto-expires after 20 min idle / 8 h max (client sign-out); **Log out**
   ends the session browser-side and tokens should be treated as dead.
6. Privileged callables additionally require the second factor server-side (`requireMfa`).

## D5 — Files changed on this branch

- `tools/provision-super-admin.mjs` (new) — one-time bootstrap (above).
- `tools/test_super_admin_provisioning_logic.mjs` (new) — 12 pure-logic tests.
- `tools/test_super_admin_provisioning_emulator.mjs` (new) — 6 emulator e2e tests.
- `docs/ADMIN-PORTAL-AUDIT-2026-12-24.md` (new) — this report.

No client, rules, or functions code changed; existing tested behaviour is untouched.

## D6 — Tests (run 2026-12-24 in this workspace)

| Suite | Result |
|-------|--------|
| `test_super_admin_provisioning_logic.mjs` (new) | **12 passed, 0 failed** |
| `test_super_admin_provisioning_emulator.mjs` (new) | **6 passed, 0 failed** (verified/unverified/missing targets, dry-run writes nothing, grant+audit, closure refusal exit 3, idempotent re-run) |
| `test_admin_role_permissions.mjs` (existing) | 0 failures |
| `test_admin_control_center.mjs` (existing) | 24 passed, 0 failed |
| `test_admin_portal_separation_contract.mjs` (existing) | 0 failures |
| `test_admin_activate_claims_emulator.mjs` (existing) | 7 passed, 0 failed |
| `test_admin_authz_matrix_emulator.mjs` (existing) | 14 passed, 0 failed |
| `test_admin_agent_authority.mjs` (existing) | 9 passed, 0 failed |

## D7 — admin.sokohai.com hosting status

Repo-side: **configured**. `netlify.toml` redirects `admin.sokohai.com/` → `/admin/` and
`admin.sokohai.com/*` → `/admin/index.html`, returns 404 for `/admin` on the public
domains, and sets headers for `/admin/*`. Owner comments in the file already list the
required console actions. **NOT_VERIFIED** (needs the owner's consoles): Netlify domain
alias `admin.sokohai.com` attached, DNS pointing at Netlify, and `admin.sokohai.com`
added to Firebase Auth → Authorized domains. Firebase Hosting (`firebase.json`,
public `dist`) is the alternate host; confirm which one actually serves the domain.

## D8 — Config / deployment still needed (operator, in order)

1. Firebase console: enable **TOTP MFA** (Authentication → Multi-factor) — portal and
   `requireMfa` depend on it.
2. Netlify: add domain alias `admin.sokohai.com`; DNS for the subdomain.
3. Firebase Auth → Authorized domains: add `admin.sokohai.com`.
4. `functions/.env`: set `ADMIN_EMAILS` (and `SUPER_ADMIN_EMAILS` only if using the
   env-activation path), then deploy `functions` + `firestore.rules`.
5. Run the bootstrap script with ADC credentials (D3) using the owner's **real**
   verified Auth e-mail (to be supplied by the owner — never hard-code it anywhere).
6. Sign in at `admin.sokohai.com`, enrol TOTP, verify "Super Admin" in the UI; remove
   the e-mail from `SUPER_ADMIN_EMAILS` afterwards if used.
7. Optional hardening follow-ups: wire portal placeholder routes (`finance`, `roles`,
   `settings`, `notifications`) to existing views/callables; consider shorter server
   refresh-token lifetime policy.

---

## Completion pass (2026-12-24, follow-up) — gaps closed on this branch

Same branch (`feature/admin-superadmin-provisioning`, from `main @ f758934`). No
production writes, deploys, or identity-branch changes (`89d0022` stays separate).

**Code completed**
- **MFA hardening (server):** `requireMfa` now enforced on `walletAdjust` (admin acting
  on a wallet), `withdrawalResolve`, `escrowRelease` admin override, `adminResolveDispute`,
  `adminApproveOrderPrice`, `adminSetGroupBuyPolicy`, `adminSearchBackfill`,
  `locationAdminUpsert` — joining the existing MFA gates in `admin-authority.js`
  (roles, agents, suspend, verification, trust badges, listing moderation, escrow policy).
  Denials are audit-logged by `requireMfa` itself.
- **New callable `adminUserRole`** (superAdmin + MFA, read-only): returns an account's
  effective claims (role/admin/superAdmin/verified) for the Roles console. Exported from
  `functions/index.js`; covered by `tools/test_admin_user_role_emulator.mjs` (9/9).
- **Portal routes wired to real views** (no mocks): `finance` → finance console (live
  pending-withdrawal/open-dispute counts, audited `walletAdjust` form, recent SokoPay
  records); `escrow` → existing escrow-policy view (`cc:'policy'`, superAdmin-only server
  side); `roles` → new Roles console in `98-admin-control-center.js` (own role shown;
  superAdmin searches an account, reads current claims via `adminUserRole`, grants any
  scoped role or removes it via `adminSetRole`); `notifications` → admin list + send
  (rules reserve `admin` type/ids to admins); `settings` → superAdmin-only editor for
  `system/config` safeguards (`dualApprovalMin`, pilot caps) with the stamped browser
  write the rules require; the `systemConfigAudit` trigger copies changes to the audit log.
- **Android WebView:** navigation allowlist (`isTrustedMarketplaceUrl` +
  `SokoHaiNavHost` deep links) now admits `admin.sokohai.com` (https/443 from a
  sokohai.com-configured WebView). The native bridge is **unchanged** —
  `SokoHaiWebBridge.ALLOWED_ORIGINS` remains sokohai.com/www only, so the portal gets
  no native capabilities. Unit test added; **NOT_VERIFIED here — no Android SDK in this
  workspace** (`./gradlew` cannot run); run on an SDK machine/device.
- **Provisioning script hardened:** audit record id is now unique per run (append-only,
  never overwritten) and claims are re-read and verified after writing.

**Security review (this pass)**
- No frontend-only authorization: every new UI surface calls guarded callables or
  rules-enforced writes; role changes require server-verified superAdmin + MFA.
- No self-promotion/removal path added; `adminSetRole` unchanged (verified-e-mail only,
  self-removal denied, audited).
- Secrets scan over tracked files: no private keys/service accounts/tokens; no hard-coded
  admin e-mail in portal/98 code; `.env` remains gitignored.

**Tests (actual results, this workspace)**
- New/updated: provisioning logic 12/12 · provisioning emulator 6/6 · adminUserRole+MFA
  gates 9/9 · portal separation contract 0 failures.
- Admin battery: role permissions 0 failures · control center 24/24 · activate-claims 7/7 ·
  authz matrix 14/14 · agent authority 9/9 · trust badges 36/36 · dispute lifecycle 7/7 ·
  wallet-escrow verification 44/44 · order wallet pay 9/9 · commerce modes 13/13 ·
  group-buy lifecycle 12/12 · auction admin 11/11 · callables G-1 28/28 · G-1b 11/11 ·
  R16 fixes 9/9 · triggers/schedules 22/22 · payment fail-closed 5/5 · phase1 security 57/57.
- Full non-emulator regression (`test:inventory`, 143 segments run individually):
  **140 passed, 3 failed** — the 3 failures are Playwright browser binary missing in this
  sandbox (expects chromium 1248, installed 1243): `test_android_download_banner`,
  `test_chat_hub_scroll`, `test_android_webview_push_route` (all crash at
  `chromium.launch()`, before app code). `test_admin_portal_browser` has the same
  environment block. Re-run those four where Playwright browsers are installed.
- Pre-existing `main` test drift aligned (test-only, production behavior verified
  unchanged): chat-contract regex window (500→900), client-security admin-gate
  expectation (portal redirect is main's design), services "all feed" regex (equivalent
  guard already on main). Verified via stash comparison: group-buy/G-1 suites were
  re-checked against a clean `main` tree before aligning their admin test tokens to the
  MFA policy.

**Still BLOCKED on operator (unchanged from D8):** TOTP MFA enablement and
`admin.sokohai.com` domain/DNS/Auth-authorized-domain in the consoles; `functions/.env`
admin lists + deploy; running the bootstrap with the owner's real verified e-mail
(placeholder in the original request was never treated as an account); Android SDK
build/device test for the WebView change.
