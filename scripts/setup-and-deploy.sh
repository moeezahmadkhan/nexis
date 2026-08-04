#!/usr/bin/env bash
# scripts/full-deploy.sh – one-click GCP setup + build + migrate + seed + deploy

set -euo pipefail

# Change to the project root directory
cd "$(dirname "$0")/.."

###############################################################################
#  Config – tweak or export beforehand                                        #
###############################################################################
PROJECT_ID=${PROJECT_ID:?export PROJECT_ID}
REGION=${REGION:?export REGION}
REPO_NAME=${REPO_NAME:?export REPO_NAME}
BACKEND_SERVICE=${BACKEND_SERVICE:?export BACKEND_SERVICE}
FRONTEND_SERVICE=${FRONTEND_SERVICE:?export FRONTEND_SERVICE}
MLEND_SERVICE=${MLEND_SERVICE:?export MLEND_SERVICE}

SQL_INSTANCE=${SQL_INSTANCE:?export SQL_INSTANCE}
DB_NAME=${DB_NAME:?export DB_NAME}
DB_USER=${DB_USER:?export DB_USER}
DB_PASSWORD=${DB_PASSWORD:?export DB_PASSWORD}

# Secrets – **must** be exported before running
OPENAI_API_KEY=${OPENAI_API_KEY:?export OPENAI_API_KEY}
JWT_SECRET=${JWT_SECRET:?export JWT_SECRET}
GOOGLE_CLIENT_SECRET=${GOOGLE_CLIENT_SECRET:?export GOOGLE_CLIENT_SECRET}
GOOGLE_CLIENT_ID=${GOOGLE_CLIENT_ID:?export GOOGLE_CLIENT_ID}

NEXIS_SHARED_DRIVE_ID=${NEXIS_SHARED_DRIVE_ID:?export NEXIS_SHARED_DRIVE_ID}
NEXIS_DROOMS_ROOT_FOLDER_ID=${NEXIS_DROOMS_ROOT_FOLDER_ID:?export NEXIS_DROOMS_ROOT_FOLDER_ID}
NEXIS_BACKUP_SHARED_DRIVE_ID=${NEXIS_BACKUP_SHARED_DRIVE_ID:?export NEXIS_BACKUP_SHARED_DRIVE_ID}
NEXIS_BACKUP_DROOMS_ROOT_FOLDER_ID=${NEXIS_BACKUP_DROOMS_ROOT_FOLDER_ID:?export NEXIS_BACKUP_DROOMS_ROOT_FOLDER_ID}

PROD_MAIN_GOOGLE_SHEET_ID=${PROD_MAIN_GOOGLE_SHEET_ID:?export PROD_MAIN_GOOGLE_SHEET_ID}
PROD_BACKUP_GOOGLE_SHEET_ID=${PROD_BACKUP_GOOGLE_SHEET_ID:?export PROD_BACKUP_GOOGLE_SHEET_ID}

CRON_SHARED_KEY=${CRON_SHARED_KEY:?export CRON_SHARED_KEY}
GOOGLE_SA_CLIENT_EMAIL=${GOOGLE_SA_CLIENT_EMAIL:?export GOOGLE_SA_CLIENT_EMAIL}

BUCKET_NAME=${BUCKET_NAME:?export BUCKET_NAME}
FRONTEND_DOMAIN=${FRONTEND_DOMAIN:?export FRONTEND_DOMAIN}

FILE_STORAGE_PREFIX=${FILE_STORAGE_PREFIX:?export FILE_STORAGE_PREFIX}


# Secret update strategy:
# keep   = add a new version (current behavior)
# prune  = add a new version, then destroy all but the latest N versions (SECRET_KEEP_VERSIONS)
# recreate = delete the secret (if exists) and recreate it with a single fresh version
SECRET_STRATEGY=${SECRET_STRATEGY:-keep}
SECRET_KEEP_VERSIONS=${SECRET_KEEP_VERSIONS:-2} # used only when SECRET_STRATEGY=prune

###############################################################################
# Setup GCP context                                                           #
###############################################################################
gcloud config set project "$PROJECT_ID" >/dev/null
PROJECT_NUMBER=$(gcloud projects describe "$PROJECT_ID" --format='value(projectNumber)')
RUNTIME_SA="${PROJECT_NUMBER}-compute@developer.gserviceaccount.com"
CALLER="user:$(gcloud config get-value account)"
CLOUD_BUILD_SA="${PROJECT_NUMBER}@cloudbuild.gserviceaccount.com"
COMPUTE_DEFAULT_SA="${PROJECT_NUMBER}-compute@developer.gserviceaccount.com"

# Your build logs show it's using the Compute Engine default SA, so:
BUILD_SA="$COMPUTE_DEFAULT_SA"
# If you switch Cloud Build to its default SA later, flip to:
# BUILD_SA="$CLOUD_BUILD_SA"

echo "Runtime SA : $RUNTIME_SA"
echo "Build SA   : $BUILD_SA"
echo "Deploying to $PROJECT_ID ($REGION) as $CALLER"

###############################################################################
# ①  Enable required APIs                                                    #
###############################################################################
gcloud services enable \
  cloudbuild.googleapis.com \
  artifactregistry.googleapis.com \
  run.googleapis.com \
  sqladmin.googleapis.com \
  secretmanager.googleapis.com \
  iam.googleapis.com 
###############################################################################
# ②  IAM – caller + runtime SA                                               #
###############################################################################
for ROLE in \
  roles/cloudbuild.builds.editor \
  roles/artifactregistry.writer \
  roles/run.admin \
  roles/secretmanager.secretAccessor \
  roles/iam.serviceAccountUser; do
  gcloud projects add-iam-policy-binding "$PROJECT_ID" \
    --member="$CALLER" --role="$ROLE" --quiet || true
done

for ROLE in roles/secretmanager.secretAccessor roles/cloudsql.client; do
  gcloud projects add-iam-policy-binding "$PROJECT_ID" \
    --member="serviceAccount:${RUNTIME_SA}" --role="$ROLE" --quiet || true
done

gcloud iam service-accounts add-iam-policy-binding "$RUNTIME_SA" \
  --member="$CALLER" --role="roles/iam.serviceAccountUser" --quiet || true

###############################################################################
# ③  Secrets                                                                 #
###############################################################################
declare -A SECRET_MAP=(
  [openai-api-key]="$OPENAI_API_KEY"
  [jwt-secret]="$JWT_SECRET"
  [google-client-id]="$GOOGLE_CLIENT_ID"
  [google-client-secret]="$GOOGLE_CLIENT_SECRET"

  [nexis-shared-drive-id]="$NEXIS_SHARED_DRIVE_ID"
  [nexis-drooms-root-folder-id]="$NEXIS_DROOMS_ROOT_FOLDER_ID"
  [nexis-backup-shared-drive-id]="$NEXIS_BACKUP_SHARED_DRIVE_ID"
  [nexis-backup-drooms-root-folder-id]="$NEXIS_BACKUP_DROOMS_ROOT_FOLDER_ID"
  [prod-main-google-sheet-id]="$PROD_MAIN_GOOGLE_SHEET_ID"
  [prod-backup-google-sheet-id]="$PROD_BACKUP_GOOGLE_SHEET_ID"
  
  [cron-shared-key]="$CRON_SHARED_KEY"
  [admin-bootstrap-secret]="${ADMIN_BOOTSTRAP_SECRET:-}"
  [ml-callback-secret]="${ML_CALLBACK_SECRET:-}"

  [google-sa-client-email]="$GOOGLE_SA_CLIENT_EMAIL"
)

create_or_update_secret() {
  local name="$1" value="$2"

  case "$SECRET_STRATEGY" in
    recreate)
      if gcloud secrets describe "$name" &>/dev/null; then
        gcloud secrets delete "$name" --quiet
      fi
      gcloud secrets create "$name" --replication-policy=automatic
      printf '%s' "$value" | gcloud secrets versions add "$name" --data-file=- >/dev/null
      ;;
    keep)
      if ! gcloud secrets describe "$name" &>/dev/null; then
        gcloud secrets create "$name" --replication-policy=automatic
      fi
      printf '%s' "$value" | gcloud secrets versions add "$name" --data-file=- >/dev/null
      ;;
    prune)
      if ! gcloud secrets describe "$name" &>/dev/null; then
        gcloud secrets create "$name" --replication-policy=automatic
      fi
      printf '%s' "$value" | gcloud secrets versions add "$name" --data-file=- >/dev/null
      # destroy all but the latest N enabled versions
      mapfile -t versions < <(gcloud secrets versions list "$name" \
        --format='value(name)' | sort -rn)
      if (( ${#versions[@]} > SECRET_KEEP_VERSIONS )); then
        for (( i=SECRET_KEEP_VERSIONS; i<${#versions[@]}; i++ )); do
          gcloud secrets versions destroy "${versions[$i]}" --secret="$name" --quiet || true
        done
      fi
      ;;
    *)
      echo "Unknown SECRET_STRATEGY: $SECRET_STRATEGY" >&2; exit 1;;
  esac
}

for NAME in "${!SECRET_MAP[@]}"; do
  VAL=${SECRET_MAP[$NAME]}
  # Skip empty optional secrets (so your script still works when not set)
  if [[ -z "${VAL}" ]]; then
    echo "Skipping empty secret: $NAME"
    continue
  fi
  create_or_update_secret "$NAME" "$VAL"
done
echo "Secrets ready (strategy=$SECRET_STRATEGY)"

###############################################################################
# ④  Artifact Registry repo                                                  #
###############################################################################
if ! gcloud artifacts repositories describe "$REPO_NAME" --location "$REGION" &>/dev/null; then
  gcloud artifacts repositories create "$REPO_NAME" \
    --repository-format=docker --location "$REGION" \
    --description="Docker repo for Nobi"
fi
REPO="${REGION}-docker.pkg.dev/${PROJECT_ID}/${REPO_NAME}"



###############################################################################
# ④b  IAM on Artifact Registry repo (least privilege)
###############################################################################
# Writer for the build SA (push)
gcloud artifacts repositories add-iam-policy-binding "$REPO_NAME" \
  --location="$REGION" \
  --member="serviceAccount:${BUILD_SA}" \
  --role="roles/artifactregistry.writer"

# Reader for the runtime SA (pull)
gcloud artifacts repositories add-iam-policy-binding "$REPO_NAME" \
  --location="$REGION" \
  --member="serviceAccount:${RUNTIME_SA}" \
  --role="roles/artifactregistry.reader"

# Build SA needs to write logs
gcloud projects add-iam-policy-binding "$PROJECT_ID" \
  --member="serviceAccount:${BUILD_SA}" \
  --role="roles/logging.logWriter" --quiet || true

# Ensure the bucket exists
if ! gcloud storage buckets describe "gs://${BUCKET_NAME}" &>/dev/null; then
  echo "Creating bucket: gs://${BUCKET_NAME}"
  gcloud storage buckets create "gs://${BUCKET_NAME}" --location="$REGION" --project="$PROJECT_ID"
fi

gcloud storage buckets add-iam-policy-binding "gs://${BUCKET_NAME}" \
  --member="serviceAccount:${RUNTIME_SA}" \
  --role="roles/storage.objectCreator" --quiet || true

# Optional (often useful): allow reads of uploaded objects and listing
gcloud storage buckets add-iam-policy-binding "gs://${BUCKET_NAME}" \
  --member="serviceAccount:${RUNTIME_SA}" \
  --role="roles/storage.objectViewer" --quiet || true

###############################################################################
# ⑤  Build backend image                                                     #
###############################################################################
gcloud builds submit backend --tag "$REPO/backend:latest"

###############################################################################
# ⑤  Build mlend image                                                     #
###############################################################################
gcloud builds submit mlend --tag "$REPO/mlend:latest"

###############################################################################
# ⑥  Cloud SQL (instance / DB / user)                                        #
###############################################################################
if ! gcloud sql instances describe "$SQL_INSTANCE" &>/dev/null; then
  gcloud sql instances create "$SQL_INSTANCE" \
    --database-version=POSTGRES_14 --region "$REGION" --tier=db-f1-micro
fi
if ! gcloud sql databases describe "$DB_NAME" --instance "$SQL_INSTANCE" &>/dev/null; then
  gcloud sql databases create "$DB_NAME" --instance "$SQL_INSTANCE"
fi
if ! gcloud sql users describe "$DB_USER" --instance "$SQL_INSTANCE" &>/dev/null; then
  gcloud sql users create "$DB_USER" --instance "$SQL_INSTANCE" --password "$DB_PASSWORD"
else
  echo "User $DB_USER already exists. Ensuring password matches DB_PASSWORD..."
  gcloud sql users set-password "$DB_USER" --instance "$SQL_INSTANCE" --password "$DB_PASSWORD"
fi
CONNECTION_NAME=$(gcloud sql instances describe "$SQL_INSTANCE" --format='value(connectionName)')
DB_URL="postgresql://${DB_USER}:${DB_PASSWORD}@/${DB_NAME}?host=/cloudsql/${CONNECTION_NAME}"

###############################################################################
# ⑦  Migration job (TypeORM, compiled JS)                                    #
###############################################################################
MIG_JOB="${BACKEND_SERVICE}-migration"
gcloud run jobs delete "$MIG_JOB" --region "$REGION" -q || true
gcloud run jobs create "$MIG_JOB" \
  --image "$REPO/backend:latest" \
  --region "$REGION" \
  --service-account "$RUNTIME_SA" \
  --command "sh" --args "-lc,npm run migrate-and-seed:prod" \
  --set-env-vars "NODE_ENV=production,DATABASE_URL=${DB_URL}" \
  --set-cloudsql-instances "$CONNECTION_NAME"
gcloud run jobs execute "$MIG_JOB" --region "$REGION" --wait
echo "Migrations complete"

###############################################################################
# ⑨  Deploy mlend                                                          #
###############################################################################

if [[ ! -f mlend.env ]]; then
  echo "mlend.env not found. Create it with non-secret vars." >&2
  exit 1
fi


MLEND_ENV_VARS=$(grep -v '^#' mlend.env | tr '\n' ',' | sed 's/,$//')


echo "Deploying mlend service…"
gcloud run deploy "$MLEND_SERVICE" \
  --image "$REPO/mlend:latest" \
  --region "$REGION" \
  --platform managed \
  --allow-unauthenticated \
  --service-account "$RUNTIME_SA" \
  --set-env-vars "${MLEND_ENV_VARS},BACKEND_URL=pending" \
  --memory=2Gi \
  --cpu=2 \
  --concurrency=5 \
  --min-instances=1 \
  --max-instances=4 \
  --no-cpu-throttling \
  --update-secrets \
    "OPENAI_API_KEY=openai-api-key:latest,ML_CALLBACK_SECRET=ml-callback-secret:latest"


MLEND_URL=$(gcloud run services describe "$MLEND_SERVICE" --region "$REGION" --format='value(status.url)')
echo "MLend URL: $MLEND_URL"

###############################################################################
# ⑨  Deploy backend                                                          #
###############################################################################
if [[ ! -f backend.env ]]; then
  echo "backend.env not found. Create it with non-secret vars." >&2
  exit 1
fi

BACKEND_ENV_VARS=$(grep -v '^#' backend.env | tr '\n' ',' | sed 's/,$//')


echo "Deploying backend service…"
gcloud run deploy "$BACKEND_SERVICE" \
  --image "$REPO/backend:latest" \
  --region "$REGION" \
  --platform managed \
  --allow-unauthenticated \
  --cpu=1 \
  --memory=512Mi \
  --concurrency=50 \
  --min-instances=1 \
  --max-instances=10 \
  --service-account "$RUNTIME_SA" \
  --add-cloudsql-instances "$CONNECTION_NAME" \
  --set-env-vars "${BACKEND_ENV_VARS},NODE_ENV=production,DATABASE_URL=${DB_URL},ML_API_URL=${MLEND_URL},API_PUBLIC_URL=pending,FRONTEND_URL=pending,BUCKET_NAME=${BUCKET_NAME},FILE_STORAGE_PREFIX=${FILE_STORAGE_PREFIX}" \
  --update-secrets "\
OPENAI_API_KEY=openai-api-key:latest,\
JWT_SECRET=jwt-secret:latest,\
GOOGLE_CLIENT_ID=google-client-id:latest,\
GOOGLE_CLIENT_SECRET=google-client-secret:latest,\
NEXIS_SHARED_DRIVE_ID=nexis-shared-drive-id:latest,\
NEXIS_DROOMS_ROOT_FOLDER_ID=nexis-drooms-root-folder-id:latest,\
NEXIS_BACKUP_SHARED_DRIVE_ID=nexis-backup-shared-drive-id:latest,\
NEXIS_BACKUP_DROOMS_ROOT_FOLDER_ID=nexis-backup-drooms-root-folder-id:latest,\
PROD_MAIN_GOOGLE_SHEET_ID=prod-main-google-sheet-id:latest,\
PROD_BACKUP_GOOGLE_SHEET_ID=prod-backup-google-sheet-id:latest,\

GOOGLE_SA_CLIENT_EMAIL=google-sa-client-email:latest,\
CRON_SHARED_KEY=cron-shared-key:latest,\
ADMIN_BOOTSTRAP_SECRET=admin-bootstrap-secret:latest,\
ML_CALLBACK_SECRET=ml-callback-secret:latest"


BACKEND_URL=$(gcloud run services describe "$BACKEND_SERVICE" --region "$REGION" --format='value(status.url)')
echo "Backend URL: $BACKEND_URL"

echo "Updating backend with API_PUBLIC_URL…"
gcloud run services update "$BACKEND_SERVICE" \
  --region "$REGION" \
  --add-cloudsql-instances "$CONNECTION_NAME" \
  --update-env-vars "NODE_ENV=production,DATABASE_URL=${DB_URL},ML_API_URL=${MLEND_URL},API_PUBLIC_URL=${BACKEND_URL},FRONTEND_URL=${FRONTEND_DOMAIN},BUCKET_NAME=${BUCKET_NAME},FILE_STORAGE_PREFIX=${FILE_STORAGE_PREFIX}"

###############################################################################
# ⑪  Build + push frontend with real API URL + Client ID                     #
###############################################################################
gcloud builds submit frontend \
  --config frontend/cloudbuild.yaml \
  --substitutions=_REPO="$REPO",_TAG="latest",_API_URL="$BACKEND_URL",_GOOGLE_CLIENT_ID="$GOOGLE_CLIENT_ID",_ENV="production"

###############################################################################
# ⑫  Deploy frontend                                                         #
###############################################################################
gcloud run deploy "$FRONTEND_SERVICE" \
  --image "$REPO/frontend:latest" \
  --region "$REGION" \
  --cpu=1 \
  --memory=256Mi \
  --concurrency=80 \
  --min-instances=1 \
  --max-instances=5 \
  --platform managed \
  --allow-unauthenticated
FRONTEND_URL=$(gcloud run services describe "$FRONTEND_SERVICE" --region "$REGION" --format='value(status.url)')


echo "Updating mlend with BACKEND_URL for CORS…"
gcloud run services update "$MLEND_SERVICE" \
  --region "$REGION" \
  --update-env-vars "BACKEND_URL=${BACKEND_URL}"

# echo "Updating backend with FRONTEND_URL for CORS…"
# gcloud run services update "$BACKEND_SERVICE" \
#   --region "$REGION" \
#   --add-cloudsql-instances "$CONNECTION_NAME" \
#     --update-env-vars "NODE_ENV=production,DATABASE_URL=${DB_URL},ML_API_URL=${MLEND_URL},API_PUBLIC_URL=${BACKEND_URL},FRONTEND_URL=${FRONTEND_URL},BUCKET_NAME=${BUCKET_NAME},FILE_STORAGE_PREFIX=${FILE_STORAGE_PREFIX}"


###############################################################################
# All done                                                                    #
###############################################################################
echo -e "\n  Deployment finished!"
echo "Backend  ➜ $BACKEND_URL"
echo "Frontend ➜ $FRONTEND_URL"
echo "MLend ➜ $MLEND_URL"
echo "OAuth ID ➜ $GOOGLE_CLIENT_ID"
