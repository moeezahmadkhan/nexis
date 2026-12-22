# Fix pitch deck not visible after serverless DB restore

After restoring a database dump from serverless, pitch deck previews may show **"NoSuchBucket"** because `pitch_decks.file_url` still points to Google Cloud Storage. Follow these steps on the VM to use local storage and fix URLs.

## 1. Use local storage only (prod.env)

On the VM, edit `/opt/nexis/prod.env`:

- **Set `BUCKET_NAME` to empty** (or remove the line) so the backend does not use GCS:
  ```bash
  BUCKET_NAME=
  ```
- **Remove** any lines for `PITCH_DECK_STORAGE_PATH` and `ASSETS_STORAGE_PATH`; the app does not use them. It uses `FILE_STORAGE_ROOT` (default `storage`) and serves under `/api/uploads`.

## 2. Docker volumes

The app serves pitch deck files from **`/app/storage/pitch-decks/`** inside the backend container. The repo mounts `./storage:/app/storage`. To use a custom folder (e.g. `/home/moeez/pitch-decks`) for pitch decks on the VM:

- In `docker-compose.yml` on the VM, add this volume **after** the existing `./storage:/app/storage` line so it overrides the `pitch-decks` subdirectory:
  ```yaml
  - /home/moeez/pitch-decks:/app/storage/pitch-decks
  ```
- Do **not** mount to `/app/uploads/pitch-decks`; the app does not serve from `/app/uploads`.

## 3. Rewrite GCS file_url to local URLs

Run the SQL script once on the VM so all pitch decks that point at GCS get a local URL (`https://nexis.example.com/api/uploads/pitch-decks/<id>.<ext>`). The script is [scripts/rewrite-pitch-deck-file-urls-to-local.sql](../scripts/rewrite-pitch-deck-file-urls-to-local.sql).

From the repo root on the VM:

```bash
cd /opt/nexis
sudo bash scripts/run-rewrite-pitch-deck-urls.sh
```

Or run the SQL directly:

```bash
sudo docker compose exec -T db psql -U nexis_user -d nexis_db_dev -f - < scripts/rewrite-pitch-deck-file-urls-to-local.sql
```

Or run the SQL manually (replace `nexis.example.com` if your host is different):

```sql
UPDATE pitch_decks
SET file_url = 'https://nexis.example.com/api/uploads/pitch-decks/' || id || '.' ||
  CASE
    WHEN file_type = 'ppt' THEN 'ppt'
    WHEN file_type = 'pptx' THEN 'pptx'
    ELSE 'pdf'
  END
WHERE file_url LIKE '%storage.googleapis.com%';
```

Verify:

```sql
SELECT id, file_type, file_url FROM pitch_decks LIMIT 5;
```

## 4. Ensure files exist on disk

The backend serves from `/app/storage/pitch-decks/` (which is `./storage/pitch-decks` or your custom mount, e.g. `/home/moeez/pitch-decks`). Each row must have the corresponding file:

- Path: `<mount>/<id>.<ext>` (e.g. `/home/moeez/pitch-decks/<uuid>.pdf`).
- Extension must match `file_type` (pdf, ppt, pptx).

If files are elsewhere, copy them into the pitch-decks directory or point the volume mount at the directory that already contains them.

## 5. Restart and test

```bash
cd /opt/nexis
sudo docker compose up -d --force-recreate
```

Open a deal with a pitch deck; the preview should load from `https://nexis.example.com/api/uploads/pitch-decks/<id>.<ext>`.
