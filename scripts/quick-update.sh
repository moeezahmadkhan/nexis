#!/bin/bash
set -e
cd "$(dirname "$0")/.."

# Configuration
export PROJECT_ID="silmaril-prod"
export REGION="us-central1"
export REPO="us-central1-docker.pkg.dev/silmaril-prod/silmaril-repo"

# Production Variables
export BACKEND_URL="https://silmaril-backend-711505121487.us-central1.run.app"
export GOOGLE_CLIENT_ID="711505121487-2jm24dfttpvqdfett9ub70bggg6g6l1o.apps.googleusercontent.com"

echo "🚀 Starting Quick Update Deployment for Silmaril..."
echo "------------------------------------------------"
echo "Project: $PROJECT_ID"
echo "Region: $REGION"
echo "Backend URL: $BACKEND_URL"
echo "------------------------------------------------"

# 1. Backend
echo "📦 Building & Deploying Backend..."
gcloud builds submit backend --tag "$REPO/backend:latest" --project="$PROJECT_ID"
gcloud run services update silmaril-backend --image "$REPO/backend:latest" --region="$REGION" --project="$PROJECT_ID"

# 2. ML Engine
echo "🧠 Building & Deploying ML Engine..."
gcloud builds submit mlend --tag "$REPO/mlend:latest" --project="$PROJECT_ID"
gcloud run services update silmaril-mlend --image "$REPO/mlend:latest" --region="$REGION" --project="$PROJECT_ID"

# 3. Frontend
echo "🎨 Building & Deploying Frontend..."
gcloud builds submit frontend \
  --config frontend/cloudbuild.yaml \
  --substitutions=_REPO="$REPO",_TAG="latest",_API_URL="$BACKEND_URL",_GOOGLE_CLIENT_ID="$GOOGLE_CLIENT_ID",_ENV="production" \
  --project="$PROJECT_ID"

gcloud run services update silmaril-frontend --image "$REPO/frontend:latest" --region="$REGION" --project="$PROJECT_ID"

echo "------------------------------------------------"
echo "✅ Deployment Complete!"
echo "verify at https://silmaril.cc"
