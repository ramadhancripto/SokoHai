# Owner-only actions (non-payment)

These cannot be completed from the agent sandbox. They are required before calling production “ready”.

1. **GitHub credentials** — `git push origin main` (no force-push). 9+ local commits were unpublished when this file was written.
2. **Deploy Cloud Functions + `firestore.rules`** from the SHA you accept (`europe-west1`, project `sokonet-3b847`).
3. **Authorized domains** on Firebase Auth (`sokohai.com`, preview hosts).
4. **VAPID / FCM** — set `SKH_FCM_VAPID` / `<meta name="skh-fcm-vapid">` for web push. Android native push already has plumbing.
5. **Cloudinary server signing** — `CLOUDINARY_*` on functions (not in git).
6. **`system/launch` document** in production Firestore (feature gates).
7. **TURN/STUN for WebRTC** — `js/app/104-ice.env.js` (gitignored).
8. **Scheduled Firestore export + IAM**.
9. **Uptime checks** on the public site and functions.
10. **Payments** (PesaPal, SokoPay, escrow) — sandbox/emulator only in this repo. Do not treat unpaid orders as paid. Live PesaPal keys, production Functions deploy, and real money remain owner-only.
11. **Android `google-services.json`** — place the Firebase Android app file at `native-app/google-services.json` (gitignored) before a Play/release APK. Debug APK may compile without it.
12. **Release signing** — `SKH_RELEASE_STORE_FILE` / passwords. Debug APK uses the Android debug keystore.
13. **Device install** — sideload on the Samsung Galaxy A16; this sandbox has no ADB device.

Do not commit `google-services.json`, `functions/.env`, or service-account JSON.
