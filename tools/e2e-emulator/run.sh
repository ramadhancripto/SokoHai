#!/usr/bin/env bash
# [REPAIR 2026-10] Browser E2E on the LOCAL EMULATOR (no production, no real money).
# Terminal 1:  firebase emulators:start --only firestore,auth --project demo-sokohai
# Terminal 2:  cd functions && FIRESTORE_EMULATOR_HOST=127.0.0.1:8085 FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 \
#              GCLOUD_PROJECT=demo-sokohai SUPER_ADMIN_EMAILS=owner@sokohai.test PORT=5055 node local-server.js
# Terminal 3:  bash tools/e2e-emulator/run.sh
# Optional: SKH_FIREBASE_SDK_DIR=/path/to/node_modules/firebase  (offline copy of firebase@10.8.1)
# The run WIPES the emulator data (demo-sokohai only). Screenshots: tools/e2e-emulator/out/e2e/
set -e
cd "$(dirname "$0")"
node sdk.cjs
curl -sf http://127.0.0.1:8085/ >/dev/null || { echo "Firestore emulator not running on 127.0.0.1:8085"; exit 2; }
curl -sf http://localhost:5055/ >/dev/null || { echo "functions/local-server.js not running on :5055"; exit 2; }
mkdir -p out/e2e
node push-rules.cjs ../../firestore.rules
results=out/e2e-results.txt
: > "$results"
failed=0
for s in ${SKH_E2E_ONLY:-s1 s2 s3 s4 s5 s6 s7 s8 s9}; do
    printf '\n--- %s ---\n' "$s" | tee -a "$results"
    log="out/e2e/$s.log"
    status=0
    node "$s.cjs" > "$log" 2>&1 || status=$?
    tee -a "$results" < "$log"
    if [ "$status" -ne 0 ] || grep -qE '^FAIL|^(TypeError|ReferenceError|Error):|ECONNREFUSED' "$log" || ! grep -q '^PASS ' "$log"; then
        printf 'Scenario %s: FAIL (process exit %s)\n' "$s" "$status" | tee -a "$results"
        failed=1
    else
        printf 'Scenario %s: PASS\n' "$s" | tee -a "$results"
    fi
done
exit "$failed"
