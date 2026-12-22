# Use your GCS bucket from the VM (step-by-step)

Use **silmaril-cloud-storage-bucket** for pitch deck uploads on the VM by giving the backend a service account key. Do these steps on your **local machine** (Google Cloud Console, download key) and on the **VM** (place key, set env, restart).

---

## Step 1: Open Google Cloud Console

1. Go to [Google Cloud Console](https://console.cloud.google.com).
2. Select the project that owns **silmaril-cloud-storage-bucket** (e.g. **Silmaril Prod**).

---

## Step 2: Find or create a service account with access to the bucket

1. In the top search bar, type **“Service accounts”** and open **IAM & Admin → Service accounts**.
2. Check if you already have a service account used for GCS (e.g. for Cloud Run or for this app):
   - If **yes**: note its email (e.g. `silmaril-backend@silmaril-prod.iam.gserviceaccount.com`) and go to **Step 3**.
   - If **no**: click **+ CREATE SERVICE ACCOUNT**:
     - **Service account name:** e.g. `silmaril-vm-gcs`
     - **Service account ID:** (auto-filled) → **CREATE AND CONTINUE**.
     - Under **Grant this service account access to project**, click **Add another role**:
       - Add **Cloud Storage → Storage Object Admin** (or **Storage Admin** if you prefer).
     - **CONTINUE** → **DONE**.

---

## Step 3: Create and download a JSON key

1. On the **Service accounts** page, click the service account you use (from Step 2).
2. Open the **Keys** tab.
3. Click **ADD KEY** → **Create new key** → choose **JSON** → **Create**.
4. A JSON file downloads (e.g. `silmaril-prod-xxxxx.json`). **Keep this file private**; you’ll copy its contents to the VM.

---

## Step 4: Give the service account access to the bucket (if needed)

1. In Cloud Console, go to **Cloud Storage → Buckets**.
2. Click **silmaril-cloud-storage-bucket**.
3. Open the **Permissions** tab.
4. If your service account (e.g. `silmaril-vm-gcs@...`) is **not** in the list:
   - Click **GRANT ACCESS**.
   - **New principals:** paste the service account email.
   - **Role:** e.g. **Storage Object Admin** (or **Storage Admin**).
   - **SAVE**.

---

## Step 5: On the VM – create the secrets directory and key file

1. SSH into the VM:
   ```bash
   gcloud compute ssh silmaril-vm --zone=us-central1-a --project=silmaril-prod
   ```
   (Use your VM name, zone, and project.)

2. Go to the app directory:
   ```bash
   cd /opt/silmaril
   ```

3. Create a directory for the key (only the app user should read it):
   ```bash
   mkdir -p secrets
   chmod 700 secrets
   ```

4. Create the key file and paste the **entire** JSON key (from the file you downloaded in Step 3):
   ```bash
   nano secrets/gcs-key.json
   ```
   - Paste the full JSON (starts with `{`, ends with `}`).
   - Save: **Ctrl+O**, **Enter**, then **Ctrl+X**.

5. Restrict permissions:
   ```bash
   chmod 600 secrets/gcs-key.json
   ```

---

## Step 6: Set BUCKET_NAME in prod.env on the VM

1. Edit prod.env:
   ```bash
   nano /opt/silmaril/prod.env
   ```

2. Set (or update) these lines:
   ```bash
   BUCKET_NAME=silmaril-cloud-storage-bucket
   ```
   (Add or change only `BUCKET_NAME`; leave other vars as they are.)

3. Save and exit (**Ctrl+O**, **Enter**, **Ctrl+X**).

---

## Step 7: Ensure docker-compose mounts the key

The repo’s `docker-compose.yml` should already have:

- `GOOGLE_APPLICATION_CREDENTIALS: /app/secrets/gcs-key.json`
- `volumes: - ./secrets/gcs-key.json:/app/secrets/gcs-key.json:ro`

If you’re on the VM and you pulled the latest code, you’re done. If not, add the same under the `backend` service (see repo `docker-compose.yml`).

---

## Step 8: Restart the backend on the VM

```bash
cd /opt/silmaril
sudo docker compose up -d backend
```

Check that the backend is running:

```bash
sudo docker compose ps
sudo docker compose logs backend --tail 30
```

You should see no GCS credential errors.

---

## Step 9: Test upload

1. Open **https://silmaril.cc** (or your app URL).
2. Log in as a founder/startup user.
3. Create a new deal and upload a pitch deck (PDF).
4. Upload should succeed and the file should appear in **silmaril-cloud-storage-bucket** in Cloud Console (**Cloud Storage → Buckets → silmaril-cloud-storage-bucket**).

---

## Troubleshooting

- **500 or 503 on upload-start:**  
  - Confirm `secrets/gcs-key.json` exists on the VM and contains valid JSON.  
  - Confirm `BUCKET_NAME=silmaril-cloud-storage-bucket` in `prod.env`.  
  - Check backend logs: `sudo docker compose logs backend --tail 50`.

- **Permission denied / 403 from GCS:**  
  - In Cloud Console, bucket **Permissions**, ensure the service account (from the key) has **Storage Object Admin** (or **Storage Admin**) on **silmaril-cloud-storage-bucket**.

- **Key file not found in container:**  
  - Run `docker compose` from `/opt/silmaril` so `./secrets/gcs-key.json` resolves to `/opt/silmaril/secrets/gcs-key.json`.  
  - Run: `ls -la /opt/silmaril/secrets/` and confirm `gcs-key.json` is there.
