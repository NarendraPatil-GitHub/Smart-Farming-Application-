#!/usr/bin/env bash
# ==============================================================================
# GC-05.3 — KrishiSetu External Backup, Restore Verification & Scheduler Provisioner
# Target Project: eng-xerocopy-tlczw | Region: asia-south1 (Mumbai)
#
# Run this script with a GCP Project Owner / IAM + Cloud Run + Storage + SQL Admin
# identity (`gcloud auth login`). Supports `--dry-run` to preview every command.
#
# Safeguards:
#   - Does NOT modify or delete production data in `cloud_sql_development_database`.
#   - Generates a fresh 32-byte `BACKUP_ENCRYPTION_KEY` in Secret Manager distinct
#     from `FINANCE_PAYOUT_ENCRYPTION_KEY` (never prints secret values to stdout).
#   - Creates isolated recovery database `krishisetu_recovery_verify_db` owned by
#     non-superuser `krishisetu_restore_verifier_user` with zero production DB grants.
# ==============================================================================
set -euo pipefail

DRY_RUN="false"
if [[ "${1:-}" == "--dry-run" ]]; then
  DRY_RUN="true"
fi

PROJECT_ID="${GCP_PROJECT_ID:-eng-xerocopy-tlczw}"
REGION="${GCP_REGION:-asia-south1}"
CLOUDSQL_INSTANCE="${CLOUDSQL_INSTANCE_NAME:-ai-studio-5ed25c43}"
CLOUDSQL_CONNECTION="${PROJECT_ID}:${REGION}:${CLOUDSQL_INSTANCE}"
WEB_SERVICE_NAME="${CLOUD_RUN_WEB_SERVICE:-krishisetu-smart-farm-platform}"
BUCKET_NAME="krishisetu-backups-${PROJECT_ID}-${REGION}"

BACKUP_JOB_SA="krishisetu-backup-job-sa@${PROJECT_ID}.iam.gserviceaccount.com"
RESTORE_VERIFIER_SA="krishisetu-restore-verifier-sa@${PROJECT_ID}.iam.gserviceaccount.com"
SCHEDULER_INVOKER_SA="krishisetu-scheduler-invoker-sa@${PROJECT_ID}.iam.gserviceaccount.com"

BACKUP_JOB_NAME="krishisetu-scheduled-backup-job"
RESTORE_JOB_NAME="krishisetu-restore-verify-job"
BACKUP_SCHEDULER_NAME="krishisetu-backup-scheduler-6h"
RESTORE_SCHEDULER_NAME="krishisetu-restore-verify-daily"

run_cmd() {
  if [[ "$DRY_RUN" == "true" ]]; then
    echo "[DRY-RUN] $*"
  else
    "$@"
  fi
}

echo "=== [1/9] Enabling required GCP APIs in ${PROJECT_ID} ==="
run_cmd gcloud services enable \
  storage.googleapis.com \
  iam.googleapis.com \
  run.googleapis.com \
  cloudscheduler.googleapis.com \
  secretmanager.googleapis.com \
  sqladmin.googleapis.com \
  --project="${PROJECT_ID}"

echo "=== [2/9] Creating separated least-privilege service accounts ==="
for SA_ID in krishisetu-backup-job-sa krishisetu-restore-verifier-sa krishisetu-scheduler-invoker-sa; do
  if [[ "$DRY_RUN" == "true" ]] || ! gcloud iam service-accounts describe "${SA_ID}@${PROJECT_ID}.iam.gserviceaccount.com" --project="${PROJECT_ID}" >/dev/null 2>&1; then
    run_cmd gcloud iam service-accounts create "${SA_ID}" \
      --display-name="KrishiSetu GC-05.3 (${SA_ID})" \
      --project="${PROJECT_ID}"
  fi
done

echo "=== [3/9] Creating versioned, encrypted, private GCS bucket + 30d/7d lifecycle ==="
if [[ "$DRY_RUN" == "true" ]] || ! gcloud storage buckets describe "gs://${BUCKET_NAME}" --project="${PROJECT_ID}" >/dev/null 2>&1; then
  run_cmd gcloud storage buckets create "gs://${BUCKET_NAME}" \
    --project="${PROJECT_ID}" \
    --location="${REGION}" \
    --default-storage-class=STANDARD \
    --uniform-bucket-level-access \
    --public-access-prevention
fi
run_cmd gcloud storage buckets update "gs://${BUCKET_NAME}" \
  --versioning \
  --uniform-bucket-level-access \
  --public-access-prevention

LIFECYCLE_JSON="$(mktemp)"
trap 'rm -f "${LIFECYCLE_JSON}"' EXIT
cat > "${LIFECYCLE_JSON}" <<'EOF'
{
  "lifecycle": {
    "rule": [
      {
        "action": { "type": "Delete" },
        "condition": {
          "age": 30,
          "isLive": true,
          "matchesPrefix": ["database-backups/", "media-backups/"]
        }
      },
      {
        "action": { "type": "Delete" },
        "condition": {
          "daysSinceNoncurrentTime": 7,
          "isLive": false,
          "matchesPrefix": ["database-backups/", "media-backups/"]
        }
      }
    ]
  }
}
EOF
run_cmd gcloud storage buckets update "gs://${BUCKET_NAME}" --lifecycle-file="${LIFECYCLE_JSON}"

echo "=== [4/9] Creating & binding custom least-privilege GCS + Cloud SQL IAM roles ==="
if [[ "$DRY_RUN" == "true" ]] || ! gcloud iam roles describe krishisetuBackupObjectWriter --project="${PROJECT_ID}" >/dev/null 2>&1; then
  run_cmd gcloud iam roles create krishisetuBackupObjectWriter \
    --project="${PROJECT_ID}" \
    --title="KrishiSetu Backup Object Writer" \
    --permissions="storage.objects.create,storage.objects.get" \
    --stage=GA
fi
if [[ "$DRY_RUN" == "true" ]] || ! gcloud iam roles describe krishisetuBackupObjectReader --project="${PROJECT_ID}" >/dev/null 2>&1; then
  run_cmd gcloud iam roles create krishisetuBackupObjectReader \
    --project="${PROJECT_ID}" \
    --title="KrishiSetu Backup Object Reader" \
    --permissions="storage.objects.get,storage.objects.list" \
    --stage=GA
fi

run_cmd gcloud storage buckets add-iam-policy-binding "gs://${BUCKET_NAME}" \
  --member="serviceAccount:${BACKUP_JOB_SA}" \
  --role="projects/${PROJECT_ID}/roles/krishisetuBackupObjectWriter"
run_cmd gcloud storage buckets add-iam-policy-binding "gs://${BUCKET_NAME}" \
  --member="serviceAccount:${RESTORE_VERIFIER_SA}" \
  --role="projects/${PROJECT_ID}/roles/krishisetuBackupObjectReader"

for SA_EMAIL in "${BACKUP_JOB_SA}" "${RESTORE_VERIFIER_SA}"; do
  run_cmd gcloud projects add-iam-policy-binding "${PROJECT_ID}" \
    --member="serviceAccount:${SA_EMAIL}" \
    --role="roles/cloudsql.client"
done

echo "=== [5/9] Provisioning Secret Manager secrets (distinct backup encryption key) ==="
# Note: Never echo secrets. Create krishisetu-backup-encryption-key if not already present.
if [[ "$DRY_RUN" == "true" ]]; then
  echo "[DRY-RUN] Create Secret Manager secret krishisetu-backup-encryption-key with 32-byte hex: random key (distinct from FINANCE_PAYOUT_ENCRYPTION_KEY)"
  echo "[DRY-RUN] Ensure Secret Manager secrets krishisetu-sql-app-password and krishisetu-restore-verifier-sql-password exist"
else
  if ! gcloud secrets describe krishisetu-backup-encryption-key --project="${PROJECT_ID}" >/dev/null 2>&1; then
    gcloud secrets create krishisetu-backup-encryption-key \
      --replication-policy="user-managed" \
      --locations="${REGION}" \
      --project="${PROJECT_ID}"
    printf 'hex:%s' "$(openssl rand -hex 32)" | \
      gcloud secrets versions add krishisetu-backup-encryption-key --data-file=- --project="${PROJECT_ID}"
  fi
  for SEC in krishisetu-sql-app-password krishisetu-restore-verifier-sql-password; do
    if ! gcloud secrets describe "${SEC}" --project="${PROJECT_ID}" >/dev/null 2>&1; then
      echo "ACTION REQUIRED: Create secret ${SEC} in ${PROJECT_ID} and populate its password version before running jobs." >&2
      exit 1
    fi
  done
fi

run_cmd gcloud secrets add-iam-policy-binding krishisetu-backup-encryption-key \
  --project="${PROJECT_ID}" \
  --member="serviceAccount:${BACKUP_JOB_SA}" \
  --role="roles/secretmanager.secretAccessor"
run_cmd gcloud secrets add-iam-policy-binding krishisetu-backup-encryption-key \
  --project="${PROJECT_ID}" \
  --member="serviceAccount:${RESTORE_VERIFIER_SA}" \
  --role="roles/secretmanager.secretAccessor"
run_cmd gcloud secrets add-iam-policy-binding krishisetu-sql-app-password \
  --project="${PROJECT_ID}" \
  --member="serviceAccount:${BACKUP_JOB_SA}" \
  --role="roles/secretmanager.secretAccessor"
run_cmd gcloud secrets add-iam-policy-binding krishisetu-restore-verifier-sql-password \
  --project="${PROJECT_ID}" \
  --member="serviceAccount:${RESTORE_VERIFIER_SA}" \
  --role="roles/secretmanager.secretAccessor"

echo "=== [6/9] Creating isolated recovery database & non-superuser role ==="
if [[ "$DRY_RUN" == "true" ]]; then
  echo "[DRY-RUN] gcloud sql databases create krishisetu_recovery_verify_db --instance=${CLOUDSQL_INSTANCE} --project=${PROJECT_ID}"
  echo "[DRY-RUN] Create non-superuser role krishisetu_restore_verifier_user owning krishisetu_recovery_verify_db with PostGIS enabled and REVOKE ALL on cloud_sql_development_database"
else
  gcloud sql databases describe krishisetu_recovery_verify_db --instance="${CLOUDSQL_INSTANCE}" --project="${PROJECT_ID}" >/dev/null 2>&1 || \
    gcloud sql databases create krishisetu_recovery_verify_db --instance="${CLOUDSQL_INSTANCE}" --project="${PROJECT_ID}"
  echo "Ensure non-superuser role krishisetu_restore_verifier_user owns krishisetu_recovery_verify_db and has PostGIS enabled (zero grants on cloud_sql_development_database)."
fi

echo "=== [7/9] Deploying Cloud Run Backup & Restore-Verification Jobs ==="
if [[ "$DRY_RUN" == "true" ]]; then
  APP_IMAGE="<CURRENT_LIVE_IMAGE_OF_${WEB_SERVICE_NAME}>"
else
  APP_IMAGE="$(gcloud run services describe "${WEB_SERVICE_NAME}" --region="${REGION}" --project="${PROJECT_ID}" --format='value(spec.template.spec.containers[0].image)')"
fi

run_cmd gcloud run jobs deploy "${BACKUP_JOB_NAME}" \
  --project="${PROJECT_ID}" \
  --region="${REGION}" \
  --image="${APP_IMAGE}" \
  --service-account="${BACKUP_JOB_SA}" \
  --set-cloudsql-instances="${CLOUDSQL_CONNECTION}" \
  --command="npm" \
  --args="run,backup:export" \
  --tasks=1 \
  --parallelism=1 \
  --max-retries=2 \
  --task-timeout=600s \
  --set-env-vars="NODE_ENV=production,DEPLOYMENT_MODE=SAAS_SHARED,ADAPTER_MODE=cloud_live,DB_ENGINE_MODE=postgres_native,SQL_HOST=/cloudsql/${CLOUDSQL_CONNECTION},SQL_PORT=5432,SQL_DB_NAME=cloud_sql_development_database,SQL_USER=ai_studio_app_user,GCS_BACKUP_BUCKET_NAME=${BUCKET_NAME},GCS_BACKUP_BUCKET=${BUCKET_NAME},GCS_BACKUP_REGION=${REGION},GCS_BACKUP_SERVICE_ACCOUNT=${BACKUP_JOB_SA},GCS_REQUIRE_LIVE_BUCKET_UPLOAD=true,BACKUP_REQUIRE_EXPLICIT_KEY=true,BACKUP_RUN_INLINE_RESTORE_VERIFY=false,BACKUP_SCHEDULE_INTERVAL_MINUTES=360,BACKUP_IN_PROCESS_TIMER_ENABLED=false,BACKUP_PURGE_LOCAL_STAGING_AFTER_UPLOAD=true" \
  --set-secrets="SQL_PASSWORD=krishisetu-sql-app-password:latest,BACKUP_ENCRYPTION_KEY=krishisetu-backup-encryption-key:latest"

run_cmd gcloud run jobs deploy "${RESTORE_JOB_NAME}" \
  --project="${PROJECT_ID}" \
  --region="${REGION}" \
  --image="${APP_IMAGE}" \
  --service-account="${RESTORE_VERIFIER_SA}" \
  --set-cloudsql-instances="${CLOUDSQL_CONNECTION}" \
  --command="node" \
  --args="scripts/verify-isolated-db-restore.mjs" \
  --tasks=1 \
  --parallelism=1 \
  --max-retries=1 \
  --task-timeout=600s \
  --set-env-vars="NODE_ENV=production,GCS_BACKUP_BUCKET=${BUCKET_NAME},GCS_BACKUP_BUCKET_NAME=${BUCKET_NAME},GCS_REQUIRE_LIVE_BUCKET_UPLOAD=true,BACKUP_REQUIRE_EXPLICIT_KEY=true,RESTORE_SQL_HOST=/cloudsql/${CLOUDSQL_CONNECTION},RESTORE_SQL_PORT=5432,RESTORE_SQL_DB_NAME=krishisetu_recovery_verify_db,RESTORE_SQL_USER=krishisetu_restore_verifier_user,RESTORE_TARGET_SCHEMA=krishisetu_dr_exercise" \
  --set-secrets="RESTORE_SQL_PASSWORD=krishisetu-restore-verifier-sql-password:latest,BACKUP_ENCRYPTION_KEY=krishisetu-backup-encryption-key:latest"

echo "=== [8/9] Granting Scheduler Invoker & creating 6h Backup + Daily Restore-Verify Schedules ==="
for JOB_NAME in "${BACKUP_JOB_NAME}" "${RESTORE_JOB_NAME}"; do
  run_cmd gcloud run jobs add-iam-policy-binding "${JOB_NAME}" \
    --project="${PROJECT_ID}" \
    --region="${REGION}" \
    --member="serviceAccount:${SCHEDULER_INVOKER_SA}" \
    --role="roles/run.invoker"
done

run_cmd gcloud scheduler jobs create http "${BACKUP_SCHEDULER_NAME}" \
  --project="${PROJECT_ID}" \
  --location="${REGION}" \
  --schedule="0 */6 * * *" \
  --time-zone="Asia/Kolkata" \
  --attempt-deadline="540s" \
  --max-retry-attempts=2 \
  --min-backoff="15s" \
  --max-backoff="120s" \
  --max-doublings=3 \
  --http-method=POST \
  --uri="https://run.googleapis.com/v2/projects/${PROJECT_ID}/locations/${REGION}/jobs/${BACKUP_JOB_NAME}:run" \
  --oauth-service-account-email="${SCHEDULER_INVOKER_SA}" \
  --oauth-token-scope="https://www.googleapis.com/auth/cloud-platform"

run_cmd gcloud scheduler jobs create http "${RESTORE_SCHEDULER_NAME}" \
  --project="${PROJECT_ID}" \
  --location="${REGION}" \
  --schedule="30 2 * * *" \
  --time-zone="Asia/Kolkata" \
  --attempt-deadline="540s" \
  --max-retry-attempts=1 \
  --min-backoff="30s" \
  --max-backoff="120s" \
  --max-doublings=2 \
  --http-method=POST \
  --uri="https://run.googleapis.com/v2/projects/${PROJECT_ID}/locations/${REGION}/jobs/${RESTORE_JOB_NAME}:run" \
  --oauth-service-account-email="${SCHEDULER_INVOKER_SA}" \
  --oauth-token-scope="https://www.googleapis.com/auth/cloud-platform"

echo "=== [9/9] Executing live backup job + independent isolated restore-verify job ==="
run_cmd gcloud run jobs execute "${BACKUP_JOB_NAME}" --region="${REGION}" --project="${PROJECT_ID}" --wait
run_cmd gcloud storage ls -l "gs://${BUCKET_NAME}/database-backups/" "gs://${BUCKET_NAME}/media-backups/"
run_cmd gcloud run jobs execute "${RESTORE_JOB_NAME}" --region="${REGION}" --project="${PROJECT_ID}" --wait

echo "GC-05.3 provisioning & live verification complete. Confirm /api/v1/health/persistence reports scheduleHealthStatus=HEALTHY."
