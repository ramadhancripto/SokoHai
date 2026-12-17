# SokoHai — CI, backups, monitoring, recovery (non-payment)

**Date:** 16 Desemba 2026 · **HEAD local:** verify with `git rev-parse --short HEAD`  
This is operator documentation. It does not deploy anything and does not configure payment secrets.

## CI (already in repo)

GitHub Actions: `.github/workflows/ci.yml`

| Job | What it proves |
|---|---|
| `test` | `npm test` (HTML byte-exact + static/unit/contract) |
| `build-html` | `python3 tools/build_html.py check` |
| `dist` | `build_dist.mjs --check` and `--minify --check` |
| `emulator` | Firestore/Auth emulator battery (`demo-sokohai` only) |

CI does **not** deploy production, does **not** write Firestore, and does **not** use PesaPal live keys.

**Blocked from this sandbox:** `git push` to `origin/main` (no GitHub credentials). Until the owner pushes, GitHub Actions will not see the latest commits.

## Backups

| Item | Location | Owner action |
|---|---|---|
| Firestore scheduled export | GCP → Firestore → Import/Export | Enable daily export to a GCS bucket in `europe-west1` |
| Local drill | `npm run test:backup-drill:emulator` | Confirms restore script against emulator only |
| Script | `tools/firestore_backup.mjs` / `npm run backup:firestore` | Requires owner ADC; never run against production from a shared agent |
| `google-services.json` / `functions/.env` | gitignored | Keep offline copies in the owner secret store — not in git |

Recovery drill (emulator): `firebase emulators:exec --only firestore,auth --project demo-sokohai "node tools/test_backup_restore_drill_emulator.mjs"`

## Monitoring

| Signal | How |
|---|---|
| Client errors | `clientErrorReport` (`functions/pilot-ops.js`) — needs functions deployed |
| Callable failures | Cloud Logging filter `resource.type="cloud_function"` |
| Rules size | `node tools/test_firestore_rules_size.mjs` (fail if approaching 256 KB) |
| Uptime | Owner: HTTPS check on `https://sokohai.com/` and `https://europe-west1-sokonet-3b847.cloudfunctions.net/` |

## Recovery (non-payment)

1. Do **not** force-push `main`.
2. If a bad Netlify build ships: revert the GitHub commit, let CI + Netlify rebuild.
3. If Firestore rules block users: redeploy `firestore.rules` from the last known-good SHA (`firebase deploy --only firestore:rules`).
4. If functions 404: `npm --prefix functions run build:shared && firebase deploy --only functions` (owner, Blaze).
5. Payment systems are out of scope here — leave PesaPal/SokoPay/escrow untouched.

## Local verification commands (no payments)

```bash
python3 tools/build_html.py check
npm test
npx firebase emulators:exec --only firestore,auth --project demo-sokohai \
  "node tools/test_inventory_rules.mjs && node tools/test_conversation_rules.mjs && node tools/test_ride_privacy_rules.mjs && node tools/test_group_chat_rules.mjs && node tools/test_push_emulator.mjs"
```
