# Nexis VM migration: step-by-step guide with explanations

This document walks you through **every step**, explains **why** we do it, and lists **common first-time errors** so you know what can go wrong and how to fix it. Use it together with [VM-MIGRATION-STEP-BY-STEP.md](VM-MIGRATION-STEP-BY-STEP.md) for the exact commands.

---

## Overview: what we’re doing

We are moving Nexis from **serverless (Cloud Run)** to a **single GCP VM** that runs everything in **Docker**. The VM will serve the app at **https://nexis.example.com**. Each step builds on the previous one.

---

## Steps 1–5: Cloud and VM foundation

### Step 1: Confirm project and billing

**What we do:** In GCP Console, select project **Nexis Prod** and confirm a billing account is linked.

**Why:** Compute Engine (VMs) only runs in projects that have billing enabled. Without it, you cannot create or use the VM.

**First-time / common errors:**
- **“Billing not enabled”** → Link a billing account to the project (Billing → Link account).
- **Wrong project selected** → All resources (VM, IP) will be in the selected project; double-check the project dropdown.

---

### Step 2: Create the VM

**What we do:** Create a VM named `nexis-vm` (e.g. e2-medium, Ubuntu 22.04, 20–30 GB disk). We check **Allow HTTP** and **Allow HTTPS** so the firewall lets traffic on ports 80 and 443.

**Why:** The VM is the server that will run Docker and your app. HTTP/HTTPS checkboxes create firewall rules so users can reach the site later.

**First-time / common errors:**
- **“Quota exceeded”** → You may need to request a higher quota for VMs in that region, or pick another region/zone.
- **Forgot HTTP/HTTPS** → Step 4 adds firewall rules manually if you skipped the checkboxes.
- **Disk too small** → 20–30 GB is a minimum; use more if you expect a lot of uploads or logs.

---

### Step 3: Reserve a static external IP

**What we do:** Change the VM’s external IP from **Ephemeral** to **Static** and give it a name (e.g. `nexis-ip`). We copy this IP.

**Why:** Ephemeral IPs change when the VM is stopped/started. A **static** IP stays the same so DNS (nexis.example.com) can always point to this server. The client will put this IP in GoDaddy.

**First-time / common errors:**
- **IP not reserved** → Without reserving, the IP can change; then nexis.example.com would point to the wrong place after a restart.
- **Wrong IP sent to client** → Double-check the IP in the VM details before sending the DNS instructions.

---

### Step 4: (If needed) Firewall for 80 and 443

**What we do:** If we didn’t check HTTP/HTTPS in Step 2, we create firewall rules: allow TCP 80 and TCP 443 from `0.0.0.0/0` to the VM.

**Why:** By default, GCP blocks incoming traffic. Without rules for 80 and 443, users cannot reach the website or API.

**First-time / common errors:**
- **Still can’t connect after rules** → Ensure the rule targets your VM (e.g. “All instances” or the right network tag).
- **Only 80 or only 443** → You need both for HTTP and HTTPS.

---

### Step 5: SSH into the VM

**What we do:** Open a shell on the VM via the **SSH** button in the console or `gcloud compute ssh nexis-vm --zone=... --project=YOUR_PROJECT_ID`.

**Why:** All setup (Docker, code, env, Nginx) is done **on the VM**. SSH is how we run those commands.

**First-time / common errors:**
- **“Permission denied” or “dubious ownership”** → Run `git config --global --add safe.directory /opt/nexis` if you use git in a directory owned by another user.
- **“Connection refused”** → VM might be stopped or the firewall might block SSH (port 22). Check VM status and firewall.
- **Wrong zone/project** → Use the same zone and project where you created the VM.

---

## Steps 6–7: Docker and code on the VM

### Step 6: Install Docker (and Docker Compose) on the VM

**What we do:** Add Docker’s apt repository, install `docker-ce` and `docker-compose-plugin`, and add our user to the `docker` group. We log out and back in, then run `docker --version` and `docker compose version`.

**Why:** The app runs **inside containers**. Docker runs those containers; Docker Compose starts and links them (db, backend, mlend, frontend) from one file.

**First-time / common errors:**
- **“Permission denied” when running `docker`** → User not in `docker` group. Run `sudo usermod -aG docker $USER` and **log out and back in** (or new session). Or use `sudo docker` until then.
- **`docker compose` not found** → Install the **plugin**: `docker-compose-plugin`, not the old standalone `docker-compose`.
- **Warnings about “DB_PASSWORD” / “GOOGLE_CLIENT_ID” not set** → We fix this in Step 9 by creating a `.env` file (see below).

---

### Step 7: Get the app code on the VM

**What we do:** Create `/opt/nexis`, clone the repo there (`git clone ...`), and fix ownership so our user can read/write (`sudo chown $USER:$USER /opt/nexis`).

**Why:** The VM needs the source code (backend, frontend, mlend, Dockerfiles, docker-compose.yml) to build and run the app. Git is the standard way to get it.

**First-time / common errors:**
- **“Permission denied” in /opt/nexis** → Run `sudo chown -R $USER:$USER /opt/nexis` so your user owns the directory and `.git`.
- **“dubious ownership”** → Run `git config --global --add safe.directory /opt/nexis`.
- **Clone failed (private repo)** → Use a personal access token in the URL or set up SSH keys / deploy key.
- **Wrong branch** → After clone, run `git checkout investor_flow` (or your default branch) and `git pull`.

---

## Steps 8–9: Configuration and database

### Step 8: Create prod.env (and .env) on the VM

**What we do:** On the VM we create two files in `/opt/nexis`:

1. **prod.env** – All app configuration: database URL, JWT secret, Google keys, Drive/Sheets IDs, mail, and **URLs**.  
   Important: `DATABASE_URL` must use host **`db`** (the Docker service name), not `localhost`.  
   Use **`https://nexis.example.com`** and **`https://nexis.example.com/api`** for public URLs; use **`http://mlend:5000`** and **`http://backend:8000`** for internal service-to-service URLs.

2. **.env** – Only a few variables for **Docker Compose itself**: `DB_PASSWORD` and `GOOGLE_CLIENT_ID`. Compose substitutes these into `docker-compose.yml` (e.g. for the Postgres password and frontend build).

**Why:**  
- **prod.env** is loaded **into the containers** (backend, mlend) so the app has DB, API keys, and URLs.  
- **.env** is used **on the host** when Compose reads the YAML (e.g. `POSTGRES_PASSWORD: ${DB_PASSWORD}`).  
We use `localhost` in serverless/local dev; on the VM, the backend runs in a container and must talk to Postgres in another container, so the host is **`db`**.

**First-time / common errors:**
- **“.env not found” / “DB_PASSWORD not set”** → Create `.env` **on the VM** in `/opt/nexis` (not only on your laptop). Put only `DB_PASSWORD=...` and `GOOGLE_CLIENT_ID=...` in it. Save in nano with Ctrl+O, Enter, Ctrl+X.
- **Migration fails with “ECONNREFUSED 127.0.0.1:5432”** → Backend is still using `localhost` for the DB. Fix: (1) In **prod.env** set `DATABASE_URL=postgresql://nexis_user:PASSWORD@db:5432/nexis_db_dev`. (2) In **docker-compose.yml** the backend service has an override: `DATABASE_URL: postgresql://nexis_user:${DB_PASSWORD}@db:5432/nexis_db_dev` so the container always uses `db` as host.
- **ML_API_URL or API_PUBLIC_URL wrong** → `ML_API_URL` is for **backend → mlend** (use `http://mlend:5000`). `API_PUBLIC_URL` is the **public** API URL (use `https://nexis.example.com/api`). Don’t mix them up.
- **Editing on laptop/Cloud Shell only** → Files must exist **on the VM** in `/opt/nexis`. Create or edit them via SSH (e.g. `nano prod.env`, `nano .env`).

---

### Step 9: Docker Compose and start Postgres

**What we do:** Ensure `docker-compose.yml` is in `/opt/nexis` (from repo or copy from `docs/docker-compose.vm.example.yml`). Ensure **.env** exists with `DB_PASSWORD` and `GOOGLE_CLIENT_ID`. Then run `docker compose up -d db` and `docker compose ps` so only the database container is running.

**Why:** We start the DB first so it’s ready and healthy before we run migrations (Step 10). The compose file defines the `db` service (Postgres 14) and uses `${DB_PASSWORD}` from `.env` so we don’t put the password in the YAML.

**First-time / common errors:**
- **“DB_PASSWORD variable is not set”** → Create **.env** in `/opt/nexis` on the VM with `DB_PASSWORD=your_password` and `GOOGLE_CLIENT_ID=...`. No extra lines (no shell commands) in `.env`.
- **“Permission denied” docker.sock** → Run `sudo usermod -aG docker $USER`, then log out and back in; or use `sudo docker compose ...`.
- **“cannot stat 'docs/docker-compose.vm.example.yml'”** → Repo might not have that file yet. Use the root `docker-compose.yml` from the repo (`git pull`) or create `docker-compose.yml` on the VM and paste the content from the guide.
- **DB starts with blank password** → If you had no `.env` the first time, Postgres may have started with an empty password. Create `.env`, then run `docker compose down` and `docker compose up -d db` so the DB starts again with the correct password.

---

## Steps 10–11: Migrations and full stack

### Step 10: Build backend and run migrations

**What we do:** Run `docker compose build backend`, then `docker compose run --rm -e PORT=8000 backend npm run migrate-and-seed:prod`. The one-off backend container uses `prod.env` and the `DATABASE_URL` override so it connects to the `db` container and runs migrations and seeds.

**Why:** The database must have the right tables and optional seed data before the app can work. Migrations run inside the backend container so they use the same DB URL as the running app (host `db`).

**First-time / common errors:**
- **“ECONNREFUSED 127.0.0.1:5432”** → Backend is still using localhost. Fix: set `DATABASE_URL` in **prod.env** to use host **`db`**, and/or use the **docker-compose** override `DATABASE_URL: postgresql://nexis_user:${DB_PASSWORD}@db:5432/nexis_db_dev` for the backend service, then re-run the migration.
- **“relation already exists” or migration errors** → DB might have been partially migrated. You may need to fix the DB or run a specific migration; check backend migration scripts and logs.
- **Backend/.env in image** → Backend’s `.dockerignore` should include `.env` so the image doesn’t bundle a local `.env` that overrides `prod.env`.

---

### Step 11: Start the full stack

**What we do:** Run `docker compose up -d`. Then `docker compose ps` to confirm db, backend, mlend, and frontend are Up.

**Why:** With the DB migrated, we start all services. They talk over the Docker network by service name (`db`, `backend`, `mlend`). Frontend is built with the public API URL (e.g. `https://nexis.example.com/api`) so the browser hits the right place.

**First-time / common errors:**
- **Backend or mlend exits** → Check logs: `docker compose logs backend`, `docker compose logs mlend`. Often it’s still a wrong env (e.g. DATABASE_URL, ML_API_URL).
- **Frontend build fails** → Ensure `.env` has `GOOGLE_CLIENT_ID` so the frontend build gets the correct value.
- **Port already in use** → Another process is using 8000/5000/4173. Stop it or change the port mapping in `docker-compose.yml`.

---

## Steps 12–14: Nginx, SSL, and verification

### Step 12: Install Nginx and configure reverse proxy

**What we do:** Install Nginx on the VM and add a server block for `nexis.example.com` and `www.nexis.example.com`: proxy `/` to the frontend container (e.g. port 4173) and `/api` to the backend (port 8000). We enable the site and reload Nginx.

**Why:** Users connect to the VM on ports 80/443. Nginx listens there and forwards requests to the right container so one domain serves both the React app and the API.

**First-time / common errors:**
- **502 Bad Gateway** → Backend or frontend container not running or not on the port Nginx uses. Run `docker compose ps` and fix `proxy_pass` to match (e.g. `http://127.0.0.1:4173` and `http://127.0.0.1:8000`).
- **Nginx won’t reload** → Run `sudo nginx -t` to see config errors; fix the server block and try again.

---

### Step 13: Point DNS and get SSL

**What we do:** Send the VM’s **static IP** (Step 3) to the client with [GODADDY-DNS-SETUP-FOR-CLIENT.txt](GODADDY-DNS-SETUP-FOR-CLIENT.txt). After the client adds the A record and DNS propagates, on the VM we run `certbot --nginx -d nexis.example.com -d www.nexis.example.com` to get HTTPS.

**Why:** DNS makes nexis.example.com point to our VM. Certbot gets a certificate from Let’s Encrypt and configures Nginx for HTTPS so the site is served over https://nexis.example.com.

**If the client has not configured GoDaddy yet:** You can still test the stack. Open **http://YOUR_VM_STATIC_IP** in a browser (e.g. `http://34.69.63.224`). Nginx will serve the site; the frontend may show the wrong API URL if it was built with `https://nexis.example.com/api`, but the backend at `http://YOUR_VM_IP/api` will work. Once the client adds the A record and DNS propagates, run Certbot for HTTPS and then use **https://nexis.example.com**.

**First-time / common errors:**
- **Certbot fails “could not resolve”** → DNS not yet pointing to this VM. Run `dig nexis.example.com +short`; it must return your VM’s static IP. Wait for propagation (up to 24–48 hours) or fix the A record at the registrar.
- **Rate limit from Let’s Encrypt** → Don’t run certbot too many times; wait or use a staging certificate for testing.

---

### Step 14: Verify

**What we do:** Open **https://nexis.example.com** in a browser, log in, and test the API and ML features.

**Why:** Confirms the full path: DNS → VM → Nginx → containers → DB and external services.

**First-time / common errors:**
- **Login or API fails** → Check backend logs and that `FRONTEND_URL` / `API_PUBLIC_URL` in prod.env are `https://nexis.example.com` and `https://nexis.example.com/api`.
- **CORS or redirect issues** → Ensure production URLs in prod.env use `https://` and match the domain users see.

---

## Quick reference: two env files on the VM

| File      | Where it’s used              | Purpose |
|----------|------------------------------|--------|
| **prod.env** | Loaded **into** backend/mlend containers | Full app config: DB, secrets, APIs, URLs. Use host **`db`** for DATABASE_URL and **https://nexis.example.com** for public URLs. |
| **.env**     | Read by **Docker Compose** on the host  | Only `DB_PASSWORD` and `GOOGLE_CLIENT_ID` so Compose can substitute them in the YAML. Must exist in `/opt/nexis` on the VM. |

---

## Related docs

- [VM-MIGRATION-STEP-BY-STEP.md](VM-MIGRATION-STEP-BY-STEP.md) – Exact commands for each step.
- [PREREQUISITES-VM-MIGRATION.md](PREREQUISITES-VM-MIGRATION.md) – What to prepare before starting.
- [MIGRATION-SERVERLESS-TO-VM-DOCKER.md](MIGRATION-SERVERLESS-TO-VM-DOCKER.md) – How deployment changes; sample prod env; rotating secrets (section 4.3).
- [GODADDY-DNS-SETUP-FOR-CLIENT.txt](GODADDY-DNS-SETUP-FOR-CLIENT.txt) – Instructions for the client to point nexis.example.com to your VM IP.
