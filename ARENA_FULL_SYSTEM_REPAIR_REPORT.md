# SokoHai — Arena Full-System Repair Handover

**Date:** 2026-12-14 (Africa/Dar_es_Salaam)
**Repository:** `ramadhancripto/SokoHai`
**Firebase target:** `sokonet-3b847` / `europe-west1` (no production writes or deployments performed)
**Android package:** `com.sokohai.app`
**Base:** `main` at `cd1b03e4cc2d750d965132d701775db3e129a471`
**Implementation branch:** `arena/sokohai-full-repair`
**Implementation commit:** `6df5d31a92bec0187f42afce3da5f65110873de3`
**Remote status:** not pushed; no authenticated GitHub connector is available in this session. Public clone and read-only GitHub API inspection succeeded.

## Executive status

This is an implementation handover, not a claim that every production workflow is now fully verified. The checked-out `main` was current at clone time and clean. I implemented targeted repairs in the existing code, added regression coverage, ran the repository's full `npm test` script, ran browser tests against local UI fixtures, and ran money suites against the **`demo-sokohai` Firebase Emulator**. No Firebase deploy, real payment, production migration, production rules change, credential update, APK upload, or push was done.

### Continuation update — 2026-12-14 (latest)

- Starting repair branch HEAD: `faceb6fce32daa5ca8170cd3c6f323007f0f90a9`; branch remains `arena/sokohai-full-repair`.
- Added a mobile layout treatment for the long service form, mirroring the existing seller form containment strategy: on narrow viewports the service form is positioned within the scrollable `#plusMenu` rather than centered as a viewport-fixed card. The navigation browser test now waits for the local app response commit and then checks actual emulator readiness, and the welcome wait remains 10 seconds.
- **The service/navigation E2E is still blocked and not passed.** A previous run reached the service title and timed out filling `#servHubTitle`; after the latest changes, a fresh run stopped earlier at native `page.selectOption('#servGroupType')` (30-second timeout). Focused diagnostics show the service form is contained within the 390×844 viewport (`#serviceForm` 374×727, group select y≈213). After choosing group/category/subcategory by dispatching their change events, the title field lay below the viewport (y≈1166); Playwright `.fill()` on that field did succeed, indicating the form's internal scrolling can bring it into view. The diagnostic then hung before post-fill inspection and did not submit a service. Native select action and full end-to-end service publishing remain unverified; do not count this as a navigation pass.
- `npm test`: **exit 0** on the current source, including generated HTML consistency checks. Changed JS/CJS/MJS syntax checks, `python3 tools/build_html.py check`, and `git diff --check` also passed.
- Updated SokoPay Chromium UI test: **439 passed, 0 failed** across 10 widths (320–1920 px). Chat Hub browser test initially timed out clicking `Makundi` at 320px; an immediate isolated reproduction and full sequential rerun both passed. Latest full Chat Hub result: **210 passed, 0 failed** across 6 widths (320–1280 px).
- Local money emulator suites from this continuation: money rules **16/16**, escrow concurrency **7/7**, pilot ops **13/13**, finance reconciliation **10/10** (46/46 total). PesaPal was stubbed; these are not provider payment tests.
- JDK 21 is now available and Gradle reports Gradle 8.11.1 on Temurin 21.0.13. The Android debug build was attempted with that JDK but the command timed out after 600 seconds while Gradle was configuring; no APK output was found. `native-app/google-services.json` remains absent, `adb` is not installed, so an installable/verified APK cannot be produced here without inventing config or toolchain.
- Authorized read-only deployed Functions inspection remains blocked: Firebase CLI returned `Failed to authenticate, have you run firebase login?`. No deployment was attempted. GitHub read-only checks previously found no APK release/artifact (six retained `e2e-results` artifacts only).
- No payment-request implementation was found for `paymentRequest`, `payment_request`, `walletTransfer`, `transferWallet`, or `sokopayRequest` in `functions/` or `js/app/`. Do not represent this lifecycle as implemented or tested.

- **Root cause of the reported “one page/product form only” behavior:** port 4175 was serving `tools/product_preview_server.mjs`, a product-builder fixture that strips the application's scripts and auto-opens `previewSeller()`. It was never the full SokoHai application; product/service navigation could not work there.
- Replaced the 4175 fixture with `functions/local-server.js` in the full-app mode, bound for the Arena preview and configured with `SKH_PREVIEW_PROXY=1` plus **only** `demo-sokohai` Auth/Firestore emulators. The preview SDK copies are isolated in `/home/user/sokohai-preview-vendor`; no production credentials or real payment service are used. Server startup reports 168 local callable handlers, and curl checks returned HTTP 200 for the full app, injected emulator/import-map config, Auth proxy, Firestore proxy, and both SDK vendor routes. A direct Playwright boot saw the full script graph and `firebaseEnv: emulator`; no `#skhEnvBlocked` screen appeared. A standalone browser sign-in interaction did not complete and timed out, so end-user login/click journeys through the exposed HTTPS preview are **not yet verified**. The previous product-only preview is stopped.

### Continuation update — listing media fit and compact rails (2026-12-14)

- Follow-up visual correction: the first intrinsic-height pass made tall portraits dominate rail cards and showed too few posts at once. Listing cards now use a responsive, height-bounded media area (not a fixed aspect ratio); each source photo scales proportionally with `object-fit: contain`, so the complete image stays visible without distortion or crop. Rail card widths are reduced at phone/tablet/desktop breakpoints to show more listings per row. A further fix explicitly sets widths for the Home `Huduma` and `Usafiri` `.shx-rail-row` cards: switching those rows from CSS Grid to flex had left their card width auto, which could make one post occupy the row. They now use the same compact width steps as the product row. Product/service/transport detail galleries remain natural-height. Recommendations, discovery product posts, product suggestions, owner/seller cards and group/community media retain the non-cropping policy. No production records, ranking, order, navigation or handlers were replaced or modified.
- `tools/test_market_rails_browser.mjs` exercises actual marketplace and Home service/transport card builders and current styles in Chromium with controlled SVG fixtures (portrait 300×500, landscape 500×300, square 300×300); it does not modify or substitute app/session/production data. The detail-gallery check invokes the production `skhRenderProductGalleryMedia` helper with additional portrait/landscape/square fixtures. All eight required widths were verified: the integrated run passed 320–1280px; the 1440px leg also passed separately after the full-page screenshot step timed out. Checks cover source-image proportions, full containment inside bounded media, equal widths/heights for the service and transport Home rows, visible card counts (3 per rail at phone widths; 5–6 at wider widths), horizontal scroll where listings overflow, no page-level overflow, and card activation.
- Visual screenshots: `test-artifacts/home-services-390.png` and `test-artifacts/home-transport-390.png` directly show the two corrected Home rows with three cards visible; `test-artifacts/listing-intrinsic-390.png` and `test-artifacts/listing-intrinsic-1440.png` show the general rails. Portrait, landscape and square fixture images remain whole and undistorted. These are controlled renderer fixtures, not screenshots of signed-in real customer listings. The actual production detail helper is ratio-tested in-browser, but the complete signed-in `openProduct` journey and Firestore-backed seller/community/profile/post variants remain unverified; the emulator preview sign-in previously timed out. Do not treat fixture screenshots as live-data verification.
- Regression evidence after the compact-row CSS: `npm test` passed (exit 0); `tools/test_product_card_visual.mjs` passed 23/23, `tools/test_market_visual_contract.mjs` passed 12/12, and `tools/test_logistics_market.mjs` passed 30/30. Modified JS files passed `node --check`; `git diff --check` passed. Service/transport home-row browser assertions passed at 390px and 768px, plus all market rails passed at 320, 360, 390, 430, 768, 1024, 1280 and 1440px.
- Status: compact non-cropping source change and report are ready; real signed-in data variants remain a stated limitation.

The older sections below document earlier successful layers and historical attempts. Where this latest update differs, this update is authoritative for current continuation status.

The highest-impact new defect found was an empty Firestore error callback for the chat conversation-metadata listener. If that listener stopped, read receipts, typing/presence metadata could silently stop updating while the message listener still appeared healthy. The second repair makes the SokoPay mobile/tablet drawer behave as a modal keyboard-accessible dialog rather than allowing focus to escape behind it.

## 1. Actual fixes and files changed

| File | Change |
|---|---|
| `js/app/34-chat-core.js` | Replaced the empty conversation metadata `onSnapshot` error callback with a stale-conversation guarded handler. It logs through the existing chat diagnostics and shows a non-blocking warning with an actionable **Unganisha tena** button. The warning is removed when the listener reconnects or a new conversation opens. It does not mark the message stream failed or disable sending. DOM text is assigned with `textContent`; no user content is interpolated into markup. |
| `css/88-chat-hub.css` | Styled the chat metadata-sync warning and retry affordance, including keyboard-visible focus. |
| `js/app/143-sokopay-shell.js` | Added a keyboard focus trap while the mobile/tablet SokoPay sidebar is open; Escape behavior is retained. The element that opened the drawer receives focus again on close when still connected. Existing routes, handlers, history behavior, and money actions are unchanged. |
| `tools/test_chat_metadata_listener_error.mjs` | Added seven regression contract assertions for non-empty listener error handling, stale-token scoping, diagnostics, actionable retry, and visible focus styling. |
| `tools/test_sokopay_ui_browser.mjs` | Added keyboard wraparound assertions for Tab and Shift+Tab. Replaced the fixed 260ms drawer-animation wait with a state-based geometry wait to avoid false failures under CPU contention. |
| `package.json` | Added the new chat listener regression test to `test:chat-ui` and the main `npm test` sequence. No dependency or lockfile changes. |

No payment business logic or Firestore rules were changed in this implementation commit. Existing SokoPay handlers remain the authority for money actions.

## 2. Chat repairs verified

### New repair
- Metadata-listener failures are now visible, logged, scoped to the currently open conversation, and retryable. Message delivery and the composer remain independent.
- Regression contract: **7 passed, 0 failed**.

### Existing chat behavior exercised in this session
- Existing local jsdom journey using real chat modules and an in-memory Firestore fixture: **72 passed, 0 failed**. It includes opening a conversation, optimistic send/reconcile without duplicates, edit, search, drafts/typing/read markers, offer/counter/accept, group create/send/order, permission-denied fail-closed behavior, and conversation-switch isolation.
- Chat hub Chromium browser test: **198 passed, 0 failed** across 320, 360, 375, 390, 430, and 1280px widths.
- Chat conversation/composer Chromium test passed at **320×640, 390×844, 768×1024, and 1280×800**. It exercises conversation opening, direct/group keyboard activation, long text wrapping, composer controls, attachment routes, Escape/outside dismissal, simulated keyboard viewport geometry, and scrollable multiline input. Its test uses local UI and Firebase-shaped fixtures; it is not a live Firebase session.
- Chat header/action DOM suite: **28 passed, 0 failed**.
- Chat authority contract: **32/32 passed**.
- Firestore conversation-security emulator suite: **59 passed, 0 failed**.
- Conversation-list rules emulator suite: **8 passed, 0 failed**.
- Group chat rules emulator suite: **90 passed, 0 failed**.

These are separate layers: browser/DOM fixture tests, rules emulator tests, and a local in-memory journey. They do not constitute a two-device production messaging test or verify deployed FCM delivery.

## 3. SokoPay repairs and verification

### New repair
- The mobile/tablet SokoPay drawer now traps keyboard focus, wraps in both directions, and restores focus on dismissal. Escape, outside click, navigation close, and browser/Android Back behavior remain intact.

### Verification
- SokoPay UI Chromium suite: **239 passed, 0 failed** across 320, 360, 375, 390, 430, 768, 1024, 1280, 1440, and 1920px. It covers drawer open/close, nav selection and title, focus, transaction table/cards, filters, responsive overflow, and action buttons delegating to their existing handlers. UI actions use stubs for backend boundaries; this is not a payment provider test.
- Wallet/escrow fail-closed verification: **44 passed, 0 failed**. It checks that browser-side helpers do not move money, and that success/settlement depends on server-written ledger evidence.
- `orderWalletPay` emulator suite: **8 passed, 0 failed**, including ownership, price-change/underpriced rejection before debit, single debit/idempotent retry, insufficient funds, escrow settlement, and client-write denial.
- Dispute/refund lifecycle emulator suite: **7 passed, 0 failed**, including unauthorized/invalid dispute refusal, held funds during dispute, admin resolution, audit/ledger, and repeat-resolution no-op.
- PesaPal live/sandbox safety guard suite: **10 passed, 0 failed**. It verifies host validation and rejects live-provider use in the demo/staging context.

**Not verified:** real PesaPal sandbox payment/IPN round trip, deposits and withdrawals with provider credentials, production callback delivery, live reconciliation schedules, real bank/mobile-money payouts, production wallet reconciliation, or admin review in a deployed environment. No real payment was initiated. The current checkout still depends on actual Cloud Functions availability and valid provider configuration; successful UI appearance alone is not proof a payment settled.

## 4. Navigation coverage and limitations

### Tested
- SokoPay menu/tab destinations, mobile drawer, navigation close, Escape, outside click, and Back in the SokoPay browser suite.
- Chat inbox direct/group row opening, keyboard activation, conversation navigation, search, and Escape/outside popover closing in local browser/DOM suites.
- Route matcher: **30 passed, 0 failed**.
- Routing suite in the root battery: **184 passed, 0 failed**.
- Deep-link source assertions in `tools/test_deep_links_browser.mjs`: root service-worker registration and `<base href="/">` ordering passed.

### Not exhaustively verified
I did **not** interactively test every visible route, card, modal, drawer, admin page, buyer/seller journey, service/transport flow, call, profile setting, and mobile/desktop navigation entry in the full application. The full suite includes broad module contracts, but it is not a universal click-through browser audit.

The configured route/share/browser tests requiring the app server at `127.0.0.1:5055`, Firebase emulators, and `SKH_FIREBASE_SDK_DIR` were not available as configured. The deep-link browser test stopped with its explicit `BLOCKED: emulators + SKH_FIREBASE_SDK_DIR required` precondition; share-route and Business OS smoke tests could not connect to the separate 5055 server. These are environment-blocked, not counted as passing browser journeys.

## 5. Whole-system tests

- Full repository `npm test`: **exit 0**.
- The output contained **75 suite summary counters totaling 2,428 passed and 0 failed**. This is a sum of emitted per-suite counters, not a canonical unique test-runner total; some scripts do not print a structured count. The root script does not produce a global skipped-test total.
- `python3 tools/build_html.py check`: passed, `index.html` matches generated HTML byte-for-byte.
- `node tools/build_dist.mjs --check`: passed; 650 public files validated and the service-worker build hash was stamped in generated `dist/` only (ignored build output; not committed).
- `git diff --check`: passed.
- Changed JavaScript files and the new test passed `node --check`.
- A first parallel run of UI tests had transient animation-timing failures under concurrent browser load; repeat sequential runs passed. The drawer test now waits for the finished drawer geometry rather than sleeping a fixed duration.

### Firebase Emulator money/chat run
Using only `demo-sokohai` local Auth + Firestore emulators (never production), the combined suites completed successfully:
- Conversation rules: 8/8.
- Group-chat rules: 90/90.
- Wallet order payment: 8/8.
- Dispute/refund lifecycle: 7/7.
- Separate chat conversation-security suite: 59/59.

**Combined across these emulator runs: 172 passed, 0 failed.** Emulator permission-denied log lines are expected assertions for unauthorized operations. No production database was contacted by these test runs.

## 6. APKs and GitHub artifacts

### Current repository/API inspection
- No `.apk`/`.aab` is tracked in the cloned repository and no APK/AAB is present in the checkout.
- The public GitHub Releases API returned **no releases or release assets**.
- The public Actions Artifacts API showed six retained artifacts named `e2e-results`, not APKs. The most recent was created **2026-12-13**, artifact ID `16679463264`, associated with source commit `cd1b03e4cc2d750d965132d701775db3e129a471` (the cloned `main` HEAD). The repository has only `.github/workflows/ci.yml`; no APK build/release workflow was found.

### Prior APK evidence recorded in the repository (not re-obtained here)
`SOKOHAI_FULL_SYSTEM_COMPLETION_REPORT.md` records Android package `com.sokohai.app`, versionName `1.0.0`, versionCode `1`, minSdk 24, target/compileSdk 36. It documents builds on a different branch, `feature/system-completion-2026-12-06`, report HEAD `59dddd45e1aae9eddeb681ba779a2ff3b1cd74a7`:
- Earlier debug APK: SHA-256 `90ad9ff633eb62c6938ef041d8be14ef99f82d23953ba7774c07960abc653121`, 29,865,820 bytes.
- Later debug build: SHA-256 `73810604e36af78fe9ba32f8e8944da08b5582718925314d38a453c4b4bddb86`, 29,936,128 bytes.
- Release APK: unsigned; SHA-256 `f30b971b52b500b9e42efabda95e4077a1bb07a1184bdf9a75a0a525b947f40f`, 4,884,064 bytes.

Those files and build outputs are not in this checkout, so I could not independently re-hash or install them. The prior report gives the feature-branch HEAD present when it was written but does not establish an exact build-input commit for each APK. Do not treat the unsigned release as installable or publishable.

### Android build attempts in this session
An earlier attempt before repairing the Java environment failed because the then-configured Java installation did not expose `JAVA_COMPILER`. In the continuation, the extracted Temurin JDK 21 was selected explicitly and `./gradlew --version` confirmed Gradle 8.11.1 with Java 21. A subsequent `JAVA_HOME=/home/user/.cache/jdk21 ... ./gradlew :native-app:assembleDebug --no-daemon` ran for 600 seconds and timed out during Gradle configuration, with no APK output. This workspace also has no configured `ANDROID_HOME`/`ANDROID_SDK_ROOT`, no installed `adb`, and no `native-app/google-services.json`. No fake Firebase configuration or validation bypass was used. Release signing credentials are not available and no signing key was generated.

## 7. Security and production safety

- No `.env`, provider secret, private key, service account, or signing key was added, logged, or committed.
- No production Firebase rules/functions deployment, production data write, migration, payment, reconciliation, or APK publication was run.
- Emulator commands used the explicit demo project `demo-sokohai`.
- The chat warning is constructed with DOM APIs and `textContent`; the metadata error string itself is not rendered.
- No new vulnerability in money authorization was changed in this small implementation slice. The existing fail-closed wallet tests passed, but a full live production-security assessment was not repeated here.

## 8. Remaining work — prioritized

1. **Configure a dedicated Firebase staging project and deploy/verify only there**: chat callable/listener behavior, deposits/withdrawals, payment requests, escrow, IPN, delayed/duplicate/cancelled callbacks, reconciliation, admin review, push and Storage. Keep production untouched absent explicit approval.
2. **Android reproducible build**: provide the official `google-services.json` for the target Firebase project and a full supported JDK 21/Android toolchain. Build debug, inspect package/version/signature/hash, test on a physical Android device. Release requires owner-provided signing credentials and approval.
3. **Provider verification**: sandbox Pesapal credentials/IPN registration and sandbox callback round trip; never use live keys for this task. Verify provider delayed/duplicate/cancelled outcomes against the server ledger and escrow hold.
4. **Navigation E2E environment**: configure the repository's 5055 browser server, emulators, and SDK directory; run full share/deep-link, Business OS, mobile/desktop, admin, transport, service, seller/buyer, cart/checkout, call, and profile journeys. Record exact route inventory and outcomes.
5. **Production deployment status**: re-check current Cloud Function deployment state and external configuration via an authorized read-only production/staging audit. The prior repository report says a 2026-12-12 probe found functions unavailable and secrets empty; this session did not re-probe production, so treat that as historical evidence, not a current live claim.
6. Run the full CI/emulator/E2E matrix on the project-declared supported Node 22 toolchain (this workspace had Node `v20.20.2` and emitted engine warnings for some dependencies requiring Node 22/24).

## 9. Getting the source change and APK

The working tree is in `/home/user/SokoHai`, on local branch `arena/sokohai-full-repair`; the repair implementation is committed at `6df5d31a92bec0187f42afce3da5f65110873de3` and has not been pushed. A review patch can be applied to a clean clone at base commit `cd1b03e4cc2d750d965132d701775db3e129a471` with:

```sh
git clone --branch main https://github.com/ramadhancripto/SokoHai.git SokoHai
cd SokoHai
git checkout -b arena/sokohai-full-repair
git am /path/to/SokoHai-full-repair.patch
```

No updated APK was built in this session. To build after supplying the real, authorized Android Firebase config and toolchain, use `./gradlew :native-app:assembleDebug --no-daemon`; output should be under `native-app/build/outputs/apk/debug/`. For release, configure the owner's signing credentials through the project-supported `SKH_RELEASE_*` Gradle properties/environment variables; do not publish until signature, package, source version, and checksum have been verified.

### Continuation update — 2026-12-14 — Chat mobile tabs + SokoPay navigation

- Fixed Chat hub sizing so the modal and inbox are bounded to the device viewport (including `100dvh`), the three bottom tabs stay in their own non-shrinking flex row, and Chat/calls/history lists scroll within the remaining pane rather than carrying a large spacer beneath a potentially overlaying nav.
- Fixed SokoPay drawer history handling: drawer history entries now preserve the shared `skhNav` snapshot; Back closes the drawer in place, and closing the drawer after a section selection ignores its own popstate so the app navigator does not incorrectly reconcile to Home. Destination-to-section mapping and the drawer-close-on-selection flow remain intact.
- Added `tools/test_chat_hub_sokopay_mobile_fix.mjs` to the normal `npm test` chain. It checks all three Chat panes/nav/list scroll contract, and verifies every SokoPay menu key has its corresponding button, target area, and mapping.
- Verification: full `npm test` passed with the new contract test included; `npm run check:html`, focused Chat UI tests (28 + 7 passed), nav authority test (17 passed), and `git diff --check` passed. No live Firebase/payment flow or physical-device run was performed.
