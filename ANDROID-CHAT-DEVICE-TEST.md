# Android chat/push device test — Galaxy A16 (SM-A165F)

## Safety and scope

- Use two controlled, authenticated test accounts only. Do not use production customer data, real payments, or payment flows.
- Do not deploy Firebase rules/functions from this test. Current source changes are local; push delivery requires separately checking the deployed `SKH_PUSH_ENABLED` setting and deployed code, which is intentionally not changed here.
- The APK opens the hosted page `https://sokohai.com/index.html?source=android-hybrid`. A read-only live check on 2026-12-14 returned HTTP 200 and showed `js/app/126-push.js?v=20261212push2`, but that served file still had the legacy `?notif=`-only route handler and did not have the branch's conversation deep-link handler. Its SHA-256 was `1fa0f19c819c0613d82f1455fb39f6611361d28abe22b923cf1089a770d55f45`; local branch file SHA-256 was `edf447139460f873ad518de166fbc73b04f73e33ba58445d16c8d508a46ad5c8`. Therefore the updated web push route is **not present at that served URL as checked**. Recheck before device runs; the APK loads hosted web assets, not branch-local JS. Do not interpret an older hosted page as proof that the local web fix failed.
- Before testing, note the installed app version and the date/time of each action. On the test phone, grant notifications, microphone and camera only when the test calls for them.

## Collect a safe baseline from Windows

1. On the phone, enable Developer options and USB debugging; connect USB and accept the RSA prompt.
2. In PowerShell at the SokoHai workspace root:

```powershell
adb devices -l
.\tools\windows-android-chat-diagnostics.ps1
```

If more than one device is attached, pass the serial:

```powershell
.\tools\windows-android-chat-diagnostics.ps1 -Serial 'DEVICE_SERIAL'
```

The script does not clear logcat, change permissions, install an APK, or call Firebase. Review the output folder before sharing it; it filters logcat and redacts common identifiers, but still inspect it for private device/network information.

## Confirm which chat UI is active

1. Open SokoHai from the launcher. Note the current page URL on a debug build with Chrome `chrome://inspect/#devices` (enable USB debugging first). The hosted `web` route uses the full site; the native Compose `chat` route uses a separate reduced implementation.
2. From the web page's Chat entry, open a direct test conversation and send a neutral message such as `android-check-<time>`.
3. Navigate to the native bottom navigation's **Ujumbe** route (if visible), open the same conversation, and send a different neutral test message. Record whether this route is Compose or WebView. It is important not to conflate the two implementations.
4. On each account/device, capture: screenshot of route/UI, visible error text, whether the message appears on the other test account, and whether returning to the conversation list preserves the location.

## Regression cases after a debug build includes the local source

### Direct messages and reactions

- Account A opens an existing direct chat with B; send one message from each side.
- A adds 👍; verify B sees it without leaving/reopening the conversation.
- B adds ❤️; verify A sees both reactions and counts.
- A removes 👍; verify B sees the removal and ❤️ remains.
- Restart the page/app and verify the reaction state remains synchronized.

### Group messaging and membership

- Use a pre-existing controlled test group with A and B as active members; do not create production groups.
- Verify both accounts see the group under its group name (not a fallback user label).
- A sends a neutral group message; B receives and replies. Verify ordering and previews on both clients.
- Verify a non-member test account cannot read/send, and a removed/pending member cannot send.
- Add/remove one reaction from two accounts and confirm changes synchronize. Do not use the native route to create or change group membership; that is not implemented here.

### Scroll, keyboard, and return

- Seed or use a controlled inbox with at least 100 conversations. At 360x640-like and landscape/short-height conditions, scroll to the bottom, open a chat, return, and check the same row/position is visible.
- Open the keyboard in the composer, scroll the message history, send a message, dismiss the keyboard, and check the latest message remains reachable. Repeat in the WebView and native Compose route separately.

### Notifications, lifecycle, and calls

- With the receiver app in foreground, background, and screen locked (one case at a time), send a direct message from the other controlled account. Record notification appearance, tap behavior, and whether it opens the correct conversation.
- Repeat for a controlled group. On Android 13+, confirm notification permission is granted and the app notification channel is enabled.
- For audio/video calls, use a controlled pair only. Test incoming and outgoing, accept/reject, foreground/background, and relaunch from notification. Keep calls short; record `window.skhCall.diagnostics()` in the hosted WebView when available.
- Toggle airplane mode briefly during a test message/call, restore network, and record whether listeners reconnect and messages recover without duplicate sends.

## Capture device logs around one reproduction

Use a separate capture per case so we can correlate it to the exact action and time. Do not clear logcat and do not use unrestricted `adb logcat` for sharing. The diagnostic script saves a filtered snapshot; for a live filtered capture in PowerShell, use:

```powershell
$serial = 'RF8YA0LZ4NN'
$case = 'group-chat' # change to firebase-auth, fcm-direct, fcm-group, incoming-call, reaction, or reconnect
$log = ".\sokohai-$case-$(Get-Date -Format 'yyyyMMdd-HHmmss').log"
adb -s $serial logcat -v time -s 'SokoHaiBridge:I' 'SokoHaiFCM:I' 'ChatRepository:E' 'FirebaseAuth:E' 'FirebaseFirestore:E' 'Firestore:E' 'FirebaseMessaging:E' 'FirebaseFunctions:E' 'AndroidRuntime:E' 'WebViewFactory:I' 'chromium:E' '*:S' | Tee-Object -FilePath $log
```

Start this before one reproduction; press **Ctrl+C** after the result. Then run `.\tools\windows-android-chat-diagnostics.ps1 -Serial $serial` for the filtered snapshot. The script deliberately omits the generic `SokoHai` tag because current app logging can include an FCM-token prefix. Still review any saved output locally and redact tokens, account identifiers, conversation/group IDs, message content, email addresses, and private network details before sharing.

### Per-case evidence

1. **Firebase/Auth/Firestore:** cold-open the app, sign into a controlled account, open the target route, then send one neutral message. Record the local time, whether auth is visibly signed in, the exact on-screen error, and any `ChatRepository`/Firebase error lines. Do not share UID, ID token, email, or full Firestore document contents.
2. **FCM and incoming-call notifications:** confirm Android notification permission and the SokoHai channel are enabled. With the receiver app foreground, backgrounded, and screen-locked in separate runs, send a direct message or place a short test call from the other controlled account. Record whether `SokoHaiFCM` says a notification was posted and whether tapping it opens the expected route. In the authorized Firebase Console, an owner may read-only check the controlled account's `push_tokens` entry and deployed `SKH_PUSH_ENABLED`; do not copy/share the token and do not change the setting. A server log without a matching device result is not proof of delivery.
3. **Group chat/reactions:** record whether the screen is the WebView or native Compose route, do one message each way, then add/remove a reaction from each account. Capture each device separately. Record only pass/fail, timestamps, and the sanitized error text—not message contents or raw group/member IDs.
4. **WebRTC:** connect two controlled accounts on different networks if possible; test incoming/outgoing audio and video, accept, reject, caller-cancel, and end. On a debug APK, open desktop Chrome `chrome://inspect/#devices`, select the SokoHai WebView, and run this sanitized expression in Console:

```javascript
(() => {
  const d = window.skhCall?.diagnostics?.() || {};
  const r = d.rtc || {};
  return {
    state: d.state, mode: d.mode, mediaVerified: d.mediaVerified,
    monitor: d.monitor, restarts: d.restarts, stats: d.stats,
    rtc: { version: r.version, source: r.source, iceServers: r.iceServers,
      stunUrls: r.stunUrls, turnUrls: r.turnUrls,
      crossNetworkCapable: r.crossNetworkCapable }
  };
})()
```

This excludes call IDs, party UIDs, candidate IPs, and TURN credentials. Do not copy `window.skhCall.state()` or raw WebRTC candidate/network logs. Record whether both sides show verified media and whether audio/video actually flows.
5. **Reconnect:** during one direct chat and one short call, briefly enable airplane mode, restore the original network, and note recovery time, duplicate/missing messages, final call state, and `restarts` from the sanitized diagnostics.

For WebView JavaScript inspection, use DevTools Console/Network only on a debug build. Never post raw screenshots or logs containing tokens, message content, phone numbers, emails, UIDs, conversation/group IDs, ICE candidates, or private network details. These are data-collection steps, not evidence that Firebase rules, Cloud Functions, FCM, TURN, or the feature itself is working.

## Local source test commands (Windows)

From the repo root, with the authentic ignored `native-app/google-services.json` in place:

```powershell
npm test
.\gradlew.bat :native-app:testDebugUnitTest --no-daemon --console=plain
.\gradlew.bat :native-app:connectedDebugAndroidTest --no-daemon --console=plain
```

The Android instrumented test `SokoHaiWebBridgeOriginTest` checks that the real device WebView injects the native bridge only for trusted HTTPS SokoHai origins. The repository's Firestore security regression can be run without production Firebase:

```powershell
firebase emulators:exec --only firestore,auth --project demo-sokohai "node tools/test_chat_conversation_security.mjs"
```

If a debug APK is built after the Android fixes, install only that local artifact with:

```powershell
adb install -r .\native-app\build\outputs\apk\debug\native-app-debug.apk
```

This test plan does not assert that calls, push, group messaging, or Android reactions are fixed; record observed results and report failures with the reviewed diagnostics folder.
