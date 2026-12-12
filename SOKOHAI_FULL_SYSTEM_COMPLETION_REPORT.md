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
