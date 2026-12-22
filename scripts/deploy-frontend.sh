#!/bin/bash
cd "$(dirname "$0")/.."
set -e

# Configuration: no defaults, so builds never go to a project you do not own
export PROJECT_ID="${PROJECT_ID:?set PROJECT_ID to a GCP project you own}"
export REGION="us-central1"
export REPO="us-central1-docker.pkg.dev/$PROJECT_ID/nexis-repo"

# Production Variables
export BACKEND_URL="${BACKEND_URL:?set BACKEND_URL to the deployed backend URL}"
export GOOGLE_CLIENT_ID="711505121487-2jm24dfttpvqdfett9ub70bggg6g6l1o.apps.googleusercontent.com"

echo "🚀 Deploying Frontend Only..."
echo "------------------------------------------------"
echo "Backend URL: $BACKEND_URL"
echo "------------------------------------------------"

gcloud builds submit frontend \
  --config frontend/cloudbuild.yaml \
  --substitutions=_REPO="$REPO",_TAG="latest",_API_URL="$BACKEND_URL",_GOOGLE_CLIENT_ID="$GOOGLE_CLIENT_ID",_ENV="production" \
  --project="$PROJECT_ID"

gcloud run services update nexis-frontend --image "$REPO/frontend:latest" --region="$REGION" --project="$PROJECT_ID"

echo "------------------------------------------------"
echo "✅ Frontend Deployment Complete!"
echo "verify at https://nexis.example.com"
