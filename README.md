# Nexis – AI

Nexis is a modular AI platform composed of three main components:

1. **Backend** – A NestJS-based API server handling authentication, data persistence, and integrations.
2. **Frontend** – A React + TypeScript web interface for user interaction and visualization.
3. **ML Engine (mlend)** – A Python FastAPI service for machine learning inference, data processing, and LLM-based analysis.

---

## Architecture Overview

The system is designed for modular, event-driven interaction between components:

- **Backend (NestJS)** – Handles user management, roles, and API endpoints. Connects to Postgres and MLend.
- **Frontend (React)** – Provides the UI for users, investors, or admins, consuming the backend APIs.
- **MLend (FastAPI)** – Hosts model inference logic (e.g., GPT, OCR, embeddings, etc.) and handles structured extraction and analysis.

All components can run independently or together in a local or cloud environment.

---

## ⚙️ Setup Instructions

### Node.js (required for Backend and Frontend)

The backend requires **Node.js 20+** (NestJS 11). If you don’t have it or don’t use nvm:

**Option A – NodeSource (Ubuntu/Debian, no nvm):**
```bash
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt-get install -y nodejs
node -v   # should show v20.x.x
```

**Option B – Install nvm, then Node 20:**
```bash
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.1/install.sh | bash
# Restart terminal or: source ~/.bashrc  (or ~/.zshrc)
nvm install 20
nvm use 20
```

---

### 1. Backend

**Database (PostgreSQL)**  
The backend uses `DATABASE_URL` from the root `.env` (see Environment configuration below) (e.g. `postgresql://nexis_user:nexis_password@localhost:5432/nexis_db_dev`). If you see *password authentication failed for user "nexis_user"*, create the user and database (as a superuser, e.g. `postgres`):

```bash
sudo -u postgres psql -c "CREATE USER nexis_user WITH PASSWORD 'nexis_password';"
sudo -u postgres psql -c "CREATE DATABASE nexis_db_dev OWNER nexis_user;"
sudo -u postgres psql -c "GRANT ALL PRIVILEGES ON DATABASE nexis_db_dev TO nexis_user;"
sudo -u postgres psql -d nexis_db_dev -c "GRANT ALL ON SCHEMA public TO nexis_user;"
```

Alternatively, set `DATABASE_URL` to an existing Postgres user/database (e.g. `postgresql://postgres:postgres@localhost:5432/nexis_db_dev`).

1. Ensure Node.js 20+ is active (e.g. `nvm use 20` or use the system Node if installed via NodeSource).

2. From `backend/`, install and start:
   ```bash
   cd backend && npm install && npm run start:dev
   ```

The backend runs on **port 8000**.  
Environment variables come from the single `.env` at the repo root (see `.env.example`).

---

### 2. Frontend

1. Install dependencies  
   `npm install`

2. Run the local development server  
   `npm run dev`

The frontend runs on **port 8080** and connects to the backend and MLend services through the `VITE_`-prefixed variables in the root `.env`.

**Accessing from another device on the same network (same Wi‑Fi/LAN):** If you open the app at `http://<server-ip>:8080`, the frontend must call the API at that same server IP, not `localhost`, or you'll get `net::ERR_CONNECTION_REFUSED`. In the root `.env` set (replace `<server-ip>` with your machine's LAN IP, e.g. `192.168.1.241`):

- `VITE_API_URL=http://<server-ip>:8000`
- `VITE_API_BASE_URL=http://<server-ip>:8000/api`
- `VITE_BACKEND_URL=http://<server-ip>:8000`
- `VITE_MLEND_URL=http://<server-ip>:5000`

Then restart the frontend dev server so the new env is picked up.

**Accessing from a different network (e.g. phone on cellular, or another Wi‑Fi):** Private IPs like `192.168.x.x` are not reachable from another network. You need the backend (and MLend, if used) to be reachable at a URL the browser can access:

- **Tunnel (e.g. ngrok, Cloudflare Tunnel):** Expose the backend (and optionally frontend) with a public URL, then set `VITE_API_URL` / `VITE_BACKEND_URL` to that URL (e.g. `https://your-backend.ngrok.io`). Run the tunnel on the machine that runs the backend.
- **Port forwarding:** Forward your router’s public IP ports 8000/5000/8080 to the dev machine; use that public IP in the root `.env`. Consider firewall and CORS.
- **VPN:** Put the client on the same logical network as the server (e.g. Tailscale, WireGuard), then use the server’s VPN IP in the root `.env`.

---

### 3. ML Engine (mlend)

1. Use the project venv and install dependencies (if not already done):
   ```bash
   cd mlend
   python3 -m venv .venv   # only if .venv doesn't exist
   .venv/bin/pip install -r requirements.txt
   ```

2. Start the FastAPI server:
   ```bash
   ./.venv/bin/python3 -m uvicorn api:app --reload --port 5000
   ```
   Or from repo root: `./start.sh` (starts backend, mlend, frontend and logs to `mlend/mlend.log`).

The MLend service runs on **port 5000** and powers all AI-related features in Nexis, including:

1. **Deal Parsing** – Extracting structured information from pitch decks and uploaded documents.  
2. **Deal Scoring** – Evaluating startups based on thesis fit (sector, stage, region, etc.) using prompt-based AI models.  
3. **Startup Summary Generation** – Creating concise, human-readable overviews of extracted startup data.  
4. **Sector Classification** – Identifying and validating startup sectors based on extracted context and metadata.

---

## Typical Development Workflow

1. Run MLend on **port 5000** (FastAPI service)  
2. Start Backend on **port 8000** (NestJS)  
3. Launch Frontend on **port 8080** (React + Vite)

After a successful login, users are redirected to the **Deals** page (`/deals`) by default. You can still access other areas such as unverified decks from the sidebar navigation.

Ensure the API URLs in the root `.env` are reachable from wherever the browser runs.

---

## Environment configuration

All three services read **one `.env` file at the repo root**. There are no
per-service env files.

```bash
cp .env.example .env
# then fill in JWT_SECRET, EMAIL_TOKEN_SECRET (openssl rand -hex 32),
# DB_PASSWORD, and OPENAI_API_KEY
```

How each service finds it:

| Service | Mechanism |
|---|---|
| `backend/` | `ConfigModule.forRoot({ envFilePath: ['../.env', '.env'] })` in `app.module.ts`, and the same pair in `data-source.ts` |
| `frontend/` | `envDir` in `vite.config.ts` points at the repo root |
| `mlend/` | `mlend/env.py` pins the path and is imported by `constants.py`, `logger.py`, `ml_service.py` |
| `docker compose` | reads the root `.env` for `${VAR}` interpolation, and `env_file: - .env` passes the set into the backend and mlend containers |

**Only `VITE_`-prefixed variables reach browser code.** Vite filters by that
prefix, which is why backend secrets can safely share the file — verified: the
browser's `import.meta.env` contains the four `VITE_*` values and none of
`JWT_SECRET`, `DATABASE_URL`, `DB_PASSWORD` or `OPENAI_API_KEY`. Never put a
secret behind a `VITE_` prefix; anything named `VITE_*` is public once built.

Precedence is real environment variables first, then the root `.env`, then a
service-local `.env` if you add one. Nothing overwrites an already-set
variable, so Docker's injected values always win over file contents. In
compose, the `environment:` blocks override `env_file` — that is where
container hostnames like `db` and `mlend` are set.

Frontend values must be **build args** in Docker, not runtime env: Vite inlines
them at build time, so a runtime variable would never reach the bundle.

---

## Branding configuration

Product branding lives in two modules:

- `frontend/src/config/brand.ts`
- `backend/src/common/brand.ts`

Change the product name in those two files and nowhere else. Nothing in the
UI, the transactional emails, or the API docs hardcodes it.

Support address and website URL are read from the environment and fall back to
the current values, because no Nexis domain is owned yet:

| Variable | Side | Falls back to |
|---|---|---|
| `VITE_SUPPORT_EMAIL` | frontend | `info@nexis.example.com` |
| `VITE_WEBSITE_URL` | frontend | `https://nexis.example.com` |
| `SUPPORT_EMAIL` | backend | `info@nexis.example.com` |
| `FRONTEND_URL` | backend | `https://nexis.example.com` |
| `APP_LOGO_URL` | backend | `''` (logo in transactional emails) |

Both modules resolve their environment values once, at load. That is correct
for the running app, whose environment is set before boot, but it means tests
must set the environment before requiring the module.

Infrastructure identifiers — the GCP project, Cloud Run service names, the
database name, and the `NEXIS_*` environment variables — still carry the old
names. Renaming those is a separate, later phase.

---

## Useful Commands Summary

- Backend → `npm run start:dev`
- Frontend → `npm run dev`
- MLend → `uvicorn api:app --reload --port 5000`

---

## Directory Structure (Simplified)

nexis/
│
├── backend/          # NestJS API  
├── frontend/         # React + TypeScript UI  
├── mlend/            # FastAPI ML engine  
├── scripts/          # Deployment or utility scripts  
└── README.md         # This file  

---
