<#
.SYNOPSIS
  Deploys NyayaMitra AI (FastAPI backend + Next.js frontend) to Google Cloud Run
  in project gemini-sprints26hyd-1280 with Secret Manager (no plaintext API keys).
#>
param(
    [string]$ProjectId = "gemini-sprints26hyd-1280",
    [string]$Region = "asia-south1",
    [string]$SecretName = "nyayamitra-gemini-api-key"
)

$ErrorActionPreference = "Stop"

Write-Host "=== NyayaMitra AI Cloud Run Deployment ===" -ForegroundColor Cyan
Write-Host "Project: $ProjectId | Region: $Region"

# 1. Enable required Google Cloud APIs
gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com firestore.googleapis.com secretmanager.googleapis.com --project $ProjectId

# 2. Ensure Secret Manager secret exists (create from local .env if missing)
$secretExists = gcloud secrets list --project $ProjectId --filter="name:$SecretName" --format="value(name)"
if (-not $secretExists) {
    Write-Host "Creating Secret Manager secret '$SecretName'..." -ForegroundColor Yellow
    gcloud secrets create $SecretName --replication-policy="automatic" --project $ProjectId
    Write-Host "IMPORTANT: Add your GEMINI_API_KEY version with:" -ForegroundColor Yellow
    Write-Host "  echo -n 'YOUR_KEY' | gcloud secrets versions add $SecretName --data-file=- --project $ProjectId"
    exit 1
}

# 3. Deploy FastAPI Backend (with Secret Manager mount + Firestore ADC)
Write-Host "Deploying FastAPI Backend..." -ForegroundColor Green
gcloud run deploy nyayamitra-backend `
    --source ./backend `
    --project $ProjectId `
    --region $Region `
    --allow-unauthenticated `
    --memory 2Gi `
    --cpu 2 `
    --min-instances 0 `
    --max-instances 5 `
    --set-env-vars "GOOGLE_CLOUD_PROJECT=$ProjectId" `
    --set-secrets "GEMINI_API_KEY=${SecretName}:latest"

$BackendUrl = gcloud run services describe nyayamitra-backend --project $ProjectId --region $Region --format="value(status.url)"
Write-Host "Backend Live URL: $BackendUrl" -ForegroundColor Cyan

# 4. Build & Deploy Next.js Frontend pointing to BackendUrl
Write-Host "Deploying Next.js Frontend..." -ForegroundColor Green
gcloud builds submit ./frontend `
    --project $ProjectId `
    --tag "gcr.io/$ProjectId/nyayamitra-frontend" `
    --substitutions="_NEXT_PUBLIC_API_URL=$BackendUrl"

gcloud run deploy nyayamitra-frontend `
    --image "gcr.io/$ProjectId/nyayamitra-frontend" `
    --project $ProjectId `
    --region $Region `
    --allow-unauthenticated `
    --port 3000 `
    --memory 512Mi `
    --set-env-vars "NEXT_PUBLIC_API_URL=$BackendUrl"

$FrontendUrl = gcloud run services describe nyayamitra-frontend --project $ProjectId --region $Region --format="value(status.url)"
Write-Host "=== Deployment Complete ===" -ForegroundColor Green
Write-Host "Frontend URL: $FrontendUrl" -ForegroundColor Cyan
Write-Host "Backend URL : $BackendUrl" -ForegroundColor Cyan
