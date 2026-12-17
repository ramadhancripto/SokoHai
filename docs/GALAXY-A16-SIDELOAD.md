# Samsung Galaxy A16 — install SokoHai debug APK

This sandbox has no ADB device. Install on the phone by USB or file copy.

APK: `downloads/SokoHai-com.sokohai.app-debug.apk`  
Package: `com.sokohai.app`  
minSdk 24 / targetSdk 36  
Signed with the **Android debug keystore** (not Play/release).  
Trusted Web Activity → `https://sokohai.com` (production Firebase in the website, not mock).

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
