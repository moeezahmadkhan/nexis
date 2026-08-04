Migration doc: Serverless to GCP VM with Docker
================================================

## 1. Current deployment (Cloud Run, serverless)

This section summarizes what the existing `scripts/setup-and-deploy.sh` script does when deploying Silmaril to **Google Cloud Run**.

- **APIs & IAM**
  - Enables the required GCP APIs: Cloud Build, Artifact Registry, Cloud Run, Cloud SQL Admin, Secret Manager, IAM.
  - Sets the GCP project and region, and resolves:
    - **Runtime service account**: `${PROJECT_NUMBER}-compute@developer.gserviceaccount.com`.
    - **Build service account**: either the Compute Engine default SA or the Cloud Build SA.
  - Grants IAM roles to:
    - The *caller* (your user account) so it can run Cloud Build, create Cloud Run services, manage secrets, etc.
    - The runtime SA so it can:
      - Access Secret Manager (`roles/secretmanager.secretAccessor`).
      - Connect to Cloud SQL (`roles/cloudsql.client`).
      - Read/write to the GCS uploads bucket.

- **Secrets (Secret Manager)**
  - Takes environment variables such as:
    - `OPENAI_API_KEY`, `JWT_SECRET`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`
    - `NEXIS_SHARED_DRIVE_ID`, `NEXIS_DROOMS_ROOT_FOLDER_ID`, `NEXIS_BACKUP_SHARED_DRIVE_ID`, `NEXIS_BACKUP_DROOMS_ROOT_FOLDER_ID`
    - `PROD_MAIN_GOOGLE_SHEET_ID`, `PROD_BACKUP_GOOGLE_SHEET_ID`
    - `CRON_SHARED_KEY`, `ADMIN_BOOTSTRAP_SECRET`, `ML_CALLBACK_SECRET`
    - `GOOGLE_SA_CLIENT_EMAIL`
  - Creates/updates Secret Manager secrets with those values using the configured `SECRET_STRATEGY` (`keep`, `prune`, or `recreate`).

- **Artifact Registry & images**
  - Ensures a Docker Artifact Registry repo `${REPO_NAME}` exists (e.g. `silmaril-repo`).
  - Grants writer access to the *build SA* and reader access to the *runtime SA*.
  - Builds and pushes images:
    - `backend` via `gcloud builds submit backend --tag "$REPO/backend:latest"`.
    - `mlend` via `gcloud builds submit mlend --tag "$REPO/mlend:latest"`.

- **Cloud SQL (Postgres)**
  - Ensures a Cloud SQL instance `${SQL_INSTANCE}` for Postgres 14 exists.
  - Ensures a database `${DB_NAME}` and user `${DB_USER}` (with `${DB_PASSWORD}`) exist.
  - Computes the Cloud SQL connection string:
    - `CONNECTION_NAME=$(gcloud sql instances describe "$SQL_INSTANCE" --format='value(connectionName)')`
    - `DB_URL="postgresql://${DB_USER}:${DB_PASSWORD}@/${DB_NAME}?host=/cloudsql/${CONNECTION_NAME}"`
  - Note: this uses the **Unix socket** path `/cloudsql/CONNECTION_NAME`, which is specific to Cloud Run / GCE.

- **Migration job (TypeORM, compiled JS)**
  - Creates a **Cloud Run Job** named `${BACKEND_SERVICE}-migration` using the backend image.
  - Command: `npm run migrate-and-seed:prod` with:
    - `NODE_ENV=production`
    - `DATABASE_URL=${DB_URL}`
    - Attached Cloud SQL instance: `--set-cloudsql-instances "$CONNECTION_NAME"`.
  - Executes the job and waits for completion, running DB migrations and seeders.

- **ML Engine (MLend) service**
  - Expects an `mlend.env` file in the repo with **non-secret** variables.
  - Builds a comma-separated `MLEND_ENV_VARS` from that file and deploys a Cloud Run service `${MLEND_SERVICE}`:
    - Image: `$REPO/mlend:latest`
    - Platform: Cloud Run (fully managed), public (`--allow-unauthenticated`).
    - Env vars: `${MLEND_ENV_VARS},BACKEND_URL=pending`.
    - Resources: `--memory=2Gi`, `--cpu=2`, `--concurrency=5`, `--min-instances=1`, `--max-instances=4`, `--no-cpu-throttling`.
    - Secrets injected via `--update-secrets "OPENAI_API_KEY=...,ML_CALLBACK_SECRET=..."`.
  - Reads back the live MLend URL with:
    - `MLEND_URL=$(gcloud run services describe "$MLEND_SERVICE" --region "$REGION" --format='value(status.url)')`.

- **Backend service**
  - Expects a `backend.env` file with **non-secret** variables.
  - Builds `BACKEND_ENV_VARS` from that file and deploys `${BACKEND_SERVICE}` to Cloud Run:
    - Image: `$REPO/backend:latest`.
    - Attached Cloud SQL instance (`--add-cloudsql-instances "$CONNECTION_NAME"`).
    - Env vars:
      - `${BACKEND_ENV_VARS}` plus:
      - `NODE_ENV=production`
      - `DATABASE_URL=${DB_URL}`
      - `ML_API_URL=${MLEND_URL}`
      - `API_PUBLIC_URL=pending`
      - `FRONTEND_URL=pending`
      - `BUCKET_NAME=${BUCKET_NAME}`
      - `FILE_STORAGE_PREFIX=${FILE_STORAGE_PREFIX}`
    - Secrets injected via `--update-secrets` mapping the Secret Manager keys to env vars.
    - Resources: `cpu=1`, `memory=512Mi`, `concurrency=50`, `min-instances=1`, `max-instances=10`.
  - After deploy, looks up the backend URL:
    - `BACKEND_URL=$(gcloud run services describe "$BACKEND_SERVICE" --region "$REGION" --format='value(status.url)')`.
  - Then updates the backend service to set `API_PUBLIC_URL=${BACKEND_URL}` and `FRONTEND_URL=${FRONTEND_DOMAIN}`, keeping the DB and ML configs the same.

- **Frontend service**
  - Uses [frontend/cloudbuild.yaml](../frontend/cloudbuild.yaml) to build the frontend image with Docker:
    - Build args:
      - `VITE_API_URL=${_API_URL}` (the backend URL).
      - `VITE_GOOGLE_CLIENT_ID=${_GOOGLE_CLIENT_ID}`.
      - `VITE_ENVIRONMENT=${_ENV}` (e.g. `production`).
  - Cloud Build pushes the image `${_REPO}/frontend:${_TAG}` to Artifact Registry.
  - The script then deploys `${FRONTEND_SERVICE}` to Cloud Run with:
    - Image: `$REPO/frontend:latest`.
    - Platform: Cloud Run (fully managed), `--allow-unauthenticated`.
    - Resources: `cpu=1`, `memory=256Mi`, `concurrency=80`, `min-instances=1`, `max-instances=5`.
  - Finally:
    - Reads `FRONTEND_URL` from the service.
    - Updates MLend with `BACKEND_URL=${BACKEND_URL}` (for CORS).

In short: **today** the system is fully serverless on Cloud Run, with **images built by Cloud Build**, **env + non-secret config** in `backend.env` / `mlend.env`, **secrets** in Secret Manager, and **database** in Cloud SQL accessed via Unix sockets.

---

## 2. What changes for VM + Docker

The migration goal is to run the same three services (backend, MLend, frontend) on a **single GCP VM** using **Docker** (and optionally Docker Compose), instead of separate Cloud Run services.

Key changes:

| Aspect            | Current (serverless)                     | VM + Docker                                                                                                                  |
| ----------------- | ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| **Compute**       | Three Cloud Run services                 | One VM; containers for backend, frontend, mlend (and optionally DB or Cloud SQL Proxy).                                      |
| **Database**      | Cloud SQL, connect via `/cloudsql/...`   | Option A: Postgres in Docker (e.g. `db` service). Option B: Cloud SQL Proxy container + same Cloud SQL.                      |
| **Secrets**       | Secret Manager → Cloud Run               | Env file(s) on VM (e.g. `/etc/opt/silmaril/prod.env` or `.env` for compose). No Secret Manager unless you add a fetcher.     |
| **Build**         | `gcloud builds submit` per service       | Build images on VM (`docker build`) or in CI and pull from Artifact Registry. Frontend still needs build-args at build time. |
| **Migration**     | Cloud Run Job with backend image         | Run backend container once with `npm run migrate-and-seed:prod` (or a dedicated migration container).                        |
| **Networking**    | Cloud Run URLs; backend ↔ mlend via URL  | Backend ↔ mlend via Docker network (e.g. `http://mlend:5000`).                                                               |
| **TLS / ingress** | Managed by Cloud Run                     | Nginx or Caddy on VM; reverse proxy to backend/frontend/mlend (or only frontend, with backend/mlend internal).               |
| **Env source**    | backend.env + mlend.env + Secret Manager | Single (or split) prod env file; all vars explicit.                                                                          |

The same Dockerfiles are reused:

- [backend/Dockerfile](../backend/Dockerfile)
- [mlend/Dockerfile](../mlend/Dockerfile)
- [frontend/Dockerfile](../frontend/Dockerfile)

Only the **orchestration** (Cloud Run → Docker on a VM) and the **source of environment variables / secrets** change.

---

## 3. VM + Docker preparation

This section outlines how to prepare a VM-based deployment using Docker and (optionally) Docker Compose. It does not prescribe one exact compose file, but describes the expected pieces so you can adapt to your infra.

### 3.1 High-level layout on the VM

- **VM OS**: e.g. Ubuntu on Compute Engine, with:
  - Docker (and optionally Docker Compose / Docker Compose plugin) installed.
  - Nginx or Caddy installed for TLS termination and reverse proxying.
- **Code / config directory**:
  - Clone the repo (or deploy artifacts) under `/opt/silmaril` or similar.
  - Place a **production env file** with all required env vars (see sample in section 4) at:
    - e.g. `/etc/opt/silmaril/prod.env`.

### 3.2 Containers / services

Typical Docker Compose services:

- `db` (optional if using Cloud SQL instead of local Postgres)
  - Image: `postgres:14`.
  - Env/volume: `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD`; data volume.
  - The backend connects via `DATABASE_URL=postgresql://nexis_user:PASSWORD@db:5432/nexis_db_prod`.

- `mlend`
  - Image: built from [mlend/Dockerfile](../mlend/Dockerfile) or pulled from Artifact Registry.
  - Env:
    - `OPENAI_API_KEY`
    - `BACKEND_URL` (for callbacks and CORS), usually `http://backend:8000` inside the Docker network.
    - `ML_CALLBACK_SECRET`
    - Any additional MLend config from `mlend.env` (e.g. `HOST`, `PORT`, etc.).

- `backend`
  - Image: built from [backend/Dockerfile](../backend/Dockerfile) or pulled from Artifact Registry.
  - Env:
    - `NODE_ENV=production`
    - `DATABASE_URL` (local Postgres or Cloud SQL Proxy)
    - `ML_API_URL=http://mlend:5000`
    - `API_PUBLIC_URL=https://your-domain.com/api`
    - `FRONTEND_URL=https://your-domain.com`
    - `BUCKET_NAME`, `FILE_STORAGE_PREFIX`
    - Secrets: `JWT_SECRET`, `OPENAI_API_KEY` (if used), `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_SA_CLIENT_EMAIL`
    - Drive/Sheets IDs: `NEXIS_SHARED_DRIVE_ID`, `NEXIS_DROOMS_ROOT_FOLDER_ID`, `NEXIS_BACKUP_SHARED_DRIVE_ID`, `NEXIS_BACKUP_DROOMS_ROOT_FOLDER_ID`, `PROD_MAIN_GOOGLE_SHEET_ID`, `PROD_BACKUP_GOOGLE_SHEET_ID`
    - Internal secrets: `CRON_SHARED_KEY`, `ADMIN_BOOTSTRAP_SECRET`, `ML_CALLBACK_SECRET`

- `frontend`
  - Image: built from [frontend/Dockerfile](../frontend/Dockerfile).
  - Build-time args:
    - `VITE_API_URL=https://your-domain.com/api`
    - `VITE_GOOGLE_CLIENT_ID=<same as backend>`
    - `VITE_ENV=production`
  - Runtime: static server (e.g. `serve`) listening on an internal port (e.g. `4173` or `8080`) behind the reverse proxy.

- `cloud-sql-proxy` (optional, if you want to keep Cloud SQL instead of local Postgres)
  - Image: `gcr.io/cloudsql-docker/gce-proxy:latest`.
  - Command connecting to `${SQL_INSTANCE}`.
  - Backend’s `DATABASE_URL` would then use `host=cloud-sql-proxy` and the Cloud SQL port.

### 3.3 Reverse proxy (Nginx / Caddy)

On the VM, configure a reverse proxy such as Nginx:

- Terminate TLS for `https://your-domain.com`.
- Route:
  - `/` and static paths to the `frontend` container.
  - `/api` to the `backend` container (e.g. `http://backend:8000`).
  - Optionally, a health endpoint or internal path to MLend if you want to reach it externally.

The **public URLs** that appear in the env file should align with this proxy:

- `API_PUBLIC_URL=https://your-domain.com/api`
- `FRONTEND_URL=https://your-domain.com`

### 3.4 Running migrations on the VM

On Cloud Run, migrations were executed via a **Cloud Run Job**. On the VM:

- Use the backend container image and run the migration command once:

```bash
docker compose run --rm backend npm run migrate-and-seed:prod
```

- Ensure the same `DATABASE_URL` and secrets are available to this one-off container (Docker Compose will inject them from the shared env file).

Once migrations have succeeded, you can start the full stack:

```bash
docker compose up -d
```

---

## 4. Sample production env (VM)

Below is a **single, consolidated sample** of what a production env file on the VM could look like. You can either:

- Use this as `/etc/opt/silmaril/prod.env` and reference it from your systemd units / Docker Compose, or
- Split it into per-service env files if you prefer.

Replace all `<PLACEHOLDER>` values with real secrets and IDs.

### 4.1 Backend + MLend + infrastructure

```env
########################################
# 1. Database (VM or Docker Postgres) #
########################################

# Database name and user
DB_NAME=nexis_db_prod
DB_USER=nexis_user

# Strong password for the DB user
DB_PASSWORD=<GENERATE_STRONG_PASSWORD>

# If using a Postgres container called `db` in Docker:
DATABASE_URL=postgresql://${DB_USER}:${DB_PASSWORD}@db:5432/${DB_NAME}

# If using a Postgres server on the host (outside Docker), you might use:
# DATABASE_URL=postgresql://${DB_USER}:${DB_PASSWORD}@host.docker.internal:5432/${DB_NAME}


########################################
# 2. Core app & internal security      #
########################################

NODE_ENV=production

# Run once locally:  openssl rand -base64 32
JWT_SECRET=<GENERATE_32_CHAR_SECRET>

# Run once locally:  openssl rand -base64 24
CRON_SHARED_KEY=<GENERATE_24_CHAR_SECRET>

# For backend ↔ MLend callbacks
ML_CALLBACK_SECRET=<GENERATE_24_CHAR_SECRET>

# Used once to bootstrap the first admin user in production
ADMIN_BOOTSTRAP_SECRET=<CHOOSE_STRONG_ADMIN_BOOTSTRAP_SECRET>


########################################
# 3. External APIs and OAuth           #
########################################

# From https://platform.openai.com/api-keys
OPENAI_API_KEY=<PASTE_OPENAI_KEY>

# From https://console.cloud.google.com/apis/credentials
GOOGLE_CLIENT_ID=<PASTE_GOOGLE_CLIENT_ID>
GOOGLE_CLIENT_SECRET=<PASTE_GOOGLE_CLIENT_SECRET>

# Service account used to access Drive/Sheets
GOOGLE_SA_CLIENT_EMAIL=<PASTE_SERVICE_ACCOUNT_EMAIL>


########################################
# 4. Google Drive & Sheets IDs         #
########################################

# Extract from Drive/Sheets URLs in your Google account
NEXIS_SHARED_DRIVE_ID=<PASTE_DRIVE_ID>
NEXIS_DROOMS_ROOT_FOLDER_ID=<PASTE_DROOMS_FOLDER_ID>
NEXIS_BACKUP_SHARED_DRIVE_ID=<PASTE_BACKUP_DRIVE_ID>
NEXIS_BACKUP_DROOMS_ROOT_FOLDER_ID=<PASTE_BACKUP_DROOMS_FOLDER_ID>

PROD_MAIN_GOOGLE_SHEET_ID=<PASTE_MAIN_SHEET_ID>
PROD_BACKUP_GOOGLE_SHEET_ID=<PASTE_BACKUP_SHEET_ID>


########################################
# 5. URLs and routing                  #
########################################

# Public URLs your users see (served via Nginx/Caddy on the VM)
FRONTEND_URL=https://silmaril.cc
API_PUBLIC_URL=https://silmaril.cc/api

# The backend talks to MLend via Docker network
ML_API_URL=http://mlend:5000

# MLend needs to know how to call back to the backend (internal URL)
BACKEND_URL=http://backend:8000


########################################
# 6. Storage (GCS bucket)              #
########################################

# On VM: leave BUCKET_NAME empty to use local file upload (no GCS credentials needed).
# If you set BUCKET_NAME, the backend will use GCS and you must provide
# GOOGLE_APPLICATION_CREDENTIALS (e.g. mount a service-account key in the container).
BUCKET_NAME=
FILE_STORAGE_PREFIX=pitch-decks

# If using GCS (e.g. later with a mounted key):
# BUCKET_NAME=silmaril-prod-uploads
# FILE_STORAGE_PREFIX=uploads
```

### 4.2 Frontend build-time env

The frontend is a static build, so it reads its env **at build time** (not at runtime). When building the frontend Docker image on the VM, pass the URL of the backend API and the Google Client ID:

```bash
docker build -t ${REGION}-docker.pkg.dev/${PROJECT_ID}/${REPO_NAME}/frontend:prod \
  --build-arg VITE_API_URL=https://silmaril.cc/api \
  --build-arg VITE_GOOGLE_CLIENT_ID=${GOOGLE_CLIENT_ID} \
  --build-arg VITE_ENV=production \
  frontend
```

This mirrors what the existing Cloud Build does, but now runs directly on the VM.

### 4.3 Changing secrets later (rotation)

You can start with the same keys as your current (e.g. Cloud Run) setup and rotate them later:

1. **Edit env on the VM**  
   Update `prod.env` (and `.env` if you use it for `DB_PASSWORD` / `GOOGLE_CLIENT_ID`):
   ```bash
   nano /opt/silmaril/prod.env
   nano /opt/silmaril/.env   # if you use it
   ```
   Change only the values you want to rotate (e.g. `JWT_SECRET`, `DB_PASSWORD`, `OPENAI_API_KEY`, Google credentials).

2. **Restart services** so they pick up the new values:
   ```bash
   cd /opt/silmaril
   docker compose down
   docker compose up -d
   ```

3. **If you change `DB_PASSWORD`**  
   You must set the new password inside Postgres and in `DATABASE_URL` / `POSTGRES_PASSWORD`:
   - Connect to the running Postgres container (or host) and run `ALTER USER nexis_user WITH PASSWORD 'new_password';`
   - Update `prod.env` and `.env` with the new password, then restart the stack.

4. **If you change `GOOGLE_CLIENT_ID`**  
   Rebuild the frontend so the new client ID is baked in:
   ```bash
   docker compose build frontend --no-cache
   docker compose up -d frontend
   ```

5. **If you change `JWT_SECRET`**  
   Existing user sessions (tokens) will become invalid; users will need to log in again. No DB or frontend rebuild needed—just restart backend/mlend.

### 4.4 Pulling code updates and redeploying on the VM

After you push changes to the repo, on the VM run:

```bash
cd /opt/silmaril
git fetch origin
git pull origin <BRANCH_NAME>   # e.g. main or investor_flow
```

Then rebuild and restart so the new code is used:

```bash
sudo docker compose build --no-cache backend mlend frontend
sudo docker compose up -d
```

To update only one service (e.g. backend): `sudo docker compose build --no-cache backend && sudo docker compose up -d backend`.

**One-liner (current branch):**

```bash
cd /opt/silmaril && git pull origin $(git branch --show-current) && sudo docker compose build --no-cache && sudo docker compose up -d
```

---

## 5. Summary: same images, different orchestration

- You keep using the same Dockerfiles and application code:
  - NestJS backend in [backend](../backend).
  - FastAPI ML engine in [mlend](../mlend).
  - Vite/React frontend in [frontend](../frontend).
- Instead of Cloud Run managing services and env vars, a **single VM** runs:
  - Docker (and optionally Docker Compose) to orchestrate containers.
  - A production env file containing all configuration and secrets.
  - A reverse proxy (Nginx/Caddy) to expose a clean HTTPS URL to users.
- The **database connection**, **secret injection**, and **migration strategy** are the main things that change; the rest of the codebase should behave the same once the environment is wired up as shown above.

