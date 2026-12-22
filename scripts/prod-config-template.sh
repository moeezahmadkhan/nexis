#!/bin/bash

# --- General ---
export PROJECT_ID="REPLACE_WITH_PROJECT_ID"
export REGION="us-central1"
export REPO_NAME="nexis-repo"

# --- Service Names ---
export BACKEND_SERVICE="nexis-backend"
export FRONTEND_SERVICE="nexis-frontend"
export MLEND_SERVICE="nexis-mlend"
export FRONTEND_DOMAIN="https://nexis.example.com"

# --- Database ---
export SQL_INSTANCE="nexis-db"
export DB_NAME="nexis_db_prod"
export DB_USER="nexis_user"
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
export BUCKET_NAME="REPLACE_WITH_BUCKET_NAME"
export FILE_STORAGE_PREFIX="uploads"
export CRON_SHARED_KEY="change_me_to_something_secure"
export GOOGLE_SA_CLIENT_EMAIL="REPLACE_WITH_SERVICE_ACCOUNT_EMAIL"
export SECRET_STRATEGY="keep"

echo "✅ Environment variables exported."
