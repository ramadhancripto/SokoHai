#!/usr/bin/env bash
# SokoHai — Cross-platform Firebase Deploy Wrapper (Linux / macOS / CI)
# Mirrors tools/deploy/DEPLOY-FIREBASE.bat with strict pre-flight gates.
# Never deploys by alias ("default"); refuses dirty trees, running emulators,
# stray secret files, or live PesaPal URLs on staging.
#
# Usage:
#   bash tools/deploy/deploy-firebase.sh --target staging --project <projectId> [--dry-run] [--only rules,indexes,functions]
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
TARGET=""
PROJECT=""
DRY_RUN=0
ONLY="firestore:rules,firestore:indexes,functions"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --target) TARGET="${2:-}"; shift 2 ;;
    --project) PROJECT="${2:-}"; shift 2 ;;
    --only) ONLY="${2:-}"; shift 2 ;;
    --dry-run) DRY_RUN=1; shift ;;
    -h|--help)
      sed -n '2,10p' "$0"
      exit 0 ;;
    *) echo "[X] Unknown flag: $1" >&2; exit 2 ;;
  esac
done

if [[ "$TARGET" != "staging" && "$TARGET" != "production" ]]; then
  echo "[X] --target must be 'staging' or 'production'." >&2
  exit 2
fi
if [[ -z "$PROJECT" || "$PROJECT" == "default" ]]; then
  echo "[X] --project must be an explicit literal Firebase project ID (never 'default')." >&2
  exit 2
fi

cd "$ROOT"
echo "=== [1/4] Static pre-flight gate (target=$TARGET project=$PROJECT) ==="
node tools/deploy/preflight-firebase.mjs --target "$TARGET" --project "$PROJECT" --phase static

echo "=== [2/4] Packaging functions/shared & checking Node runtime ==="
npm --prefix functions run build:shared
NODE_MAJOR="$(node -p "process.versions.node.split('.')[0]")"
if [[ "$NODE_MAJOR" -lt 20 ]]; then
  echo "[X] Node >= 20 required (recommended Node 22 matching firebase.json). Found: $(node -v)" >&2
  exit 1
fi

echo "=== [3/4] Verify Firebase CLI account access (full pre-flight) ==="
TMP_LIST="$(mktemp)"
trap 'rm -f "$TMP_LIST"' EXIT
if [[ "$DRY_RUN" -eq 1 ]]; then
  echo "[DRY-RUN] Skipping firebase projects:list and upload. Static pre-flight passed."
  echo "[DRY-RUN] Would run: npx firebase-tools deploy --project $PROJECT --only $ONLY"
  exit 0
fi

npx firebase-tools projects:list --json > "$TMP_LIST"
node tools/deploy/preflight-firebase.mjs --target "$TARGET" --project "$PROJECT" --phase full --projects-file "$TMP_LIST"

echo "=== [4/4] Installing locked functions dependencies & deploying ==="
npm --prefix functions ci --omit=dev
node tools/deploy/preflight-firebase.mjs --target "$TARGET" --project "$PROJECT" --phase full --projects-file "$TMP_LIST"
npx firebase-tools deploy --project "$PROJECT" --only "$ONLY" --non-interactive
echo "[OK] Deploy complete: target=$TARGET project=$PROJECT"
