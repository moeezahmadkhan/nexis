# Prerequisites for Silmaril VM migration (GCP + Docker)

Complete these **before** following [GCP-VM-SETUP-FOR-SILMARIL.md](GCP-VM-SETUP-FOR-SILMARIL.md) and [MIGRATION-SERVERLESS-TO-VM-DOCKER.md](MIGRATION-SERVERLESS-TO-VM-DOCKER.md).

---

## 1. Google Cloud (GCP)

### 1.1 Account and project

- [ ] You have a **Google account** and can sign in at [console.cloud.google.com](https://console.cloud.google.com).
- [ ] **Create or choose a GCP project** for Silmaril:
  - Console: **Select a project**![1772793537059]→ **New Project** (e.g. name: `silmaril-prod`, ID: `silmaril-prod-xxxx`).
  - Or use an existing project; note the **Project ID**.
- [ ] **Billing** is enabled for that project (required for Compute Engine):
  - **Billing** → **Link a billing account** to the project.

### 1.2 Enable required APIs

Enable these APIs for the project (Console or gcloud):

| API | Purpose |
|-----|--------|
| Compute Engine API | Create and manage the VM |
| (Optional) Artifact Registry API | Pull Docker images from GCP if you build in Cloud Build |

**Console:** [APIs & Services → Library](https://console.cloud.google.com/apis/library) → search for “Compute Engine API” → **Enable**. Repeat for “Artifact Registry” if needed.
![1772793769869]![1772794139903]
**gcloud:**

```bash
export PROJECT_ID=your-project-id
gcloud config set project $PROJECT_ID

gcloud services enable compute.googleapis.com
# Optional, if pulling images from Artifact Registry:
# gcloud services enable artifactregistry.googleapis.com
```

### 1.3 gcloud CLI (optional but recommended)

- [ ] Install the [Google Cloud CLI](https://cloud.google.com/sdk/docs/install) on your laptop or CI machine.
- [ ] Log in and set the project:

```bash
gcloud auth login
gcloud config set project YOUR_PROJECT_ID
```

- [ ] Confirm: `gcloud config get-value project`

---

## 2. Domain and DNS

- [ ] The domain **silmaril.cc** is owned and managed (e.g. on GoDaddy). You do not need to change DNS yet.
- [ ] The **client** will update DNS (A record) to point silmaril.cc to your VM’s **static IP** after you create the VM. Use [GODADDY-DNS-SETUP-FOR-CLIENT.txt](GODADDY-DNS-SETUP-FOR-CLIENT.txt) and send them the VM IP when ready.

---

## 3. Credentials and secrets to have ready

You will put these into a **production env file** on the VM (see migration doc sample). Gather them before or while you deploy.

### 3.1 Database (if using Postgres in Docker on the VM)

- [ ] Decide: **Postgres in Docker** on the VM (simplest) or **existing Cloud SQL** (use Cloud SQL Proxy container).
- [ ] If Docker Postgres: choose a strong **DB password** for `nexis_user` (e.g. `openssl rand -base64 24`).

### 3.2 Application secrets

Have these values available (from current Silmaril setup or create new):

| Variable | Where to get / how to generate |
|----------|---------------------------------|
| `JWT_SECRET` | Generate: `openssl rand -base64 32` |
| `CRON_SHARED_KEY` | Generate: `openssl rand -base64 24` |
| `ML_CALLBACK_SECRET` | Generate: `openssl rand -base64 24` |
| `ADMIN_BOOTSTRAP_SECRET` | Choose a strong password (used once to create first admin) |
| `OPENAI_API_KEY` | [OpenAI API keys](https://platform.openai.com/api-keys) |
| `GOOGLE_CLIENT_ID` | [Google Cloud Console → APIs & Credentials](https://console.cloud.google.com/apis/credentials) (OAuth 2.0 Client ID) |
| `GOOGLE_CLIENT_SECRET` | Same OAuth client |
| `GOOGLE_SA_CLIENT_EMAIL` | Service account email (Drive/Sheets access) |
| `NEXIS_SHARED_DRIVE_ID`, `NEXIS_DROOMS_ROOT_FOLDER_ID` | From Google Drive folder URLs |
| `NEXIS_BACKUP_*`, `PROD_MAIN_GOOGLE_SHEET_ID`, `PROD_BACKUP_GOOGLE_SHEET_ID` | From your existing config / Drive and Sheets URLs |

### 3.3 GCS bucket (optional)

If you keep using the same uploads bucket as today:

- [ ] Note **BUCKET_NAME** and **FILE_STORAGE_PREFIX**.
- [ ] Plan how the VM (or backend container) will authenticate: **service account key** (JSON) on the VM, or **Workload Identity** if you adopt it later.

---

## 4. Local / build machine (for building images or running gcloud)

If you build Docker images on your machine and push to the VM (or to Artifact Registry):

- [ ] **Docker** installed locally: [docker.com](https://www.docker.com/products/docker-desktop/) or `apt install docker.io docker-compose-plugin` (Linux).
- [ ] **Node.js 20+** and **npm** (for any local scripts or building frontend with build-args).
- [ ] **Git** (to clone the repo onto the VM or to build from a branch).

If you only use **gcloud** to create the VM and then **SSH** in to build and run everything on the VM, you only need **gcloud** and **SSH**; Docker can be installed only on the VM.

---

## 5. Checklist summary

Before starting [GCP-VM-SETUP-FOR-SILMARIL.md](GCP-VM-SETUP-FOR-SILMARIL.md):

| # | Item |
|---|------|
| 1 | GCP project created/selected, billing enabled |
| 2 | Compute Engine API enabled (and Artifact Registry if pulling images from GCP) |
| 3 | gcloud CLI installed and logged in, project set (optional) |
| 4 | Domain silmaril.cc confirmed; client will do DNS using your VM IP later |
| 5 | Decision made: Postgres in Docker on VM vs Cloud SQL + Proxy |
| 6 | All app secrets and keys listed above gathered or generated |
| 7 | (Optional) Docker and Node 20+ on your machine if building images locally |

When all are done, proceed to **Create the VM** in [GCP-VM-SETUP-FOR-SILMARIL.md](GCP-VM-SETUP-FOR-SILMARIL.md).
