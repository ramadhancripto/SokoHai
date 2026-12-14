# SokoPay and Chat Navigation Repair

**Date:** 2026-12-14
**Repository:** `/home/user/SokoHai`
**Branch:** `arena/sokohai-full-repair`
**Base HEAD:** `faceb6fce32daa5ca8170cd3c6f323007f0f90a9`
**Status:** Core repair changes committed on `arena/sokohai-full-repair` at `6df5d31a92bec0187f42afce3da5f65110873de3`; not pushed or deployed.

## What was repaired

### SokoPay

- Fixed the “Ona zote / View all” link in the live-tracking panel. It pointed at `index.html#`, so after running the tab-switch handler the browser could still navigate/reload back to the home page. It now stays in the current app and switches to Track.
- Made tab switching use an explicit tab-to-panel map. A missing or invalid destination now returns `false` and leaves the visible panel untouched, instead of hiding all panels and presenting a blank screen.
- Active sidebar state now follows the selected panel by stable button ID, and exposes `aria-current="page"` for accessibility.
- Replaced the SokoPay browser test’s fake `toggleSokoPayTab` with the actual handler extracted from `js/app/21-sokopay.js`. The test exercises all nine destinations and the corrected tracking link.

### Chat navigation

- Chat Calls/History previously used bare `history.pushState({ skhChatHub: ... })` entries. The shared navigation manager interpreted those as external/unrecognized history and could close the inbox or skip to an underlying page when the user pressed Back.
- Chat hub entries now preserve the shared app navigation snapshot, mark the Chat parent entry, and update the in-hub tab state. Popstate restores Chat, Calls, or History appropriately; Calls/History transitions are ignored by the shared modal reconciler while the inbox remains open.
- If Chat is closed, tagged Back/Forward entries are allowed through to the shared reconciler so normal overlay restoration remains possible.
- Browser coverage now tests Back and Forward between Chat and Calls while confirming the Chat module stays open.

## Files changed

- `html/14-sokopay.html` — prevent the tracking link from navigating/reloading to home.
- `index.html` — rebuilt from the HTML fragments using the repository build tool.
- `js/app/21-sokopay.js` — guarded, explicit SokoPay tab routing and accessible active state.
- `js/app/56-nav-back.js` — coordinate Chat tab history with global navigation.
- `js/app/141-chat-hub.js` — preserve shared history state and reconcile hub tabs on Back/Forward.
- `tools/test_sokopay_ui_browser.mjs` — exercise the real SokoPay tab handler, all destinations, invalid-tab behavior, and link navigation.
- `tools/test_chat_hub_browser.mjs` — cover browser Back/Forward within the Chat hub.

## Verification

- `npm test` — **exit 0**; full repository suite completed.
- `node tools/test_sokopay_ui_browser.mjs` — **439 passed, 0 failed**, across viewport widths 320–1920 px.
- `node tools/test_chat_hub_browser.mjs` — **210 passed, 0 failed**, across viewport widths 320–1280 px, including browser Back/Forward.
- `node tools/test_chat_e2e_journey.mjs` — **72 passed, 0 failed** using test fixtures.
- `node tools/test_chat_authority_contract.mjs` — **32 passed, 0 failed**.
- `node tools/verify_nav_chain.mjs` — **17 passed, 0 failed**.
- `node tools/test_global_white_system_contract.mjs` — **27 passed, 0 failed**.
- `python3 tools/build_html.py check` — exact generated HTML check passed.
- JavaScript syntax checks and `git diff --check` passed.

## Continuation and current regression status

The service-form/nav issue was continued after this targeted report was drafted. `js/app/24-ui-final.js` now positions the long mobile service form within the scrollable `#plusMenu`, matching the existing seller-form containment pattern. `tools/e2e-emulator/lib.cjs` waits for the HTTP response commit and then gates on explicit local-emulator readiness rather than waiting on the app's `DOMContentLoaded` event. This improves startup handling but does not certify the browser journey: the latest `test_nav_system.cjs` run still timed out at native `page.selectOption('#servGroupType')`; an earlier run timed out filling `#servHubTitle`. A focused diagnostic set the three service taxonomy values by dispatching change events, then confirmed Playwright `.fill()` could fill the off-screen title after scrolling; it did not submit a service, and the diagnostic later hung before post-fill inspection. No full navigation pass or service publish is claimed.

Latest reruns: `npm test` exited 0; SokoPay UI browser **439/439**; Chat Hub browser **210/210** after one transient first-run timeout; four local money emulator suites **46/46**. The mobile nav suite remains blocked; native APK build remains unverified because Gradle timed out after 600 seconds and Android SDK/config are absent. No provider payment was initiated, and no production deployment/push was performed.

## Scope and limitations

Browser coverage uses local markup and synthetic in-page fixtures; it does not make production Firebase writes, initiate real payments, or validate live provider integrations. No production Firebase configuration, rules, data, Functions, or credentials were changed. The existing static preview is not evidence of authenticated/backend behavior. Changes remain uncommitted on the existing repair branch for review; no deployment or push was performed.
