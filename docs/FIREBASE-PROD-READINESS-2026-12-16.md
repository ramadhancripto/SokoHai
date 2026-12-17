# Firebase production readiness (read-only review)

Date: 2026-12-16. Project `sokonet-3b847`, region `europe-west1`. **No production writes were made.**

## What is ready in the repo

- `.firebaserc` default project is `sokonet-3b847`.
- `firebase.json` wires `firestore.rules`, `firestore.indexes.json`, Functions `nodejs22` / `europe-west1`, hosting `dist/` with CSP report-only, HSTS, and PesaPal sandbox+live frame/connect hosts.
- Functions ignore list excludes `.env`, service-account JSON, keys, and backups.
- Emulators: Firestore `127.0.0.1:8085`, Auth `127.0.0.1:9099`.
- Client config (public) lives in `js/app/00-bootstrap.js`: projectId `sokonet-3b847`, authDomain `auth.sokohai.com`.
- Money fields (`walletBalance`, `wallet_ledger`, `paymentVerified`) are server-write-only in rules.

## Owner-only before calling production ready

1. Deploy **Cloud Functions + firestore.rules + indexes** from an accepted SHA (not done here).
2. Confirm Firebase Auth authorized domains (`sokohai.com`, `www.sokohai.com`, preview hosts).
3. Set Functions secrets (`PESAPAL_*` sandbox first, `CLOUDINARY_*`, VAPID). Do not paste them in chat.
4. Create `system/launch` in production with payment-dependent flags as the owner intends.
5. Scheduled Firestore export + IAM (see `docs/OPS-BACKUP-MONITORING-RECOVERY.md`).
6. Android `native-app/google-services.json` for the `com.sokohai.app` Android app in Firebase (gitignored).
7. No `storage.rules` file in this repo — Storage rules must be reviewed in the Firebase console by the owner if Storage is used.

## Explicitly not done

- No `firebase deploy`.
- No production database / rules / functions / config writes.
- No live PesaPal transaction.
- No GitHub push (no credentials in this sandbox).
