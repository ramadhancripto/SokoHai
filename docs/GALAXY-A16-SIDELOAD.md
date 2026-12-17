# Samsung Galaxy A16 — install SokoHai debug APK

This sandbox has no ADB device. Install on the phone by USB or file copy.

APK: `downloads/SokoHai-com.sokohai.app-debug.apk`  
Package: `com.sokohai.app`  
minSdk 24 / targetSdk 36  
Signed with the **Android debug keystore** (not Play/release).  
Trusted Web Activity → `https://sokohai.com` (production Firebase in the website, not mock).

**This APK is TWA (bubblewrap), not the native Kotlin client, not Capacitor.**  
It was packaged with d8/zipalign/apksigner after Gradle `assembleDebug` hung — **not** a verified full Android Gradle build. Not installed on this sandbox (`adb devices` empty). Not tested on Galaxy A16 / Android 14 / 15.

Debug cert SHA-256: `F8:4A:63:EE:0B:84:6A:19:64:6A:DE:17:A1:74:D8:6E:6F:5C:73:A4:50:0F:62:F8:C1:28:60:72:A9:62:F6:DF`  
Live `https://sokohai.com/.well-known/assetlinks.json` still lists only `47:B3:…E6:74`. Until the owner publishes the local `.well-known/assetlinks.json` (both fingerprints), Chrome will **not** verify this sideload as a TWA (URL bar stays). Do not treat that as “app inafanya kazi kama Play TWA”.

## On the phone

1. Copy the APK to the A16 (USB, Drive, or Bluetooth).
2. Settings → Security → allow install from this source (Files / Chrome).
3. Open the APK → Install.
4. If an older `com.sokohai.app` is installed with a different key, uninstall it first.
5. Open **SokoHai**. It should load sokohai.com. Sign in with a real account.

## USB + ADB (from a PC with platform-tools)

```
adb devices
adb install -r SokoHai-com.sokohai.app-debug.apk
adb logcat -s chromium:I SokoHai:*
```

Confirm the device is the A16 (`adb devices -l`). This environment did **not** run those commands.

## Not this APK

- Play Store / release signing (`SKH_RELEASE_STORE_*`) — owner.
- `native-app/google-services.json` native Kotlin client — owner, gitignored.
- Live PesaPal money — owner.
