# SokoHai — Android Trusted Web Activity (TWA)

Android wrapper for the SokoHai PWA at **https://sokohai.com**, built with
[Bubblewrap 1.28.1](https://github.com/GoogleChromeLabs/bubblewrap) and
`com.google.androidbrowserhelper:androidbrowserhelper:2.8.0`.

| Item | Value |
| --- | --- |
| Application ID | `com.sokohai.app` |
| Version name / code | `1.0.0` (`1.0.0-debug` for debug builds) / `1` |
| Launch URL | `https://sokohai.com/index.html?source=pwa` |
| Scope | `https://sokohai.com/` |
| Display | `standalone`, portrait |
| Min / target SDK | 24 / 36 |
| Web release packaged | `sokohai-r24-20261207-hardening` (`BuildConfig.WEB_RELEASE`) |

The APK opens the live site in a Trusted Web Activity — no browser address bar —
once Digital Asset Links verification succeeds.

## Build

Requirements:

- JDK 17 (`JAVA_HOME`)
- Android SDK with platform `android-36` and build-tools 35+ (`ANDROID_HOME` / `ANDROID_SDK_ROOT`)

```bat
set JAVA_HOME=C:\Program Files\Eclipse Adoptium\jdk-17.0.21.10002-hotspot
set ANDROID_HOME=C:\Users\<you>\.bubblewrap\android_sdk
set ANDROID_SDK_ROOT=%ANDROID_HOME%
gradlew.bat assembleDebug
```

Output: `app/build/outputs/apk/debug/app-debug.apk`

Debug builds are signed with the standard Android debug keystore
(`%USERPROFILE%\.android\debug.keystore`, alias `androiddebugkey`) whose
SHA-256 certificate digest is:

```
47:B3:45:B9:68:73:58:E6:A8:DE:6C:26:2E:D8:2C:D3:FD:9C:E0:84:6B:DF:C4:E6:6B:F8:71:E7:C8:38:E6:74
```

Verify a build with:

```bat
apksigner verify --print-certs app\build\outputs\apk\debug\app-debug.apk
aapt2 dump badging app\build\outputs\apk\debug\app-debug.apk
```

## Release signing (separate from debug)

`app/build.gradle` never falls back to the debug key for release builds. A release
config is created only when **all four** values are supplied (Gradle property or
environment variable):

```
SKH_RELEASE_STORE_FILE
SKH_RELEASE_STORE_PASSWORD
SKH_RELEASE_KEY_ALIAS
SKH_RELEASE_KEY_PASSWORD
```

```bat
gradlew.bat bundleRelease -PSKH_RELEASE_STORE_FILE=... -PSKH_RELEASE_STORE_PASSWORD=... ^
  -PSKH_RELEASE_KEY_ALIAS=... -PSKH_RELEASE_KEY_PASSWORD=...
```

Keystores and generated APK/AAB files are git-ignored and must never be committed.

## Digital Asset Links

The file served at `https://sokohai.com/.well-known/assetlinks.json` lives in this
repository at `.well-known/assetlinks.json` and is copied into `dist/` by
`tools/build_dist.mjs`. It currently lists the **debug** certificate fingerprint
above so the delivered debug APK can be verified.

Before publishing a release build on Google Play, add the release signing
certificate's SHA-256 fingerprint to the same `sha256_cert_fingerprints` array
(use the Play App Signing certificate digest if Play re-signs the app). Remove the
debug fingerprint from production once debug sideloads are no longer needed.

Verification status must be checked against the live URL, e.g.:

```bat
curl -sI https://sokohai.com/.well-known/assetlinks.json
adb shell pm get-app-links com.sokohai.app
```

## Permissions

Only two permissions are declared, both genuinely used:

- `INTERNET` — load the production PWA over HTTPS.
- `POST_NOTIFICATIONS` — required on Android 13+ so Chrome can show web-push
  notifications delegated to the app (`DelegationService`).

The app requests no camera, microphone, location, storage or media permissions.
Inside a TWA those features are handled by Chrome itself when the site invokes
them (camera/mic via `getUserMedia`, files via the system photo picker/file
chooser, downloads via Chrome's download manager), so the APK does not need them.

## Updates

**Web updates (primary).** The service worker `sokohai-sw.js` is versioned; the
page shows a "Pakia upya" bar when a new release is waiting and applies it via
`SKIP_WAITING` + `controllerchange` without clearing user data. New page loads
always come from the network first, so web releases reach the app automatically.

**Android updates.** `InAppUpdateManager` uses Google Play Core in-app updates:

- Flexible update by default — downloads in the background while the user keeps
  working; a dialog ("Sasisho tayari") asks before restarting, then
  `completeUpdate()` applies it. App data and login state are preserved.
- Immediate update only when Play marks the release high priority
  (`updatePriority() >= 5`).
- On sideloaded or debug installs Play Core reports `UPDATE_NOT_AVAILABLE` and
  the code stays inert — there is no silent APK install and no security bypass.

**Sideload updates.** Install a newer APK with the same package ID and a higher
`versionCode`, signed with the same certificate. Android upgrades in place and
keeps app data. Bump `versionCode`/`versionName` in `app/build.gradle` (and
`appVersionCode`/`appVersionName` in `twa-manifest.json`) for every release.

## Regenerating the project

`twa-manifest.json` is the Bubblewrap source of truth. To regenerate after changing
it:

```bat
npx @bubblewrap/cli update --skipVersionUpgrade
```

Then re-apply the local changes in `app/build.gradle` (signing separation,
`buildConfigField`s, Play Core dependency) — regeneration rewrites template files.
