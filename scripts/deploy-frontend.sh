#!/bin/bash
cd "$(dirname "$0")/.."
set -e

# Configuration
export PROJECT_ID="nexis-prod"
export REGION="us-central1"
export REPO="us-central1-docker.pkg.dev/nexis-prod/nexis-repo"

# Production Variables
export BACKEND_URL="https://nexis-backend-711505121487.us-central1.run.app"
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
