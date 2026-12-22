# Production Deployment Documentation: Nexis AI

**Project:** Nexis AI
**Live Environment:** [https://nexis.example.com](https://nexis.example.com)
**Infrastructure:** Google Cloud Platform (GCP)
**Report Date:** February 04, 2026

---

## 1. System Overview

Nexis AI is deployed using a scalable, serverless microservices architecture on Google Cloud Platform. The system utilizes **Google Cloud Run** for compute, ensuring automatic scaling and high availability, backed by fully managed **Cloud SQL** for data persistence.

### Architecture Components

| Service       | Technology       | Infrastructure      | Live Endpoint                        |
| :------------ | :--------------- | :------------------ | :----------------------------------- |
| **Frontend**  | React + Vite     | Cloud Run (2nd Gen) | `https://nexis.example.com`                |
| **Backend**   | NestJS (Node.js) | Cloud Run (2nd Gen) | `https://nexis-backend-*.run.app` |
| **ML Engine** | Python (FastAPI) | Cloud Run (2nd Gen) | `https://nexis-mlend-*.run.app`   |
| **Database**  | PostgreSQL 14    | Cloud SQL           | `nexis-db-instance`               |
| **Storage**   | Object Storage   | Cloud Storage       | YOUR_BUCKET_NAME                   |

---

## 2. Deployment Strategy

The deployment pipeline has been optimized for reliability and zero-downtime updates using automated shell scripts that interface with the Google Cloud CLI (`gcloud`).

### Automated Deployment Workflows

- **`scripts/quick-update.sh`** (Primary):
  - **Scope:** Full Stack (Backend + ML + Frontend).
  - **Process:** Builds optimized Docker images via Cloud Build, pushes to Artifact Registry, and atomically updates all Cloud Run services.
  - **Variables:** Automatically injects production coordinates (`BACKEND_URL`, `GOOGLE_CLIENT_ID`) to prevent configuration drift.

- **`scripts/deploy-frontend.sh`** (UI Targeted):
  - **Scope:** Frontend Only.
  - **Process:** Rebuilds the React artifacts with production environment variables baked in (`VITE_API_URL`) and updates the frontend service.

---

## 3. Environment Configuration

The system relies on a strict set of environment variables to manage connectivity, security, and feature flags.

### 3.1. Frontend Service (Build-Time Variables)

_These variables are baked into the static bundle during the build process._

| Variable                | Description                                   | Value (Production)                   |
| :---------------------- | :-------------------------------------------- | :----------------------------------- |
| `VITE_API_URL`          | The secure endpoint for the Backend API.      | `https://nexis-backend-*.run.app` |
| `VITE_GOOGLE_CLIENT_ID` | Public OAuth Client ID for Google Sign-In.    | `711505121487-2jm24...`              |
| `VITE_ENVIRONMENT`      | Environment flag to toggle logging/analytics. | `production`                         |

### 3.2. Backend Service (Runtime Variables)

_Injected via Google Secret Manager and Cloud Run environment configuration._

| Variable                    | Description                                                   |
| :-------------------------- | :------------------------------------------------------------ |
| `NODE_ENV`                  | Runtime mode (`production`).                                  |
| `DATABASE_URL`              | Connection string for Cloud SQL (via Unix socket).            |
| `JWT_SECRET`                | **[SECRET]** Encryption key for User Auth Tokens.             |
| `OPENAI_API_KEY`            | **[SECRET]** API Key for AI generation features.              |
| `GOOGLE_CLIENT_ID`          | OAuth ID for verifying Google Tokens.                         |
| `GOOGLE_CLIENT_SECRET`      | **[SECRET]** OAuth Secret for server-side operations.         |
| `ML_API_URL`                | Internal URL for the ML Engine service.                       |
| `API_PUBLIC_URL`            | The public URL of the backend itself (for callbacks).         |
| `FRONTEND_URL`              | The confirmed public origin (`https://nexis.example.com`) for CORS. |
| `PROD_MAIN_GOOGLE_SHEET_ID` | ID for the main data synchronization sheet.                   |

### 3.3. ML Engine Service (Runtime Variables)

| Variable             | Description                                                          |
| :------------------- | :------------------------------------------------------------------- |
| `BACKEND_URL`        | URL to report back analysis results (`https://nexis-backend...`). |
| `OPENAI_API_KEY`     | **[SECRET]** Key for LLM-based analysis.                             |
| `ML_CALLBACK_SECRET` | **[SECRET]** Shared secret for securing internal webhooks.           |

---

## 4. Verification & Health Checks

### Critical Connectivity Fix

A key challenge resolved during deployment was the **cross-origin authentication flow**.

- **Problem:** The Frontend initially attempted to use `nexis.example.com` as the API host, causing 404 errors during signup.
- **Resolution:** The build pipeline was updated to explicitly point `VITE_API_URL` to the dedicated Backend Cloud Run service. `nexis.example.com` was also added to the **Authorized JavaScript Origins** in the Google Cloud Console to permit Google Sign-In.

### Live Status

- **Frontend**: Accessible and serving content via HTTPS.
- **Auth**: Google Sign-In and Email Signup flows verified.
- **Database**: Connections active; user data persisting correctly.
- **ML Integration**: Backend successfully dispatches jobs to ML Engine.

---

**Prepared by:** Technical Implementation Team
