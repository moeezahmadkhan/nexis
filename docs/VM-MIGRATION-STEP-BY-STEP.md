# Nexis VM migration: complete step-by-step guide

Follow these steps **in order** to run Nexis on a GCP VM and serve it at **https://nexis.example.com**. No branching—do Step 1, then Step 2, and so on.

**Assumptions**

- GCP project **Nexis Prod** (ID: `YOUR_PROJECT_ID`) is selected in the console.
- **Compute Engine API** is enabled for that project.
- Domain **nexis.example.com** is owned (e.g. on GoDaddy). The client will add the A record once you send the VM’s static IP.
- You have gathered credentials (see [PREREQUISITES-VM-MIGRATION.md](PREREQUISITES-VM-MIGRATION.md)).

---

## Step 1: Confirm project and billing

1. In [Google Cloud Console](https://console.cloud.google.com), ensure the project dropdown shows **Nexis Prod**.
2. Go to **Billing** (search “Billing” in the top bar or use the menu).
3. Confirm a billing account is **linked** to **Nexis Prod**. If not, link one (required for Compute Engine).

---

## Step 2: Create the VM

1. Go to **Compute Engine** → **VM instances**.
2. Click **Create Instance**.
3. Set:
   - **Name:** `nexis-vm`
   - **Region:** e.g. `us-central1` (choose a zone, e.g. `us-central1-a`)
   - **Machine type:** `e2-medium` (2 vCPU, 4 GB memory) or larger if you need more for MLend
   - **Boot disk:** Click **Change** → choose **Ubuntu 22.04 LTS**, size **20**–**30 GB**
   - Under **Firewall:** check **Allow HTTP traffic** and **Allow HTTPS traffic**
4. Click **Create**. Wait until the VM has a green status and an external IP.

---

## Step 3: Reserve a static external IP

1. On **Compute Engine** → **VM instances**, click the VM name **nexis-vm**.
2. Under **Networking**, find **External IP** and click the pencil (edit) icon or the IP.
3. Change **Type** from **Ephemeral** to **Static**.
4. Name it e.g. `nexis-ip` and click **Reserve**.
5. **Copy the External IP** (e.g. `34.123.45.67`). This is the IP the client will put in GoDaddy for nexis.example.com.

---

## Step 4: (If needed) Firewall for ports 80 and 443

If you **did not** check “Allow HTTP traffic” and “Allow HTTPS traffic” in Step 2, add firewall rules:

1. Go to **VPC network** → **Firewall** → **Create firewall rule**.
2. **Rule 1:** Name `allow-http-80`, Targets “All instances” or tag `http-server`, Source `0.0.0.0/0`, Protocol **TCP**, Port **80**. Save.
3. **Rule 2:** Name `allow-https-443`, same targets/source, Protocol **TCP**, Port **443**. Save.

If you did check HTTP/HTTPS in Step 2, skip this step.

---

## Step 5: SSH into the VM

1. On **Compute Engine** → **VM instances**, click **SSH** next to **nexis-vm** (opens a browser SSH window).
2. Or from your laptop (with [gcloud CLI](https://cloud.google.com/sdk/docs/install) installed):

   ```bash
   gcloud compute ssh nexis-vm --zone=us-central1-a --project=YOUR_PROJECT_ID
   ```

You should see a shell prompt on the VM (e.g. `username@nexis-vm:~$`).

---

## Step 6: Install Docker on the VM

Run these commands **on the VM** (one block at a time):

```bash
sudo apt-get update
sudo apt-get install -y ca-certificates curl gnupg
sudo install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg | sudo gpg --dearmor -o /etc/apt/keyrings/docker.gpg
sudo chmod a+r /etc/apt/keyrings/docker.gpg
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "$VERSION_CODENAME") stable" | sudo tee /etc/apt/sources.list.d/docker.list > /dev/null
sudo apt-get update
sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
sudo usermod -aG docker $USER
```

Then log out and log back in (or run `newgrp docker`), and verify:

```bash
docker --version
docker compose version
```

---

## Step 7: Get the app code on the VM

On the VM:

```bash
sudo mkdir -p /opt/nexis
sudo chown $USER:$USER /opt/nexis
cd /opt/nexis
git clone https://github.com/moeezahmadkhan/nexis-private.git .
```

If the repo is private, use a personal access token: `https://<YOUR_TOKEN>@github.com/moeezahmadkhan/nexis-private.git`, or set up a deploy key and clone via SSH. Ensure the clone contains the `backend`, `frontend`, and `mlend` directories and their Dockerfiles.

---

## Step 8: Create the production env file

1. On the VM, create the env file (e.g. `/opt/nexis/prod.env` or `/etc/opt/nexis/prod.env`). If using `/etc/opt/nexis/`:

   ```bash
   sudo mkdir -p /etc/opt/nexis
   sudo chown $USER:$USER /etc/opt/nexis
   nano /etc/opt/nexis/prod.env
   ```

2. Paste the variables from the **Sample production env** in [MIGRATION-SERVERLESS-TO-VM-DOCKER.md](MIGRATION-SERVERLESS-TO-VM-DOCKER.md) (section 4). Replace every placeholder:

   - `DB_PASSWORD`: strong password for Postgres
   - `JWT_SECRET`, `CRON_SHARED_KEY`, `ML_CALLBACK_SECRET`, `ADMIN_BOOTSTRAP_SECRET`: generate with `openssl rand -base64 24` or `32`
   - `OPENAI_API_KEY`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_SA_CLIENT_EMAIL`
   - Drive/Sheets IDs
   - `FRONTEND_URL=https://nexis.example.com`, `API_PUBLIC_URL=https://nexis.example.com/api`, `ML_API_URL=http://mlend:5000`, `BACKEND_URL=http://backend:8000`

3. Save and exit. Do **not** commit this file to git.

---

## Step 9: Add Docker Compose and start Postgres

1. Copy the example Compose file into the app directory:

   ```bash
   cp /opt/nexis/docs/docker-compose.vm.example.yml /opt/nexis/docker-compose.yml
   ```

2. In the app directory, create a `.env` file with `DB_PASSWORD=your_db_password` and `GOOGLE_CLIENT_ID=...` (same as in prod.env) so Docker Compose can substitute them for the `db` and frontend build. Edit `docker-compose.yml` if needed: set `env_file` to your prod env path (e.g. `/etc/opt/nexis/prod.env` or `prod.env` if it lives in `/opt/nexis`). Ensure the backend has `PORT=8000` and the frontend build-args use `https://nexis.example.com/api`.

3. Start only the database first (so migrations can run next):

   ```bash
   cd /opt/nexis
   docker compose up -d db
   ```

   Wait a few seconds, then check: `docker compose ps`. The `db` container should be running.

---

## Step 10: Build images and run migrations

On the VM, from `/opt/nexis`:

```bash
cd /opt/nexis
docker compose build backend
docker compose run --rm -e PORT=8000 backend npm run migrate-and-seed:prod
```

Use the same `env_file` as in your `docker-compose.yml` so the backend sees `DATABASE_URL`. If the command fails, check that `db` is up and that `prod.env` has the correct `DATABASE_URL` (e.g. `postgresql://nexis_user:YOUR_DB_PASSWORD@db:5432/nexis`).

---

## Step 11: Start the full stack

```bash
cd /opt/nexis
docker compose up -d
```

Check that all services are running:

```bash
docker compose ps
```

You should see `db`, `backend`, `mlend`, and `frontend` (or similar names) with status “Up”. Backend listens on 8000, mlend on 5000, frontend on the port you set (e.g. 4173 or 8080).

---

## Step 12: Install and configure Nginx

1. On the VM, install Nginx:

   ```bash
   sudo apt-get update
   sudo apt-get install -y nginx
   ```

2. Create a server block for nexis.example.com. Example (adjust ports if your frontend/backend use different ones):

   ```bash
   sudo nano /etc/nginx/sites-available/nexis
   ```

   Paste (replace `4173` with the port your frontend container uses):

   ```nginx
   server {
       listen 80 default_server;
       server_name nexis.example.com www.nexis.example.com 34.69.63.224;
       client_max_body_size 100M;
       location / {
           proxy_pass http://127.0.0.1:4173;
           proxy_http_version 1.1;
           proxy_set_header Host $host;
           proxy_set_header X-Real-IP $remote_addr;
           proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
           proxy_set_header X-Forwarded-Proto $scheme;
       }
       location /api {
           proxy_pass http://127.0.0.1:8000;
           proxy_http_version 1.1;
           proxy_set_header Host $host;
           proxy_set_header X-Real-IP $remote_addr;
           proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
           proxy_set_header X-Forwarded-Proto $scheme;
           client_max_body_size 100M;
       }
   }
   ```
   (`client_max_body_size 100M` allows pitch deck uploads up to 100 MB; without it Nginx returns 413 for files over ~1 MB.)

   Enable the site and reload Nginx:

   ```bash
   sudo ln -sf /etc/nginx/sites-available/nexis /etc/nginx/sites-enabled/
   sudo nginx -t && sudo systemctl reload nginx
   ```

   Do **not** get SSL yet—DNS must point to this VM first.

---

## Step 13: Point DNS (client) and get SSL

1. Send the **static IP** from Step 3 to the client. Attach or link [GODADDY-DNS-SETUP-FOR-CLIENT.txt](GODADDY-DNS-SETUP-FOR-CLIENT.txt) and ask them to add an **A record** for `@` (nexis.example.com) pointing to that IP. Optional: CNAME `www` to `nexis.example.com`.

2. Wait for DNS to propagate (from a few minutes up to 24–48 hours). Check with: `dig nexis.example.com +short` or any DNS lookup tool; it should return your VM’s IP.

3. On the VM, install Certbot and obtain a certificate:

   ```bash
   sudo apt-get install -y certbot python3-certbot-nginx
   sudo certbot --nginx -d nexis.example.com -d www.nexis.example.com
   ```

   Follow the prompts (email, agree to terms). Certbot will configure HTTPS and auto-renewal.

---

## Step 14: Verify

1. Open **https://nexis.example.com** in a browser. You should see the Nexis login page.
2. Try signing in (e.g. with a test account). Confirm the API and MLend-backed features work.
3. If anything fails, see **Troubleshooting** below.

---

## Updating the app (pull and redeploy)

When you push changes to the repo and want to deploy them on the VM, run these commands **on the VM**:

```bash
cd /opt/nexis
git fetch origin
git pull origin <BRANCH_NAME>
```

Replace `<BRANCH_NAME>` with your branch (e.g. `main`, `investor_flow`). To see the current branch: `git branch --show-current`.

Then rebuild and restart the stack (so new code is used):

```bash
cd /opt/nexis
sudo docker compose build --no-cache backend mlend frontend
sudo docker compose up -d
```

To update **only** one service (e.g. after a backend-only change):

```bash
cd /opt/nexis
sudo docker compose build --no-cache backend
sudo docker compose up -d backend
```

**Quick reference – full pull and redeploy:**

```bash
cd /opt/nexis && git pull origin $(git branch --show-current) && sudo docker compose build --no-cache && sudo docker compose up -d
```

---

## Troubleshooting

- **SSH fails:** Ensure the VM is running and you use the correct zone and project. From Cloud Shell or a machine with gcloud: `gcloud compute ssh nexis-vm --zone=us-central1-a --project=YOUR_PROJECT_ID`.
- **502 Bad Gateway after Nginx:** Backend or frontend container may not be running or not listening on the port Nginx uses. Run `docker compose ps` and `curl -I http://127.0.0.1:8000/api` (or the frontend port). Fix `proxy_pass` in Nginx to match the container ports.
- **SSL (Certbot) fails:** Ensure DNS for nexis.example.com and www.nexis.example.com points to this VM’s static IP. Run `dig nexis.example.com +short` and confirm the result is your VM IP.
- **Database connection errors:** Check `DATABASE_URL` in `prod.env` and that the `db` container is up. From the backend container, the hostname for Postgres must be `db` (the service name in docker-compose).
- **Pitch deck upload returns 500 (Internal Server Error):** The backend uses Google Cloud Storage when `BUCKET_NAME` is set. On the VM you usually have no GCS credentials in the container. In `prod.env` set `BUCKET_NAME=` (empty). The app will then use local file storage and uploads will work. Restart the backend after changing: `docker compose up -d backend`.
- **413 Request Entity Too Large on upload:** Nginx limits request body size (default 1 MB). Add `client_max_body_size 100M;` inside the `server { ... }` block (and optionally in the `location /api { ... }` block) in `/etc/nginx/sites-available/nexis`, then run `sudo nginx -t && sudo systemctl reload nginx`.
- **"0 Decks" on Deals Pending Verification (but DB has pitch_decks):** The Unverified page only shows decks that have **both** `status IN ('pending','unverified')` and **`parsed_data_json IS NOT NULL`**. If ML callbacks never reached the backend (wrong `API_PUBLIC_URL`, `ML_CALLBACK_SECRET` mismatch, or network), `parsed_data_json` stays null. Ensure `prod.env` has `API_PUBLIC_URL` set to the backend base URL including `/api` (e.g. `http://34.69.63.224/api` or `https://nexis.example.com/api`; no trailing slash). Ensure `ML_CALLBACK_SECRET` matches in both backend and mlend. After fixing, new uploads will populate correctly. The app now also sends parsed data in the final **progress** POST so the backend gets it even if the callback POST fails; pull latest and redeploy backend + mlend.
- **Progress bar stuck at 0% / "Uploading file..." forever:** The frontend polls `GET /api/pitch-deck/:id` for `processing_state.percent`. If mlend never reaches the backend (progress URL wrong or secret mismatch), percent stays 0. Check backend logs for `ml-progress` or `Invalid ML secret`; check mlend logs for `[progress] HTTP 4xx`. Fix `API_PUBLIC_URL` and `ML_CALLBACK_SECRET` as above, then redeploy. If using the VM IP directly, ensure Nginx has that IP in `server_name` and uses `listen 80 default_server` so the correct block handles the request.

---

## Related docs

- [VM-MIGRATION-GUIDE-WITH-WHY.md](VM-MIGRATION-GUIDE-WITH-WHY.md) – Same steps with **why** we do each one and **common first-time errors**.
- [PREREQUISITES-VM-MIGRATION.md](PREREQUISITES-VM-MIGRATION.md) – What to prepare before starting (project, APIs, credentials).
- [GCP-VM-SETUP-FOR-NEXIS.md](GCP-VM-SETUP-FOR-NEXIS.md) – More detail on VM creation, firewall, Docker install, and SSL.
- [MIGRATION-SERVERLESS-TO-VM-DOCKER.md](MIGRATION-SERVERLESS-TO-VM-DOCKER.md) – How deployment changes from Cloud Run to VM; sample production env; **section 4.3** explains how to change/rotate secrets later.
- [GODADDY-DNS-SETUP-FOR-CLIENT.txt](GODADDY-DNS-SETUP-FOR-CLIENT.txt) – Send this to the client with the VM IP so they can point nexis.example.com to your server.
