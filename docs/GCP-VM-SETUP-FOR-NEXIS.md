# GCP setup for Nexis on a VM (nexis.example.com)

This guide covers what **you** do in Google Cloud so the Nexis app runs on a VM and is reachable at **https://nexis.example.com**. The client only updates DNS in GoDaddy (see [GODADDY-DNS-SETUP-FOR-CLIENT.txt](GODADDY-DNS-SETUP-FOR-CLIENT.txt)).

**First:** Complete [PREREQUISITES-VM-MIGRATION.md](PREREQUISITES-VM-MIGRATION.md) (GCP project, billing, APIs, credentials).

---

## 1. Prerequisites (quick)

- A GCP project where you have Owner or Editor (or equivalent).
- [gcloud CLI](https://cloud.google.com/sdk/docs/install) installed and logged in (`gcloud auth login`, `gcloud config set project YOUR_PROJECT_ID`).
- Decision: use **existing Cloud SQL** for Postgres or run **Postgres in Docker** on the VM. This doc assumes Docker on VM for simplicity; see [MIGRATION-SERVERLESS-TO-VM-DOCKER.md](MIGRATION-SERVERLESS-TO-VM-DOCKER.md) for Cloud SQL Proxy option.

---

## 2. Create the VM (Compute Engine)

### 2.1 Create instance

Use Console or gcloud.

**Console**

1. Go to [Google Cloud Console](https://console.cloud.google.com) → your project.
2. **Compute Engine** → **VM instances** → **Create Instance**.
3. Set:
   - **Name:** e.g. `nexis-vm`.
   - **Region:** e.g. `us-central1` (or your preferred region).
   - **Machine type:** e.g. `e2-medium` (2 vCPU, 4 GB) or larger if you need more for MLend.
   - **Boot disk:** e.g. Ubuntu 22.04 LTS, 20–30 GB.
   - **Firewall:** check **Allow HTTP traffic** and **Allow HTTPS traffic** (so ports 80 and 443 are opened).
4. Click **Create**.

**gcloud (alternative)**

```bash
export PROJECT_ID=your-project-id
export ZONE=us-central1-a
export VM_NAME=nexis-vm

gcloud compute instances create "$VM_NAME" \
  --project="$PROJECT_ID" \
  --zone="$ZONE" \
  --machine-type=e2-medium \
  --image-family=ubuntu-2204-lts \
  --image-project=ubuntu-os-cloud \
  --boot-disk-size=30GB \
  --tags=http-server,https-server
```

### 2.2 Reserve a static external IP (important)

So the VM’s public IP does not change after restarts, and the client configures GoDaddy only once.

1. **Compute Engine** → **VM instances** → click the VM name.
2. Under **Networking**, click the default **External IP** (or the pencil icon).
3. Change type from **Ephemeral** to **Static**, set a name (e.g. `nexis-ip`), **Reserve**.
4. Copy the **External IP** (e.g. `34.123.45.67`). This is the IP the client will put in GoDaddy.

**gcloud (alternative)**

```bash
# Create static IP
gcloud compute addresses create nexis-ip --region=us-central1

# Attach to VM (stop VM first if it’s running)
gcloud compute instances delete-access-config nexis-vm --access-config-name="external-nat" --zone=us-central1-a
gcloud compute instances add-access-config nexis-vm --address=$(gcloud compute addresses describe nexis-ip --region=us-central1 --format='get(address)') --zone=us-central1-a
```

---

## 3. Firewall rules (HTTP / HTTPS)

If you did **not** check “Allow HTTP/HTTPS” when creating the VM, add firewall rules so the VM can receive traffic on 80 and 443.

**Console**

1. **VPC network** → **Firewall** → **Create firewall rule**.
2. **Rule 1 (HTTP):**
   - Name: `allow-http-80`
   - Targets: “All instances in the network” or the tag `http-server`.
   - Source IP ranges: `0.0.0.0/0`
   - Protocols and ports: **TCP** `80`
3. **Rule 2 (HTTPS):**
   - Name: `allow-https-443`
   - Same targets and sources.
   - **TCP** `443`
4. Create both.

**gcloud**

```bash
gcloud compute firewall-rules create allow-http-80 \
  --allow tcp:80 \
  --source-ranges 0.0.0.0/0 \
  --target-tags http-server

gcloud compute firewall-rules create allow-https-443 \
  --allow tcp:443 \
  --source-ranges 0.0.0.0/0 \
  --target-tags https-server
```

If your VM has tags `http-server` and `https-server`, it will accept traffic on 80 and 443. Ensure SSH (e.g. port 22) is allowed for your IP if you use it (default “Allow SSH” in Console is usually enough).

---

## 4. SSH into the VM and install Docker

1. From Console: **Compute Engine** → **VM instances** → click **SSH** next to the VM (browser SSH) or use your own key.
2. Or from your machine:

   ```bash
   gcloud compute ssh nexis-vm --zone=us-central1-a --project=your-project-id
   ```

3. On the VM, install Docker (and Docker Compose plugin):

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

4. Log out and back in (or run `newgrp docker`) so your user can run `docker` without `sudo`.

5. Verify:

   ```bash
   docker --version
   docker compose version
   ```

---

## 5. Deploy Nexis on the VM (Docker + reverse proxy)

Follow the migration doc for the actual app and env:

- **[MIGRATION-SERVERLESS-TO-VM-DOCKER.md](MIGRATION-SERVERLESS-TO-VM-DOCKER.md)** – Docker Compose layout, production env file, reverse proxy (Nginx/Caddy), migrations, and sample prod env.

Summary of what you do on the VM:

1. **Clone the repo** (or copy the code) to the VM, e.g. `/opt/nexis` or `~/nexis`.
2. **Create production env file** (e.g. `/etc/opt/nexis/prod.env`) from the sample in the migration doc. Set:
   - `FRONTEND_URL=https://nexis.example.com`
   - `API_PUBLIC_URL=https://nexis.example.com/api`
   - Database, JWT, Google, Drive/Sheets, etc.
3. **Build or pull images** (backend, mlend, frontend). For frontend, build with:
   - `VITE_API_URL=https://nexis.example.com/api`
   - `VITE_GOOGLE_CLIENT_ID=...`
4. **Run migrations:**  
   `docker compose run --rm backend npm run migrate-and-seed:prod`
5. **Start the stack:**  
   `docker compose up -d`
6. **Install and configure Nginx (or Caddy)** on the VM:
   - Listen on 80 and 443.
   - TLS: use **Let’s Encrypt** (e.g. `certbot --nginx` for Nginx, or Caddy’s automatic HTTPS).
   - Route `/` to frontend container, `/api` to backend container.
7. **Open the app:**  
   After DNS has propagated, https://nexis.example.com should serve the app.

---

## 6. SSL (HTTPS) with Let’s Encrypt

The client points **nexis.example.com** to your VM’s static IP. You then get a certificate on the VM.

**Option A – Certbot + Nginx (common)**

1. On the VM, install Nginx and Certbot:
   ```bash
   sudo apt-get install -y nginx certbot python3-certbot-nginx
   ```
2. Configure Nginx so that `server_name nexis.example.com www.nexis.example.com;` and root/API proxy point to your Docker frontend/backend (e.g. `proxy_pass http://127.0.0.1:8080` for frontend, `http://127.0.0.1:8000` for API).
3. After DNS for nexis.example.com points to the VM:
   ```bash
   sudo certbot --nginx -d nexis.example.com -d www.nexis.example.com
   ```
4. Certbot will configure HTTPS and auto-renewal.

**Option B – Caddy**

Caddy can obtain and renew Let’s Encrypt certs automatically. Example Caddyfile:

```text
nexis.example.com, www.nexis.example.com {
  reverse_proxy frontend_container:8080
  handle /api/* {
    reverse_proxy backend_container:8000
  }
}
```

(Adjust container names/ports to match your Docker setup.)

---

## 7. Checklist: what you do in GCP

| Step | Action |
|------|--------|
| 1 | Create GCP VM (e2-medium or larger, Ubuntu 22.04, allow HTTP/HTTPS). |
| 2 | Reserve **static external IP** and note it. |
| 3 | Ensure firewall allows **TCP 80** and **TCP 443** to the VM. |
| 4 | SSH into VM, install **Docker** and **Docker Compose** (plugin). |
| 5 | Deploy app per **[MIGRATION-SERVERLESS-TO-VM-DOCKER.md](MIGRATION-SERVERLESS-TO-VM-DOCKER.md)** (env file, images, compose, migrations). |
| 6 | Install **Nginx or Caddy**, configure reverse proxy for `nexis.example.com` and `/api`. |
| 7 | Run **Certbot** (or use Caddy) so **HTTPS** works for nexis.example.com. |
| 8 | Send the **static IP** to the client and point them to **[GODADDY-DNS-SETUP-FOR-CLIENT.txt](GODADDY-DNS-SETUP-FOR-CLIENT.txt)**. |

After the client updates DNS and it propagates, **https://nexis.example.com** will hit your VM and Nginx/Caddy will serve the app over HTTPS.
