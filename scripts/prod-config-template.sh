#!/bin/bash

# --- General ---
export PROJECT_ID="silmaril-prod"
export REGION="us-central1"
export REPO_NAME="silmaril-repo"

# --- Service Names ---
export BACKEND_SERVICE="silmaril-backend"
export FRONTEND_SERVICE="silmaril-frontend"
export MLEND_SERVICE="silmaril-mlend"
export FRONTEND_DOMAIN="https://silmaril.cc"

# --- Database ---
export SQL_INSTANCE="silmaril-db"
export DB_NAME="nexis_db_prod"
export DB_USER="silmaril_user"
export DB_PASSWORD="REPLACE_WITH_REAL_PASSWORD"

# --- Secrets (REPLACE THESE) ---
export OPENAI_API_KEY="sk-..."
export JWT_SECRET="..."
export GOOGLE_CLIENT_ID="711505121487-2jm24dfttpvqdfett9ub70bggg6g6l1o.apps.googleusercontent.com"
export GOOGLE_CLIENT_SECRET="..."

# --- Drive / Sheets IDs (REPLACE THESE) ---
export NEXIS_SHARED_DRIVE_ID="..."
export NEXIS_DROOMS_ROOT_FOLDER_ID="..."
export NEXIS_BACKUP_SHARED_DRIVE_ID="..."
export NEXIS_BACKUP_DROOMS_ROOT_FOLDER_ID="..."

export PROD_MAIN_GOOGLE_SHEET_ID="..."
export PROD_BACKUP_GOOGLE_SHEET_ID="..."

# --- Other ---
export BUCKET_NAME="silmaril-prod-uploads"
export FILE_STORAGE_PREFIX="uploads"
export CRON_SHARED_KEY="change_me_to_something_secure"
export GOOGLE_SA_CLIENT_EMAIL="silmaril-prod-sa@silmaril-prod.iam.gserviceaccount.com"
export SECRET_STRATEGY="keep"

echo "✅ Environment variables exported."
