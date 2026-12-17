# SokoHai Android — capability audit (2026-12-17)

**Not complete. Not installed. Not A16-tested. Not release. Not a verified Gradle assemble.**

| Claim | Status |
|---|---|
| APK file exists | YES — `downloads/SokoHai-com.sokohai.app-debug.apk` (3.9M), debug-signed v2+v3 |
| Full Gradle `assembleDebug` | NO — hung at `processDebugMainManifest` (~12 min) then stopped. Earlier hangs: `mergeExtDexDebug`, D8 `--lib android.jar` |
| Installed on device | NO — `adb devices` empty |
| Galaxy A16 / Android 14 / 15 | NOT TESTED |
| Release APK / AAB | NO — `SKH_RELEASE_*` absent; debug key is not used for release |
| Native Kotlin client APK | NO — `native-app` never produced an APK here |
| Capacitor | NO — not in this repo |
| GitHub `main` push | NO — no credentials |

Current shipped artifact is a **Trusted Web Activity** (`bubblewrap-cli` → Chrome Custom Tabs) wrapping **https://sokohai.com**. It is **not** Capacitor and **not** the Kotlin WebView in `native-app/`.

---

## 1. Two Android clients (same applicationId)

| | TWA `twa-project/` | Native `native-app/` |
|---|---|---|
| What it is | bubblewrap `LauncherActivity` + Chrome TWA | Kotlin + Compose + WebView hybrid |
| Launch | Chrome Custom Tabs, `https://sokohai.com/index.html?source=pwa` | `WebMarketplaceScreen` → `https://sokohai.com/index.html?source=android-hybrid` |
| Fallback | `SokoHaiWebViewFallbackActivity` (origin-locked) if no TWA provider | The WebView **is** the UI |
| Capacitor | No | No |
| This session’s APK | The d8 debug APK | None |

Both use `applicationId` `com.sokohai.app`. They cannot both be installed. The APK in `downloads/` is the TWA.

---

## 2. Manifest vs SokoHai needs

Web actually uses: `getUserMedia` (calls, live video, voice notes, camera capture) and `navigator.geolocation` (market, tracking, chat location, discover). No `WifiP2p` / Wi-Fi Direct APIs. “Bluetooth” in `js/app/22-printing.js` is a **permission checklist label**, not `navigator.bluetooth`.

### TWA (after this round)

| Permission / feature | Why |
|---|---|
| INTERNET | Load sokohai.com |
| POST_NOTIFICATIONS | TWA notification delegation (`enableNotifications: true`) |
| CAMERA, RECORD_AUDIO | WebView **fallback** getUserMedia only. Chrome TWA uses Chrome’s own prompts. |
| ACCESS_COARSE/FINE_LOCATION | WebView fallback geolocation. Chrome TWA uses Chrome. `locationDelegation` remains **false**. |
| uses-feature camera/mic/gps `required=false` | Must not filter Play devices |
| **Not declared:** BLUETOOTH, NEARBY_WIFI, WIFI_STATE, FOREGROUND_SERVICE_* | Not used by TWA |

### Native Kotlin (already present; not in the d8 APK)

INTERNET, NETWORK_STATE, WIFI_STATE, CAMERA, RECORD_AUDIO, POST_NOTIFICATIONS, COARSE/FINE LOCATION, VIBRATE, USE_FULL_SCREEN_INTENT, FOREGROUND_SERVICE + CAMERA/MICROPHONE types (ongoing call only). File chooser via Storage Access Framework (no extra storage permission).

`WIFI_STATE` on native is unused by SokoHai features (no Wi-Fi Direct). Left as-is this round; not added to TWA.

---

## 3. Deep links, auth, checkout, chat, notifications, navigation

| Path | TWA | Native |
|---|---|---|
| `https://sokohai.com/*` (`autoVerify`) | Yes — needs Digital Asset Links | Yes |
| `sokohai://chat\|product\|order\|store\|profile` | **No** (Compose routes only) | Yes |
| Auth / checkout / chat / nav | Website in Chrome (or fallback WebView) | Same website in WebView |
| Push | Chrome web-push + `DelegationService` | FCM + `SokoHaiWebBridge` — **needs** owner `google-services.json` |
| Incoming-call FGS / full-screen intent | **No** | Yes (`CallForegroundService`) |
| In-app Play update | `InAppUpdateManager` (inert off Play) | No |

`LauncherActivity.getLaunchingUrl()` now rejects non-`https://sokohai.com` / `www.sokohai.com` intent data.

---

## 4. Digital Asset Links (broken for this debug APK until owner publishes)

| Source | SHA-256 |
|---|---|
| Live `https://sokohai.com/.well-known/assetlinks.json` | `47:B3:45:B9:…:E6:74` only |
| This session’s `~/.android/debug.keystore` (signs the d8 APK) | `F8:4A:63:EE:…:F6:DF` |
| Local `.well-known/assetlinks.json` (updated, **not deployed**) | both |

Mismatch ⇒ Chrome will not treat the sideload as a verified TWA (URL bar). Not a fake success. Owner must publish the local assetlinks file; do not remove `47:B3:…` (previous/bubblewrap key). Release Play signing will need its own fingerprint added when `SKH_RELEASE_*` exists.

Only keystore on this machine: `/home/user/.android/debug.keystore`. The original `47:B3` key is **not** here.

---

## 5. WebView fallback (code added this round, not Gradle-built)

`SokoHaiWebViewFallbackActivity` (exported=false): origin lock, no `JavascriptInterface`, mixed-content blocked, SSL errors cancelled, runtime prompts for camera/mic/location, `OpenDocument` file picker, back-stack. Used only when no TWA provider exists. **Not exercised** — no device, no Gradle APK containing this class yet (the existing d8 APK was built **before** this class).

---

## 6. Owner blockers (cannot be finished here)

1. GitHub authorization to `git push origin main` (do not send a PAT in chat).
2. Galaxy A16 / any Android 14–16 device on ADB.
3. `SKH_RELEASE_*` keystore for Play/release APK or AAB.
4. Publish `.well-known/assetlinks.json` with both fingerprints (and later the Play cert).
5. `native-app/google-services.json` (gitignored; do not invent) before native FCM.
6. Live/sandbox PesaPal keys — unpaid stays unpaid.
7. Full AGP assemble on a machine where D8/`processDebugMainManifest` does not hang.

---

## 7. Other modules (not Android)

Unchanged owner/product gaps: invoicing still absent, axe/load tests not run this session, no `firebase deploy`, no live money. `npm test` was EXIT 0 in an earlier session; not re-run as the gate of this Android audit.
