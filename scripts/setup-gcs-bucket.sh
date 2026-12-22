#!/usr/bin/env bash
cd "$(dirname "$0")/.."
# scripts/setup-gcs-bucket.sh
# Idempotently create a GCS bucket for file uploads, make it public (via IAM),
# and echo backend env vars.

set -euo pipefail

###############################################################################
# Required env vars
###############################################################################
PROJECT_ID=${PROJECT_ID:?export PROJECT_ID}
REGION=${REGION:?export REGION}
BUCKET_NAME=${BUCKET_NAME:?export BUCKET_NAME}               # e.g. dlx-uploads-prod
FILE_STORAGE_PREFIX=${FILE_STORAGE_PREFIX:-pitch-decks}      # optional, default

###############################################################################
# Helpers
###############################################################################
need() { command -v "$1" >/dev/null 2>&1 || { echo "Missing command: $1" >&2; exit 1; }; }
info() { echo "[$(date +'%H:%M:%S')] $*"; }

need gcloud
need gsutil

info "Project: $PROJECT_ID"
info "Bucket:  gs://$BUCKET_NAME (region: $REGION)"
info "Prefix:  $FILE_STORAGE_PREFIX"

gcloud config set project "$PROJECT_ID" >/dev/null

# Runtime SA (Cloud Run default)
PROJECT_NUMBER=$(gcloud projects describe "$PROJECT_ID" --format='value(projectNumber)')
RUNTIME_SA="${PROJECT_NUMBER}-compute@developer.gserviceaccount.com"

###############################################################################
# Create bucket if needed (Uniform Bucket-Level Access ON)
###############################################################################
if gsutil ls -b "gs://$BUCKET_NAME" >/dev/null 2>&1; then
  info "Bucket already exists, reusing."
else
  info "Creating bucket with uniform bucket-level access…"
  gsutil mb -l "$REGION" -b on "gs://$BUCKET_NAME"
fi

###############################################################################
# Enable object versioning (safe rollback)
###############################################################################
info "Enabling versioning…"
gsutil versioning set on "gs://$BUCKET_NAME"

###############################################################################
# Public access setup (works with UBLA):
# - Ensure Public Access Prevention is INHERITED (not enforced)
# - Grant world-read via IAM: allUsers -> storage.objectViewer
###############################################################################
info "Setting Public Access Prevention = inherited…"
gsutil pap set inherited "gs://$BUCKET_NAME"
gsutil pap get "gs://$BUCKET_NAME" | sed 's/^/[pap] /'

info "Granting public read (allUsers:roles/storage.objectViewer)…"
gsutil iam ch allUsers:roles/storage.objectViewer "gs://$BUCKET_NAME"

# Show resulting IAM (helpful for debugging)
info "Current IAM policy (trimmed):"
gsutil iam get "gs://$BUCKET_NAME" | (grep -E 'allUsers|serviceAccount:' || true) | sed 's/^/[iam] /'

###############################################################################
# Grant runtime service account write/admin on objects
###############################################################################
info "Granting roles/storage.objectAdmin to ${RUNTIME_SA}…"
gsutil iam ch "serviceAccount:${RUNTIME_SA}:roles/storage.objectAdmin" "gs://$BUCKET_NAME"

###############################################################################
# Echo vars for backend env
###############################################################################
echo
echo "Add these to backend env:"
echo "  FILE_STORAGE_BUCKET=$BUCKET_NAME"
echo "  FILE_STORAGE_PREFIX=$FILE_STORAGE_PREFIX"
echo
echo "Example public URL:"
echo "  https://storage.googleapis.com/$BUCKET_NAME/${FILE_STORAGE_PREFIX}/<id>.pdf"
echo
echo "Note:"
echo "  • Bucket is public via IAM (allUsers:objectViewer)."
echo "  • With UBLA on, DO NOT use file.makePublic() in code (ACLs are disabled)."
