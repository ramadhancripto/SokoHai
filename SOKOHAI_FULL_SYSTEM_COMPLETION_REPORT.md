# SokoHai — Full System Completion Report

Updated: 2026-12-12 · Project: SokoHai LIVE COMMERCE · Firebase `sokonet-3b847` (europe-west1) · Android `com.sokohai.app`
Branch `feature/system-completion-2026-12-06` · HEAD `59dddd4` · **Nothing was committed, pushed, deployed or uploaded, and no production data, rules, secrets or billing were changed.**

Evidence labels used below: **PROD** (read-only request to the real production service), **EMU** (local Firebase emulator, `demo-sokohai`), **LOCAL** (static, jsdom or Playwright run against a local fixture with stubbed Firebase objects), **BUILD** (Gradle, aapt/apksigner, DEX inspection).

---

## A. Executive summary

**SokoHai is not production-ready.** The website is live and reads real Firestore data, but **none of the 202 Cloud Functions are deployed**, so every server-side flow is unavailable in production: payments/SokoPay, wallet, orders, comments, push, admin claims and server ad delivery. Deploying them requires the Blaze plan, plus credentials that are currently empty: Pesapal keys and IPN ID, and all Cloudinary keys. Cross-network calls need a TURN provider. No Android device was available.

| Status | Items |
|---|---|
| Completed and verified this session | R8/Kotlin 2.2 fix (0 metadata warnings); missing ProGuard rules added (models and getters survive R8); App Check (Play Integrity) installed in release builds; `commentsPublish` crash fixed (EMU); FCM token leak on logout fixed; APK download system (Netlify 404 for missing files, APK content type, manifest-gated publishing, a build check that refuses to advertise an unpublished APK, banner version/size/build labels, a validating preparation tool); new debug APK built; **final release APK built on 2026-12-12 13:07 with every fix (logout, App Check, R8, keep rules) confirmed in its DEX and mapping**. |
| Partially completed | The release APK is **unsigned** (no keystore; you have not approved creating one), so it cannot be installed or published. |
| Blocked | Functions deployment (Blaze and your approval), push delivery, payments, TURN, device testing, signed release, APK publishing. |

## A4. SokoPay UI/UX modernization (2026-12-12, after `2ca8d2b`)

Presentation only: no payment, wallet, escrow or Firebase logic was rewritten. Every action calls the same existing handler (`toggleSokoPayTab`, `openSokoPayDeposit`, `requestWithdrawal`, `spScanQr`, `openCheckout`, `openUserPaymentModal`, `doLogout`, `openNotifications`).

**Files:**
- **New:** `css/89-sokopay-ds.css` (design system, loaded last), `js/app/143-sokopay-shell.js` (drawer, collapse, active page, Miamala list), `tools/test_sokopay_ui_browser.mjs`.
- **Changed:** `html/14-sokopay.html`, `js/app/17-hub.js`, `html/00-head.html`, `html/21-scripts.html`, `index.html` (rebuilt, byte-exact).
- Backups are in `_source_backups/20261212-sokopay-ui/`.

**Design system:**
- **Colours:** one green (`#12946f`), white/neutral surfaces, navy-charcoal text. Blue means info, orange pending, red errors, purple only "refunded".
- **Shapes:** cards 14px radius, buttons and inputs 10px, pills.
- **Text:** tabular numbers for money, visible focus rings, and status badges that always carry text (never colour alone).
- **Buttons:** `.sp-btn` with primary, secondary, tertiary, danger-ghost and link variants, 44px tall (36px small), with disabled states.

**Navigation:**
- **Desktop sidebar:** 42px items with title tooltips; the active item is solid green (it now wins over the inline colours `toggleSokoPayTab` writes).
- **Collapsed mode:** icon-only (72px), remembered per browser.
- **Order:** "Lipa Moja kwa Moja" moved next to "Lipa".
- **Footer:** Settings and **Toka** (the real `doLogout`) added.
- **Mobile/tablet (≤1024px):** the horizontal pill bar is replaced by a **left drawer** opened from a menu button. It has an overlay, closes on navigation, Escape, an outside tap or **Android/browser Back**, returns focus to the menu button, and contains every nav item plus the account card and logout.
- **Mobile header:** menu · page title · Rudi · notifications · profile. The welcome text appears only on Muhtasari.

**Dashboard:**
- **Summary cards:** four compact clickable cards (icon, label, value, status, link to Miamala or Fuatilia). They show **"—" while loading instead of "TZS 0"**; values come only from `updateSokoPayUIBalances`.
- **Layout:** the card grid and the action grid follow the **workspace width** (container query), so the right panel never squeezes them.
- **Actions:** primary Lipa / Unda Linki / Skani QR / Fuatilia; secondary Lipa Moja kwa Moja / Weka Pesa / Toa Pesa. The token/QR card uses the same button system.
- **Right panel:** its five pastel buttons are unified, and it's hidden below 1280px.

**Miamala:**
- Search, type (Nilizolipa / Nilizopokea / Duka), status (only statuses present in the data) and period filters.
- A desktop table and compact mobile cards, with Swahili status labels and loading, empty and no-results states.

**Honesty fixes:**
- Removed the Lipa page's fake KPI row ("Ulinzi wa SokoPay: Hai 100%", "Muda wa Malipo: Papo hapo", and two permanent "—").
- The pie chart drew invented `1000/1000/1000` with no data; it now draws nothing.
- Undated transactions were given the time "now"; they now show "—".
- The welcome text "Welcome back" became Swahili "Karibu tena, X!".

**Bugs fixed:**
- The sidebar help link had a broken `onclick` (quoting), so it was a dead link to `index.html#`; it's now a working button.
- The app's fixed bottom bar (z-index 4000) covered the bottom of SokoPay on phones, and its host overlay clipped the form 77px above the bottom. Both are handled while SokoPay is open.
- The header avatar ("Funga SokoPay") is now keyboard-operable.

**Tests:**
- `test_sokopay_ui_browser` (new, Chromium, real markup and CSS): **225 passed / 0 failed** at **320, 360, 375, 390, 430, 768, 1024, 1280, 1440 and 1920px**. It covers: no horizontal overflow or clipped controls; the bottom of the screen not covered by the app bar; the active item marked and green; KPI values exactly as written by the data layer; the grid following the workspace width; compact cards; button heights; the drawer (open, all items, logout, close on navigation, Escape, outside tap, Back); desktop collapse and expand; the Miamala table and cards with Swahili labels, the undated "—", and the type, search and date filters; buttons keeping their handlers.
- Full `npm test` chain: **129/133** (same 4 known: 3 Windows-only + deploy-preflight env files). Related suites all pass: white-system contracts 27/18/18, wallet/escrow verification 44/0, client security 102/0, static quality 36/0, no-fabricated-activity 4/0, desktop layout 9/0, system polish 14/0, buyer dashboard 26/0, language sweep 10/0, UI text 15/0, text privacy 57/0, chat e2e 72/0, XSS/CSP audit. The Netlify build gate `build_dist --minify --check` exits 0.

**Limitations:**
- The **Lipa, Unda Linki, Fuatilia, Escrow details, Migogoro and Mipangilio forms** keep their existing structure; they get the unified inputs, radii, focus and button styles only, not a re-layout. Double-submit protection and confirmations are whatever `21-sokopay.js` already does (not changed).
- `toggleSokoPayTab` is stood in by a DOM-equivalent in the browser test (the real one needs Firebase).
- Not tested on the device: the phone wasn't connected, and the WebView loads the live site, so the changes need a Netlify deploy.
- The disk was nearly full during this work (5 MB free). Only my own scratch DEX extractions were deleted (~186 MB).

## A3. Chat hub reorganization, small-phone composer and compact order summary (2026-12-12, after `31b4cd5`)

**Note on the design reference:** the "approved reference screenshot" mentioned in the brief was **not included** in the message, so this implements the written specification (header, search, chips, sections, FAB, Chat · Simu · Historia, composer, compact summary) on top of the existing SokoHai visual language. Visual details may need a follow-up pass against the screenshot.

**Feature inventory → destination (nothing removed):**

| Existing function | Source | Destination now |
|---|---|---|
| Conversation list, sorting (pinned first, then latest activity), unread counts, drafts, mute | `93-chat-inbox-repair.js` | **Chat** pane (unchanged data path); pinned marker + open arrow added |
| Category filters Zote/Watu/Makundi/Oda za Makundi/Zisizosomwa/Wanunuzi/Wauzaji/Wasafirishaji (+ existing Mawakala, Kumbukumbu) | same | Chat pane chip row (horizontal scroll, green active) |
| Sections Iliyobandikwa / Watu / Makundi / Order Groups | same | same; "Order Groups" renamed **Biashara / Oda za Makundi** |
| Inbox search | same | Chat pane; now **debounced 150 ms**, with a clear button (existing) |
| "+" menu: Mazungumzo mapya / Kikundi kipya / Chagua wanachama / Shiriki Bidhaa / Tangaza | `69-chat-groups.js` `skhSogaPlusMenu` | **Floating green + button** (same `#sogaPlusBtn` id and handler); removed from the header |
| Contact picker | `69-chat-groups.js` `[data-spm="contact"]` | Header **Watu** button (same delegated handler, no new logic) |
| Blocked users | `skhChatOpenBlockedUsers` | Header **⋮ Zaidi** menu |
| Archive (Kumbukumbu) | inbox tab `archive` | ⋮ menu (and still a chip) |
| Notification / push preferences | `openNotifications` + `126-push.js` panel | ⋮ menu → "Arifa na mipangilio ya push" |
| Close Chat | `closeModals()` | ⋮ menu + **Back** when already at the Chat root |
| Call records | `calls/{id}` (party-scoped by rules) | **Simu** tab: All / Zinazoingia / Zinazotoka / Ulizokosa, direction icon, audio/video, date/time, status, duration **only when real** (`answeredAt`→`endedAt`, newly recorded), **Piga tena** via the existing flow (open conversation → `skhChatCall(kind)`) |
| Communication activity | inbox conversations + call records | **Historia** tab: one dated timeline (Leo/Jana/date), filters Zote/Leo/Wiki hii/Mwezi huu/**Bidhaa & Oda**, search; rows open the real conversation; **no copied messages, no new collection** |
| Conversation header (back, avatar, name, audio, video, search, menu with profile/mute/archive/delete/block/report) | `06-modals-social.html`, `34-chat-core.js` | unchanged; compact on ≤430 px (Back label hidden, name ellipsis) |
| Typing, read receipts, drafts, reactions, forward, voice, attachments, emoji, product/order/offer cards | `34-chat-core.js`, `104-chat-shell.js` | unchanged |
| Product/service/transport context + Tazama/Duka/Hali ya Oda/Fuatilia + attached-product strip | `renderContextBar`, `skhRenderAttachedProduct` | **One compact summary** (see below) |

**Navigation:** Back (header) = close the ⋮ menu → leave Simu/Historia → clear search → reset the filter to Zote → close Chat (to the app page underneath). Simu/Historia push one `history` entry, so **browser Back and Android Back** (WebView `goBack`) return to Chat instead of leaving. A conversation opened from Simu/Historia returns to that tab. Opening the inbox again always starts on Chat.

**Composer (small phones):** the input font is 16 px and it grows to **4 lines**, then scrolls, but never above **25% of the visible height** (the Android keyboard viewport `--ch-vh`, so the last message stays visible). At ≤480 px controls are 48 px. At **≤400 px** there are **two rows**: input + send, then attach · emoji · mic · business as equal 40 px targets; nothing is hidden. Popover menus are capped to the space above the composer on their first frame (fixes a one-frame overflow found by the test).

**Compact product/order summary** (`js/app/142-chat-context-summary.js`):
- **Default:** one row with the thumbnail, name and price from the existing card, plus the **real order status + quantity** read once from `orders/{orderId}` (party-scoped rules) and an expand chevron.
- **Expanded:** all existing actions (Tazama/Duka/Hali ya Oda/Fuatilia), plus the order fields that exist: number, product, quantity, unit price, total, payment, status, delivery fee, address. **Rows for missing fields are not shown; nothing is computed or invented.** A read failure says so.
- **De-duplication:** if the attached-product strip is the same item, it folds into the summary with its remove (×) kept. Different items keep their own strip.
- The scroll position is preserved on expand/collapse, and the state is remembered per conversation for the session.

**Files:**
- **New:** `js/app/141-chat-hub.js`, `js/app/142-chat-context-summary.js`, `css/88-chat-hub.css`, `tools/test_chat_hub_browser.mjs`.
- **Changed:** `html/06-modals-social.html` (inbox shell), `html/00-head.html` and `html/21-scripts.html` (includes and cache versions), `index.html` (rebuilt, byte-exact with `build_html.py check`), `js/app/93-chat-inbox-repair.js` (debounce, read-only `skhInboxItems93`, render event, section label), `js/app/34-chat-core.js` (context card id + pair-guarded `related` handed to the summary + event), `js/app/105-calls.js` (`answeredAt`/`endedAt`), `js/app/104-chat-shell.js` (popover first-frame cap), `js/app/126-push.js` (**bug fix:** notification "Kata simu" called `hangup('notification')`, which would have written the invalid call state `notification`; now `hangup()` → `ended`), `tools/test_chat_conversations_browser.mjs` (a two-row composer contract replaces the single-row/round-button checks **only** at ≤400 px; all other checks are unchanged).
- Backups are in `_source_backups/20261212-chat-hub/`.

**Tests (actually run):**
- `test_chat_hub_browser` (new, Chromium, real index.html + CSS, fixture data with the app's shapes): **198 passed / 0 failed** at **320, 360, 375, 390, 430 and 1280 px**. It covers: no horizontal overflow on any tab; Back placement; title; FAB above the nav; three nav items; unread badge = real total; chips + green active; pinned first; the Makundi filter; Simu filters (all/in/out/missed); the real 2:05 duration only for the answered call; Back from Simu; Historia filters/search/open; Back clears search; summary status "Njiani · Idadi 2"; collapsed by default; no duplicate product; expanded rows only for existing fields; exactly one visible "Tazama Bidhaa"; collapse.
- `test_chat_conversations_browser`: **4/4** (320×640 incl. a 250 px keyboard inset, 390, 768, 1280).
- Full `npm test` chain: **129/133** (unchanged; the 4 are the known Windows-only path/symlink cases and the deploy-preflight env-file finding).
- Netlify build gate `build_dist --minify --check`: **exit 0** (JS token and CSS skeleton parity).
- Screenshots (local): `C:\tmp\skhshim\shots\chat-hub-<width>-{chat,calls,history,order}.png`.

**Not verified:**
- On the Samsung A16: the phone was disconnected, and the app loads the **live** site, so these web changes reach the phone only after a Netlify deploy (approval needed). Real keyboard behaviour on the device is therefore not tested.
- Live send/receive with two accounts (production writes).
- Calls connecting (needs TURN and deployed Functions).
- `test_chat_back_to_inbox`, `test_fullscreen_pages`, `test_chat_compact`, `test_calls_webrtc` and `test_chat_nego_cards` could not start because Playwright's bundled headless Chromium was missing; it was downloading at the time of writing (results below if completed).

## A2. Calls, push, permissions and download (2026-12-12, after commit `92cfe8f`)

**Root causes found:**
1. In the hybrid app the user signs in **inside the WebView**, so native `FirebaseAuth` has no user and the Android FCM token was **never registered** (native registration needs auth; web push does not run in a WebView). Android devices therefore received no pushes at all.
2. `sendIncomingCallPush` skipped **video** calls (`kind !== 'audio'`).
3. Incoming-call pushes carried a `notification` block, so in the background **Android drew a plain notification itself**: no Accept/Decline and no full-screen UI. The app code never ran.
4. Nothing told the callee's phone that a call was **answered, cancelled or missed**, so ringing could not be stopped and there was no missed-call notification.
5. Notification-centre pushes (orders, payments, alerts) had **no Android channel or tag**: they went to Android's "Miscellaneous" channel and a re-send could duplicate.
6. The web app ignored `callId`/notification taps (`pendingNotificationCallId` existed but was never used).
7. There was **no foreground service for ongoing calls** (Android stops background mic/camera). The only declared FGS (`dataSync`) was never started, so its permission was unneeded.
8. Permanently denied camera, microphone or location permissions had no route to Settings. The notification permission prompt component was never used.

**Implemented:**

| Area | Files | What |
|---|---|---|
| Web↔native bridge | `native-app/.../ui/web/SokoHaiWebBridge.kt` (new), `WebMarketplaceScreen.kt`, `native-app/build.gradle` (`androidx.webkit:webkit:1.12.1`) | `WebViewCompat.addWebMessageListener` object `SokoHaiNative`, injected **only** into main frames of `https://sokohai.com` / `https://www.sokohai.com`, with the origin re-checked per message and a 2 KB size cap. Only these messages exist: `hello`, `push:token`, `push:request-permission`, `push:open-settings`, `call:state`. Still no `addJavascriptInterface`. |
| Token register / refresh / unregister | `js/app/126-push.js`, `SokoHaiFirebaseMessagingService.kt`, `NativeBridgeEvents.kt` (new) | In the Android app the signed-in web session registers the native FCM token with **its own auth** (`pushRegisterToken`, platform `android`). This happens on sign-in and on load if already signed in. The Android 13+ permission dialog is shown **automatically once**, afterwards only from the "Arifa za simu" panel. `onNewToken` → bridge → web re-registers. Logout calls `pushUnregisterToken` for this account. Permission states are granted/default/denied/blocked; "blocked" shows a **Fungua Mipangilio** button that opens the app's notification settings. |
| Incoming calls | `CallNotifications.kt` (new), `SokoHaiFirebaseMessagingService.kt`, `MainActivity.kt`, `SokoHaiNavHost.kt`, `js/app/105-calls.js` | A data-only `incoming_call` (audio **and** video) shows a ringing notification on the new channel `sokohai_incoming_calls` (ringtone, vibration, private on the lock screen, 60 s timeout, insistent). It has **Pokea / Kataa** actions. On Android 14+ a **full-screen intent + `CallStyle`** is used only when `canUseFullScreenIntent()` is true; otherwise a heads-up notification with actions, plus a fallback if an OEM rejects `CallStyle`. Actions open `index.html?callId=…&callAction=accept|decline`, and the web call code answers or declines **that** call as soon as its offer arrives. `MainActivity` uses `setShowWhenLocked`/`setTurnScreenOn` only for call launches. `call_state` stops the ringing; `missed` posts a "Simu uliyokosa" notification (`sokohai_missed_calls`). |
| Ongoing call | `CallForegroundService.kt` (new, replaces `NotificationForegroundService.kt`), `AndroidManifest.xml` | Started only when the web call reports `active` (outgoing, connecting or connected) and stopped on end or cleanup. Type `microphone` (+`camera` for video when CAMERA is granted). It won't start without RECORD_AUDIO. The ongoing notification has **Kata simu**, which hangs up through the bridge. Manifest: `FOREGROUND_SERVICE_MICROPHONE` and `FOREGROUND_SERVICE_CAMERA` added; **`FOREGROUND_SERVICE_DATA_SYNC` and the dataSync service removed** (least privilege). |
| Permissions | `WebMarketplaceScreen.kt` | After a runtime request, any permission denied with `shouldShowRequestPermissionRationale=false` (permanently denied) shows an explanation and **Fungua Mipangilio** (app details settings). |
| Server push (not deployed) | `functions/push.js`, `tools/test_triggers_schedules_emulator.mjs` | Incoming call: data-only, `priority: high`, TTL 60 s, `kind`. New `sendCallStatePush` when a call leaves `ringing` (high priority, except `missed`, which is normal). Notification-centre pushes now carry `android.notification.channelId='sokohai_default'` and `tag='skh-notif-<id>'`; priority `high` only for chat, payments and delivery, `normal` otherwise. Chat stays tag `skh-chat-<conv>`, and the foreground handler reuses the server tag, so there are no duplicates. |
| Download | `tools/prepare_android_download.mjs`, `tools/build_dist.mjs`, `js/10-pwa-install.js`, `tools/test_android_download_banner.mjs` | The APK file is **versioned** (`downloads/sokohai-<version>-<code>.apk`), and the manifest includes `releaseDate`. The meta tag gets `data-date`. The banner reads **"Download SokoHai App"** with `Toleo X · N MB · dd/mm/yyyy`. `build_dist` now **refuses any non-release or debug-signed APK**. |

**Evidence:**
- Debug build `assembleDebug` exit 0 (BUILD SUCCESSFUL in 13m 44s). `native-app-debug.apk`: 29,936,128 B, 2026-12-12 14:07:56, SHA-256 `73810604e36af78fe9ba32f8e8944da08b5582718925314d38a453c4b4bddb86`.
- Emulator `test_triggers_schedules_emulator`: **22 passed / 0 failed**. New assertions: data-only + high priority incoming call; video rings; `call_state` on accepted and missed; Android channel, tag and priority; order pushes reach Android at normal priority.
- Download banner **21/0**; call signalling 20/0; chat e2e 72/0; chat authority 32/32; chat header 28/0; client security 102/0; static quality 36/0; text privacy 57/0; Netlify headers 7/0; UI text 15/0; callable names OK (78 vs 202 exports); XSS/CSP audit pass; Netlify build gate `build_dist --minify --check` exit 0.
- A debug APK manifest given to `build_dist` → exit 1, "refusing to publish a non-release APK".

**Not verified (truthfully):**
- **Physical device:** the phone was **disconnected** (`adb devices` empty) when the new APK was ready, so the new build is **not installed** and none of the new call, notification or permission behaviour has been run on a device.
- **Real FCM delivery and two-account calls:** they need the deployed Functions (`pushRegisterToken`, `pushOnIncomingCall`, `pushOnChatMessage`, `pushOnNotification`) with `SKH_PUSH_ENABLED=1`, a **second account and device**, and TURN for calls across networks.
- **Signed APK download/install:** there's no keystore, so no signed release exists.
- **Samsung background restrictions:** One UI can put apps in "Sleeping/Deep sleeping apps", which delays FCM. High-priority data messages are delivered while the app is not in "Deep sleeping". Users should set SokoHai to **Unrestricted** (Settings > Apps > SokoHai > Battery). The app does not request `REQUEST_IGNORE_BATTERY_OPTIMIZATIONS`, because Play policy restricts it for non-VoIP-core apps.

## B. Implementation record

| File | Change | Why | Verified by |
|---|---|---|---|
| `build.gradle` | `classpath 'com.android.tools:r8:8.13.25'` | The R8 bundled with AGP 8.9.1 cannot read Kotlin 2.2.20 metadata | BUILD: two release builds with exit 0 and **0** metadata warnings (previously many) |
| `native-app/proguard-rules.pro` (new) | Keeps Firestore models, getters/setters, constructors and enums; kotlinx.serialization; `@JavascriptInterface`; `kotlin.Metadata`; WebRTC; the FCM service; source line numbers | The file was referenced but missing. `set(profile)`, `set(order)` and `set(productWithId)` would have written obfuscated field names to production | BUILD: release DEX contains `Lcom/sokohai/app/mobile/data/model/{UserProfile,Message,Product};`, `getConversationId`, `getReadBy`, `getSellerId` |
| `native-app/.../SokoHaiApplication.kt` | Installs `PlayIntegrityAppCheckProviderFactory` when `!BuildConfig.DEBUG` | The App Check dependency was present but never installed, so callables would fail once enforcement is on | BUILD: debug DEX contains `PlayIntegrityAppCheckProviderFactory`. In the final release mapping, R8 **inlined** `PlayIntegrityAppCheckProviderFactory.create()` and `DefaultFirebaseAppCheck.installAppCheckProviderFactory()` into `SokoHaiApplication.onCreate()` (source line 64), and the provider `PlayIntegrityAppCheckProvider` is kept (`s8.c`). The factory wrapper is reported as `R8$$REMOVED$$CLASS$$602` because it was folded away, not because the call was dropped. **Enforcement unchanged (`APP_CHECK_ENFORCE=false`).** |
| `native-app/.../profile/ProfileViewModel.kt`, `ProfileScreen.kt` | Logout now runs `viewModel.logout()`: unregister the FCM token, then sign out. A failed unregister is logged and shown but doesn't block the sign-out. | Both logout buttons called `FirebaseAuth.signOut()` directly, so the previous account's token stayed registered and its notifications kept arriving on the device | BUILD: debug build exit 0; debug **and final release** DEX contain the new log string; release mapping shows `ProfileViewModel -> ec.g` |
| `functions/comments-reviews.js` | `const crypto = require('crypto');` | The import was lost when the module was split out; on Node 22 the global `crypto` is WebCrypto (no `createHash`), so every `commentsPublish` call threw | EMU: `test_comments_server_emulator` and `test_staging_callable_adapter_emulator` went from fail to **pass**. **Not deployed.** |
| `netlify.toml` | `/downloads/*` returns 404 (a real file still takes priority); `*.apk` served as `application/vnd.android.package-archive` + attachment + no-cache | Live `/downloads/sokohai.apk` returned the SPA `index.html` with HTTP 200 | LOCAL: TOML parses (18 redirects); `test_netlify_headers` **7/0**. Not live until a site deploy. |
| `tools/build_dist.mjs` | Publishes `downloads/<file>.apk` + `downloads/sokohai-android.json` **only** if the APK's size, SHA-256, ZIP signature and package (`com.sokohai.app`) match the manifest; `--check` fails if `skh-android-apk-url` advertises an APK that isn't in `dist/` | Prevents advertising a missing or invalid APK | LOCAL: valid manifest → published APK byte-identical (`cmp`), check passes (exit 0); tampered manifest → exit 1 "does not match its manifest". The advertise-without-publish rule was **not exercised** (it would have meant editing `index.html`). |
| `tools/prepare_android_download.mjs` (new) | Validates an APK with `aapt` and `apksigner` (package, version, signature). Refuses unsigned APKs, and debug APKs unless `--allow-debug`. Writes the APK and manifest into the git-ignored `downloads/`. Prints the meta tag but never edits `index.html` and never uploads anything. | Repeatable, verified publishing | LOCAL: debug APK refused without the flag (exit 1); `--allow-debug --dry-run` produced the correct manifest; the `*-unsigned.apk` was refused |
| `js/10-pwa-install.js` | Banner shows `Toleo <version> · <MB>` from `data-version`/`data-size`; the debug label stays unless `data-build="release"`; the version text is sanitised | Version and size information was required; a debug build must never look like a release | LOCAL: `test_android_download_banner` **19/0** (15 existing checks unchanged, 4 added) |
| `tools/test_android_download_banner.mjs` | 4 checks added; none removed or weakened | Covers the new behaviour | as above |
| `.gitignore` | `/downloads/*.apk`, `/downloads/sokohai-android.json` | Keeps binaries out of git | `git check-ignore` |

Kept and verified from the existing working tree (not authored this session): `js/app/34-chat-core.js` (read-receipt field paths, typing throttle and expiry, draft fixes), `css/48-chat-shell.css`, `tools/test_chat_conversations_browser.mjs`, `tools/test_chat_e2e_journey.mjs`.

Backups: `_source_backups/20261212/`, `build.gradle.pre-r8-pin-20261211.bak`, `native-app/.../SokoHaiApplication.kt.pre-appcheck-20261211.bak`. All earlier `NATIVE_*.txt` reports and backup folders are untouched.

## C. Test results

Environment: Windows 11, Node 26.5.1, Python 3.13 (+Pillow), JDK 21. A test-only shim outside the repo (`C:\tmp\skhshim\winpath.mjs`) rewrites the Windows paths that Linux-oriented tests produce from `URL.pathname` (`C:\C:\…%20…`). It changes no assertions.

**1. `npm test` chain, run command by command (133 commands).** Final pass with the shim: **129 PASS / 4 FAIL**.
- 96 commands in the first part: 95 pass, plus #18 failing.
- 36 commands in the second part: 34 pass, plus #98 and #129 failing.
- #117 from its earlier dedicated run: 41/1.
- Before the shim, the first run was 107/26.

| # | Suite | Result | Type | Cause |
|---|---|---|---|---|
| 18 | `test_owner_taxonomy_source` | 12 passed / 1 failed, exit 1 | LOCAL | Windows only: `path.relative` emits `\`; the committed report uses `/` |
| 98 | `test_studio_media_design` | exit 1 (EPERM symlink) | LOCAL | Windows needs Developer Mode or admin rights for symlinks (system setting not changed) |
| 129 | `build_taxonomy_i18n --check` | exit 1 | LOCAL | Windows only: `import()` of a bare `C:` path |
| 117 | `test_deploy_preflight` | 41 passed / 1 failed, exit 1 | LOCAL | **Real config finding:** generic `functions/.env` and `functions/.env.example` are present, and `functions/.env.sokonet-3b847` is missing |

Selected passing suites with counts: static quality 36/0, Netlify headers 7/0, Android download banner 19/0, ads local delivery 25/0 (alone), category photos 39/39 clean, `test_call_signaling_twoparty`, `test_chat_e2e_journey`, `test_chat_authority_contract`, `test_client_security_part2`, `test_wallet_escrow_verification`, `audit_xss_csp` (0 suspect lines). All are LOCAL (static or jsdom), with no real Firebase. Skipped: 0. To confirm the Windows-only failures, run `npm test` on Linux CI (ubuntu, Node 22, `pip install Pillow`).

**2. Browser (LOCAL, Playwright with the locally installed Chrome, stubbed Firebase):** `test_chat_conversations_browser` **4/4** (320/390/768/1280 px). The other browser suites were not run because of memory limits.

**3. Emulator battery (EMU, 95 suites, run on 2026-12-11):** 82 PASS / 13 FAIL on the first run. After analysis:
- 7 had all assertions passing but crashed at process exit (Node 26 libuv on Windows, `UV_HANDLE_CLOSING`): conversation rules 8/0, native chat contract 14/0, order wallet pay 8/0, POS authority 17/0, support roles 11/0, auction live 16/0; hardening 13/0 when run alone.
- 2 failed because of the comments bug; **fixed, now pass**.
- Transport services: 11/0 with the shim.
- 2 are Windows-only (category filter, SEO build path separators).
- 1 needs the local HTTP Functions server on port 5056 (`report_comment_http`): NOT RUN.
- To confirm these, run `npm run test:ci:emulator` on Linux CI.

**4. Android:** `native-app` has no unit or instrumented tests. The builds are in §E.

## D. Firebase live status

| Category | Detail |
|---|---|
| Verified production operations (PROD, read-only) | `https://sokohai.com` returns 200 (Netlify). Firestore REST `products` read returns real documents. |
| Emulator-only | Chat rules, the two-user chat contract, wallet/escrow/order rules, admin claims, comments, transport, POS authority. |
| Local-only | Chat UI, banner, dist gating, signalling simulation. |
| **Missing deployments** | **All 202 function exports** (168 callables, 2 HTTPS endpoints, 10 schedules, 19 Firestore triggers, 3 other). Probes of `pushRegisterToken`, `pushSetPrefs`, `pushUnregisterToken`, `adsRequestDelivery`, `adminWhoAmI`, `adminActivateMyClaims` and `walletAdjust` all return **404** in europe-west1 and us-central1. Schedules: `pesapalReconcileSweep`, `platformStatsHourly`, `sokopayAutoRelease`, `inventoryReservationSweep`, `adsDeliverySweep`, `deliveryOfferExpirySweep`, `commerceModesSweep`, `financeReconcileDaily`, `groupBuySweep`, `pushExpireRingingCalls`. |
| Spark plan | Cloud Functions **cannot be deployed on Spark**; Blaze is required (Cloud Build and Artifact Registry). Blaze keeps the free tier (about 2M invocations a month), but schedules use Cloud Scheduler (3 jobs free, then about $0.10 per job per month, so about $0.70/month for 10 jobs), and builds and storage can incur small charges. **Plan not changed.** |
| External configuration (key names only; values not read) | `functions/.env`: `PESAPAL_CONSUMER_KEY`, `PESAPAL_CONSUMER_SECRET`, `PESAPAL_IPN_ID`, `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` and `CLOUDINARY_SIGNED_PRESET` are **empty**. `PESAPAL_BASE_URL` points to the sandbox (`cybqa`), `PESAPAL_ALLOW_LIVE=false`, **`SKH_PUSH_ENABLED=0`** (push triggers return early even after a deploy), `APP_CHECK_ENFORCE=false`. Preflight requires `functions/.env.sokonet-3b847`. |

## E. Android status

| Build | Exit | Path | Size | SHA-256 | Time | Contents |
|---|---|---|---|---|---|---|
| **Debug** | 0 (BUILD SUCCESSFUL in 6m 19s) | `native-app/build/outputs/apk/debug/native-app-debug.apk` | 29,865,820 B | `90ad9ff633eb62c6938ef041d8be14ef99f82d23953ba7774c07960abc653121` | 2026-12-12 01:01:37 | R8 n/a (debug); **App Check ✔, logout fix ✔** |
| **Release (unsigned), FINAL** | **0** (`.\gradlew.bat :native-app:assembleRelease --no-daemon --max-workers=1 "-Dorg.gradle.jvmargs=-Xmx2048m" "-Pkotlin.compiler.execution.strategy=in-process"`; **BUILD SUCCESSFUL in 12m 36s**; 0 Kotlin metadata warnings; no OOM) | `native-app/build/outputs/apk/release/native-app-release-unsigned.apk` | **4,884,064 B** | **`f30b971b52b500b9e42efabda95e4077a1bb07a1184bdf9a75a0a525b947f40f`** | **2026-12-12 13:07:53** | R8 8.13.25 ✔; keep rules ✔ (`UserProfile`/`Message`/`Product` keep their names in the mapping; `getSenderId`, `getConversationId`, `getReadBy`, `getSellerId` present in the DEX); App Check ✔ (inlined into `SokoHaiApplication.onCreate`, provider kept); **logout fix ✔** ("Push token unregister failed" string in the DEX; `ProfileViewModel -> ec.g`). Mapping: `native-app/build/outputs/mapping/release/mapping.txt` (69,799,773 B, 13:06:05). Log: `C:\tmp\skhshim\gradle_release4.log`. |
| Earlier release attempts (superseded) | 1st: exit 0 at 00:54:49 (no logout fix); 2nd: stopped by Claude Code (memory) during R8; 3rd/4th launch attempts: `gradlew.bat` was not found because `cmd`/PowerShell were started outside the repo, so Gradle never ran. Fixed by running from the repo working directory. | | | | | |

- **aapt:** package `com.sokohai.app`; debug `1.0.0-debug`, release `1.0.0`; versionCode 1; minSdk 24; targetSdk/compileSdk 36. Launcher `com.sokohai.app.mobile.ui.screens.MainActivity`. Permissions include CAMERA, RECORD_AUDIO, POST_NOTIFICATIONS, USE_FULL_SCREEN_INTENT, FOREGROUND_SERVICE_DATA_SYNC and fine/coarse location. AD_ID and AdServices permissions are merged in by Firebase Analytics and need declaring on Play.
- **Signing:** the debug APK is signed with `CN=Android Debug` (SHA-256 `47b345b9…e674`). The release APK is **unsigned**: `apksigner verify` reports `DOES NOT VERIFY — Missing META-INF/MANIFEST.MF`, as expected without a keystore. No keystore was created and nothing was signed.
- **Final release badging (aapt):** `com.sokohai.app`, versionName `1.0.0`, versionCode 1, minSdk 24, targetSdk 36, **not debuggable**.
- **Device (2026-12-12 13:28–13:33):** Samsung Galaxy A16 `SM-A165F` (serial `RF8YA0LZ4NN`), Android 16 / API 36, authorised over USB.
  - A previous `1.0.0-debug` build was already installed (13:28:23), with the same debug signer `47:B3:45:B9…E6:74`, so there was **no signing conflict**.
  - `adb install -r native-app-debug.apk` returned **`Success`** (exit 0); app data was preserved. The on-device `base.apk` SHA-256 is **`90ad9ff6…3121`**, identical to the build; lastUpdateTime 13:30:27.
  - Cold start: `am start -W` → `Status: ok`, `LaunchState: COLD`, `TotalTime: 2340` ms.
  - Logcat (app pid): `FirebaseApp initialization successful`, `SokoHai: Firebase initialized successfully`, `Application started - version: 1.0.0-debug`, `FCM token refreshed on foreground: c0So4ns1…` (prefix only). **No FATAL, AndroidRuntime or uncaught JS errors.** Chromium logs many **Content-Security-Policy *Report-Only*** notices for inline handlers (known; nothing blocked). Other lines are Samsung or system noise (`libmbrainSDK`, HEIC codec).
  - Screens checked with screenshots: the live sign-in page loads (the email was already filled in by the device); "Endelea kuvinjari bila kuingia" opens the live Services feed (real listings, e.g. "Ubungo plaza" and "Graphic designing", TSh 20,000); the **Chat** tab lists real conversations, and a conversation opened with its message history and a product card. The WebView's saved web session is signed in.
  - **Not performed** (production writes or your account): signing in with credentials, sending a message, purchasing, calls, logout. The logout-unregister fix lives in the native `ProfileScreen`; the hybrid UI's web logout uses the web code path, so the fix still needs a manual check from the native profile screen (it also needs `pushUnregisterToken`, which is not deployed).

## F. Feature status

| Feature | Evidence | Status |
|---|---|---|
| Messaging (send, receive, history, conversation creation, DMs) | EMU two-user contract 14/0 and rules 8/0; LOCAL e2e journey | PARTIALLY WORKING. Firestore direct, so it should work live without Functions, but **NOT verified with two real accounts** (that would be a production write). |
| Read receipts, typing, drafts | LOCAL plus the EMU "own unread/lastReadAt only" rule | PARTIALLY WORKING (not live-verified) |
| Comments and reviews | EMU pass after the fix | BLOCKED live (Functions not deployed; the fix isn't deployed) |
| Wallet / SokoPay escrow / orders | EMU money, order and escrow suites pass | BLOCKED (Functions not deployed; Pesapal keys empty; sandbox only) |
| Push notifications | Client reviewed; logout leak fixed | BLOCKED (Functions 404; `SKH_PUSH_ENABLED=0`) |
| Audio/video calls (signalling) | LOCAL two-party test; code handles ICE restart and failure with "TURN relay required" messages | PARTIALLY WORKING (no real call performed) |
| Calls across networks | No TURN (`js/app/104-ice.env.js` missing; live path returns HTML) | BLOCKED |
| Admin and security controls | EMU authz matrix and claims; static security audits | VERIFIED in EMU; live admin activation BLOCKED (Functions) |
| Product/seller data on the website | PROD Firestore read | VERIFIED WORKING (read) |

## G. APK download status

- **Live:** `index.html` meta `skh-android-apk-url` is **empty**, so the banner is hidden (correct). `https://sokohai.com/downloads/sokohai.apk` returns **`text/html`, 446,004 bytes**: the SPA page, **not an APK**. **No valid APK is downloadable.**
- **Prepared locally (not deployed):** the Netlify 404 and content-type rules, manifest-gated publishing, the build check, the banner metadata and the validating tool (all in §B).
- **To publish (needs your approval):**
  1. Create a keystore and set the `SKH_RELEASE_*` variables.
  2. Run `assembleRelease` (the unsigned build is already verified; signing produces `native-app-release.apk`).
  3. Run `node tools/prepare_android_download.mjs --apk native-app/build/outputs/apk/release/native-app-release.apk`.
  4. Set the printed meta tag in `index.html`.
  5. Deploy the site with Netlify, then confirm that `curl -I https://sokohai.com/downloads/sokohai.apk` returns `application/vnd.android.package-archive` and that the SHA-256 matches the manifest.

## H. Remaining blockers

| Blocker | Evidence | User impact | Needed | Type |
|---|---|---|---|---|
| Functions not deployed | 404 probes; Spark plan | No payments, wallet, orders, comments, push, admin claims or server ads | Blaze, fix the env layout, deploy with `DEPLOY-FIREBASE.bat` | **Billing + approval + deployment** |
| Payment and media credentials | Empty Pesapal and Cloudinary keys | Payments and signed uploads fail even after a deploy | Pesapal live keys and IPN ID, Cloudinary keys | **External credentials** |
| Push switched off | `SKH_PUSH_ENABLED=0` | No server-sent push | Set it to 1 after FCM is verified, then deploy | Approval + deployment |
| Deploy preflight | `test_deploy_preflight` 41/1 | Deployment is refused | Move `functions/.env` and `.env.example` out of `functions/`; create `.env.sokonet-3b847` from `env.template.txt` | **Secrets (your action)** |
| TURN | Missing `104-ice.env.js` | Calls on mobile networks connect and then lose media or drop | TURN provider credentials | External credentials |
| Release signing | Release output is unsigned | No installable release, no Play listing | Keystore and `SKH_RELEASE_*` | External credentials |
| Remaining device tests | Install and startup verified on SM-A165F; sign-in, send, logout, calls and push not exercised | Unknown behaviour for write flows | You perform sign-in, send, logout and a call on the phone while logcat runs; push and calls also need the Functions deployment and TURN | **Your action + deployment** |
| Windows-only test failures (3 static, 2 emulator) | §C | None for users | Run on Linux CI | CI |
| App Check registration | Not registered | None yet (enforcement off) | Register Play Integrity with the release SHA-256, then enforce later | Approval |

## I. Git status

**Push (authorised 2026-12-12):** commit **`80b38482a43f1a98729d088fc997906e1e3618e4`** ("fix(android,functions,web): release R8/ProGuard, App Check, logout push leak, comments crash, chat fixes, APK download gate"; 17 files, +582/−38) was pushed, together with the earlier unpushed `59dddd4` (calls), as a fast-forward, **without force**, to `origin/feature/system-completion-2026-12-06` (`4919660..80b3848`). `git ls-remote` confirms the remote head is `80b38482…`, equal to local HEAD. `main` was not touched and nothing was merged.

Before committing:
- Secret scan of the diff and the new files: no keys, passwords or private keys.
- No `*.jks`, `*.keystore` or `*.p12` files in the repo.
- `functions/.env`, `local.properties`, `native-app/build/`, `_source_backups/` and `NATIVE_*.txt` are all git-ignored and **not committed**.
- Pre-commit checks all passed: download banner 19/0, Netlify headers 7/0, static quality 36/0, chat header 28/0, chat e2e 72/0, chat authority 32/32, client security 102/0, call signalling 20/0, public text privacy 57/0.

This report update was committed and pushed afterwards (see the latest branch commit).

*Earlier state, kept for the record:*

Branch `feature/system-completion-2026-12-06`, HEAD `59dddd4`.
- **Modified:** `.gitignore`, `build.gradle`, `css/48-chat-shell.css`, `functions/comments-reviews.js`, `js/10-pwa-install.js`, `js/app/34-chat-core.js`, `native-app/.../SokoHaiApplication.kt`, `.../profile/ProfileScreen.kt`, `.../profile/ProfileViewModel.kt`, `netlify.toml`, `tools/build_dist.mjs`, `tools/test_android_download_banner.mjs`, `tools/test_chat_conversations_browser.mjs`, `tools/test_chat_e2e_journey.mjs`.
- **Untracked:** `SOKOHAI_FULL_SYSTEM_COMPLETION_REPORT.md`, `native-app/proguard-rules.pro`, `tools/prepare_android_download.mjs`.
- Backups are in `_source_backups/20261212/` (git-ignored).
- **Not committed, not pushed.**
- `dist/` and `downloads/` created during the gate test were removed afterwards; neither existed before.

## J. Final feature classification

| Feature | Classification |
|---|---|
| Website on the real Firebase backend (read) | VERIFIED WORKING |
| Real authentication and accounts | NOT TESTED (no live sign-in performed) |
| Product and seller data | VERIFIED WORKING (read) |
| Chat and messaging | PARTIALLY WORKING |
| Comments and reviews | BLOCKED |
| Wallet / SokoPay escrow | BLOCKED |
| Orders and commerce workflows | BLOCKED |
| Push notifications | BLOCKED |
| Audio/video calls | PARTIALLY WORKING (signalling simulation only; cross-network BLOCKED) |
| Admin and security controls | PARTIALLY WORKING (rules verified in the emulator; live admin activation BLOCKED) |
| Android debug APK | VERIFIED WORKING (installed on a Samsung SM-A165F, Android 16; cold start, live feed and live chat inbox shown; no crashes) |
| Chat inbox and history on Android (read) | VERIFIED WORKING (real conversations loaded on the phone) |
| Login, sending messages, logout on Android | NOT TESTED (your account / production writes) |
| Android release APK | PARTIALLY WORKING (built and minified with all fixes verified in DEX/mapping; **unsigned**, so not installable; NOT TESTED on a device) |
| APK download from the website | BLOCKED (system prepared; no signed APK and no approval to publish) |
