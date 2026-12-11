# SokoHai Native Android — Windows Build Instructions

## Prerequisites (Verify on Windows Machine)

```cmd
REM 1. Verify Java 21
java -version
REM Expected: openjdk version "21.x.x" or similar

REM 2. Verify Android SDK
echo %ANDROID_HOME%
REM Expected: C:\Users\user\.bubblewrap\android_sdk

REM 3. Verify ADB
adb version
adb devices
```

## Environment Setup

```cmd
cd C:\Users\user\Desktop\real sokohai\real-sokohai-complete

REM Set JAVA_HOME to your JDK 21 installation
set JAVA_HOME=C:\Program Files\Eclipse Adoptium\jdk-21.0.5.11-hotspot
set ANDROID_HOME=C:\Users\user\.bubblewrap\android_sdk
set ANDROID_SDK_ROOT=%ANDROID_HOME%
```

## Critical: Download google-services.json

**Required before build!**

1. Go to: https://console.firebase.google.com/project/sokonet-3b847/settings/general/android:com.sokohai.app
2. Click "Download google-services.json"
3. Save to: `C:\Users\user\Desktop\real sokohai\real-sokohai-complete\native-app\google-services.json`

## Build Commands

```cmd
cd C:\Users\user\Desktop\real sokohai\real-sokohai-complete

REM Set environment variables
set JAVA_HOME=C:\Program Files\Eclipse Adoptium\jdk-21.0.5.11-hotspot
set ANDROID_HOME=C:\Users\user\.bubblewrap\android_sdk
set ANDROID_SDK_ROOT=%ANDROID_HOME%

REM Clean build
gradlew.bat clean

REM Build native debug APK
gradlew.bat :native-app:assembleDebug

REM If build fails, get full stacktrace:
gradlew.bat :native-app:assembleDebug --stacktrace --info
```

## Expected Output

```
native-app\build\outputs\apk\debug\native-app-debug.apk
```

## Install & Test on Device

```cmd
adb install -r native-app\build\outputs\apk\debug\native-app-debug.apk

REM Launch app
adb shell am start -n com.sokohai.app/.ui.screens.MainActivity

REM View logs
adb logcat | findstr "SokoHai"
```

## Test Checklist

- [ ] Fresh launch
- [ ] Login screen appears
- [ ] Registration flow works
- [ ] Authentication works
- [ ] Home screen loads
- [ ] User profile loads (no String-to-Long crash)
- [ ] Product listing loads
- [ ] Category listing loads
- [ ] Navigation between screens works
- [ ] Network interruption recovery
- [ ] Relaunch after closing app
- [ ] Check Logcat for fatal exceptions

## Known Issues to Watch

| Issue | Status | Resolution |
|-------|--------|------------|
| `createdAt` String-to-Long crash | ✅ Fixed | UserProfile.fromMap now handles all timestamp formats |
| Firestore products query index | 🔄 Needs index | Create composite index in Firebase Console |
| Categories PERMISSION_DENIED | 🔄 Check rules | Add categories collection rules |
| Network UnknownHostException | 🟡 Monitoring | Added retry logic in repositories |
| Categories query PERMISSION_DENIED | 🔄 Check rules | Need categories collection rules |

## Firebase Console Actions Required

### 1. Create Composite Index for Products
Go to Firebase Console > Firestore > Indexes > Create Index:
- Collection: `products`
- Fields: `featured` (Ascending), `status` (Ascending), `createdAt` (Descending)
- Query scope: Collection

### 2. Add Categories Collection Rules
Add to `firestore.rules`:
```
match /categories/{id} {
  allow read: if true;
  allow write: if isAdmin();
}
```

### 3. Verify google-services.json
Ensure `native-app/google-services.json` exists with correct project ID: `sokonet-3b847`

## Test Checklist

- [ ] Fresh launch - app opens without crash
- [ ] Login screen - email/password works
- [ ] Registration - new account creation works
- [ ] Authentication - session persists after restart
- [ ] Home screen - loads featured products
- [ ] User profile - loads without String-to-Long crash
- [ ] Product listing - loads without index errors
- [ ] Category listing - loads without permission errors
- [ ] Navigation - all screens accessible
- [ ] Network interruption - graceful handling
- [ ] App relaunch - session restored
- [ ] Logcat - no fatal exceptions

## Troubleshooting

### Build Fails with "Could not load module"
- Ensure JDK 21 is set as JAVA_HOME
- Delete `.gradle` and `native-app/.gradle` folders
- Run `gradlew.bat clean` then rebuild

### Firestore Index Missing
Error: `FAILED_PRECONDITION: The query requires an index`
Go to Firebase Console > Firestore > Indexes > Create the composite index shown in error link

### PERMISSION_DENIED on Categories
Add categories collection rules to `firestore.rules` and deploy (requires owner approval)

### Network Errors
App now has retry logic. Check Logcat for `UnknownHostException` - these are handled gracefully.

---

## Expected APK Location
```
native-app\build\outputs\apk\debug\native-app-debug.apk
```

Package ID: `com.sokohai.app`
Version: 1.0.0-debug
Min SDK: 24, Target SDK: 36