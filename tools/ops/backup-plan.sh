#!/usr/bin/env bash
# [HARDENING D3 2026-12-07] SokoHai Firestore Backup & PITR Production Setup Helper
#
# SAFE BY DEFAULT: prints the exact gcloud commands in dry-run mode.
# Refuses to run ANY production command unless `--production-approved` is explicitly passed.
#
# Recommended Policy (RPO <= 1 min via PITR, 7d PITR window; RTO <= 60 min):
#   - Point-in-Time Recovery (PITR): enabled on (default) database (7-day continuous window)
#   - Daily managed backup schedule: retention 7 days (1w)
#   - Weekly managed backup schedule: Sunday, retention 14 weeks (98d / ~3 months)
#   - Off-database GCS export bucket (versioned, uniform bucket-level access, KMS/managed encryption,
#     region europe-west1 matching Cloud Functions): gs://<PROJECT_ID>-firestore-backups
#   - IAM least privilege: backup writer SA != restore operator SA; production restore requires
#     two-person approval and MUST always restore to a staging DB/project first for integrity checks.

set -euo pipefail

PROJECT_ID="${1:-sokonet-3b847}"
REGION="${SKH_BACKUP_REGION:-europe-west1}"
BUCKET="${SKH_BACKUP_BUCKET:-gs://${PROJECT_ID}-firestore-backups}"
APPROVED=0

for arg in "$@"; do
  if [[ "$arg" == "--production-approved" ]]; then
    APPROVED=1
  fi
done

echo "=== SokoHai Firestore Backup & PITR Plan ==="
echo "Project : ${PROJECT_ID}"
echo "Region  : ${REGION}"
echo "Bucket  : ${BUCKET}"
echo "Mode    : $([[ $APPROVED -eq 1 ]] && echo 'EXECUTE (APPROVED)' || echo 'DRY-RUN (read-only preview)')"
echo ""

run_or_print() {
  if [[ $APPROVED -eq 1 ]]; then
    echo "+ $*"
    "$@"
  else
    echo "[DRY-RUN] $*"
  fi
}

echo "# 1. Enable Point-in-Time Recovery (PITR — 7-day rolling window, RPO ~1 min)"
run_or_print gcloud firestore databases update \
  --project="${PROJECT_ID}" \
  --database="(default)" \
  --enable-pitr

echo ""
echo "# 2. Create daily managed Firestore backup schedule (7-day retention)"
run_or_print gcloud firestore backups schedules create \
  --project="${PROJECT_ID}" \
  --database="(default)" \
  --recurrence=daily \
  --retention=1w

echo ""
echo "# 3. Create weekly managed Firestore backup schedule (Sunday, 14-week retention)"
run_or_print gcloud firestore backups schedules create \
  --project="${PROJECT_ID}" \
  --database="(default)" \
  --recurrence=weekly \
  --day-of-week=SUN \
  --retention=14w

echo ""
echo "# 4. Create region-pinned export bucket with uniform access & versioning (manual one-time)"
run_or_print gcloud storage buckets create "${BUCKET}" \
  --project="${PROJECT_ID}" \
  --location="${REGION}" \
  --uniform-bucket-level-access \
  --public-access-prevention

run_or_print gcloud storage buckets update "${BUCKET}" --versioning

echo ""
echo "# 5. Manual on-demand GCS logical export (use before major migrations/backfills)"
echo "[MANUAL] gcloud firestore export ${BUCKET}/manual-\$(date -u +%Y%m%dT%H%M%SZ) --project=${PROJECT_ID} --database='(default)'"

echo ""
echo "# 6. Staging restore verification command (ALWAYS restore to staging/new database first!)"
echo "[MANUAL] gcloud firestore databases restore --project=${PROJECT_ID} --source-backup=<BACKUP_NAME> --destination-database=restore-drill-\$(date -u +%Y%m%d)"
echo "[MANUAL] After restore, verify counts + run: node tools/finance_reconcile.mjs"

if [[ $APPROVED -eq 0 ]]; then
  echo ""
  echo "Dry-run complete. No cloud resources were modified."
  echo "To execute after explicit operator approval, pass --production-approved."
fi
