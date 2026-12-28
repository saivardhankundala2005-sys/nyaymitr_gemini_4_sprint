#!/usr/bin/env bash
set -euo pipefail

# One-command Google Cloud Shell deployment for NyayaMitra AI
# Usage:
#   export GEMINI_API_KEY="your-key-here"
#   bash deploy/deploy_cloud_shell.sh

PROJECT_ID="${GOOGLE_CLOUD_PROJECT:-$(gcloud config get-value project --quiet)}"
REGION="${REGION:-asia-south1}"
SECRET_NAME="nyayamitra-gemini-api-key"
REPO_NAME="nyayamitra"

if [[ -z "${PROJECT_ID}" ]]; then
  echo "ERROR: No GCP project set. Run: gcloud config set project YOUR_PROJECT_ID"
  exit 1
fi

if [[ -z "${GEMINI_API_KEY:-}" ]]; then
  echo "ERROR: GEMINI_API_KEY is not set. Run:"
  echo '  export GEMINI_API_KEY="YOUR_GEMINI_API_KEY"'
  exit 1
fi

echo "=== Deploying NyayaMitra AI to Google Cloud Run ==="
echo "Project : ${PROJECT_ID}"
echo "Region  : ${REGION}"

# 1. Enable required Google Cloud APIs
gcloud services enable \
  run.googleapis.com \
  cloudbuild.googleapis.com \
  artifactregistry.googleapis.com \
  firestore.googleapis.com \
  secretmanager.googleapis.com \
  --project="${PROJECT_ID}" --quiet

# 2. Store GEMINI_API_KEY securely in Secret Manager
if ! gcloud secrets describe "${SECRET_NAME}" --project="${PROJECT_ID}" >/dev/null 2>&1; then
  gcloud secrets create "${SECRET_NAME}" \
    --replication-policy="automatic" \
    --project="${PROJECT_ID}" --quiet
fi
printf '%s' "${GEMINI_API_KEY}" | gcloud secrets versions add "${SECRET_NAME}" \
  --data-file=- --project="${PROJECT_ID}" --quiet

# Grant Cloud Run default compute service account access to the secret & Firestore
PROJECT_NUMBER="$(gcloud projects describe "${PROJECT_ID}" --format='value(projectNumber)' --quiet)"
SA_EMAIL="${PROJECT_NUMBER}-compute@developer.gserviceaccount.com"
gcloud secrets add-iam-policy-binding "${SECRET_NAME}" \
  --member="serviceAccount:${SA_EMAIL}" \
  --role="roles/secretmanager.secretAccessor" \
  --project="${PROJECT_ID}" --quiet >/dev/null

# 3. Ensure Artifact Registry repo exists for the frontend image
if ! gcloud artifacts repositories describe "${REPO_NAME}" --location="${REGION}" --project="${PROJECT_ID}" >/dev/null 2>&1; then
  gcloud artifacts repositories create "${REPO_NAME}" \
    --repository-format=docker \
    --location="${REGION}" \
    --project="${PROJECT_ID}" --quiet
fi

# 4. Deploy FastAPI Backend to Cloud Run
echo ">>> Deploying FastAPI Backend (nyayamitra-backend)..."
gcloud run deploy nyayamitra-backend \
  --source=./backend \
  --project="${PROJECT_ID}" \
  --region="${REGION}" \
  --allow-unauthenticated \
  --memory=2Gi \
  --cpu=2 \
  --min-instances=0 \
  --max-instances=5 \
  --timeout=120 \
  --set-env-vars="GOOGLE_CLOUD_PROJECT=${PROJECT_ID}" \
  --set-secrets="GEMINI_API_KEY=${SECRET_NAME}:latest" \
  --quiet

BACKEND_URL="$(gcloud run services describe nyayamitra-backend --project="${PROJECT_ID}" --region="${REGION}" --format='value(status.url)' --quiet)"
echo ">>> Backend Live URL: ${BACKEND_URL}"

# 5. Build & Push Next.js Frontend with NEXT_PUBLIC_API_URL baked in
FRONTEND_IMAGE="${REGION}-docker.pkg.dev/${PROJECT_ID}/${REPO_NAME}/nyayamitra-frontend:latest"
echo ">>> Building Next.js Frontend image with NEXT_PUBLIC_API_URL=${BACKEND_URL}..."
gcloud auth configure-docker "${REGION}-docker.pkg.dev" --quiet
docker build \
  --build-arg "NEXT_PUBLIC_API_URL=${BACKEND_URL}" \
  -t "${FRONTEND_IMAGE}" \
  ./frontend
docker push "${FRONTEND_IMAGE}"

# 6. Deploy Next.js Frontend to Cloud Run
echo ">>> Deploying Next.js Frontend (nyayamitra-frontend)..."
gcloud run deploy nyayamitra-frontend \
  --image="${FRONTEND_IMAGE}" \
  --project="${PROJECT_ID}" \
  --region="${REGION}" \
  --allow-unauthenticated \
  --port=3000 \
  --memory=512Mi \
  --cpu=1 \
  --min-instances=0 \
  --max-instances=5 \
  --set-env-vars="NEXT_PUBLIC_API_URL=${BACKEND_URL}" \
  --quiet

FRONTEND_URL="$(gcloud run services describe nyayamitra-frontend --project="${PROJECT_ID}" --region="${REGION}" --format='value(status.url)' --quiet)"

echo ""
echo "=========================================================="
echo "  NyayaMitra AI Deployed Successfully on Google Cloud Run"
echo "=========================================================="
echo "  Frontend URL : ${FRONTEND_URL}"
echo "  Backend URL  : ${BACKEND_URL}"
echo "  API Docs     : ${BACKEND_URL}/docs"
echo "=========================================================="
