-- One-time fix after restoring a serverless DB dump on the VM.
-- Rewrites pitch_decks.file_url from GCS (storage.googleapis.com) to local URLs
-- so the frontend can load previews from the backend (e.g. https://nexis.example.com/api/uploads/pitch-decks/<id>.<ext>).
--
-- Run from repo root on VM:
--   sudo docker compose exec -T db psql -U dealx_user -d dealx_db -f - < scripts/rewrite-pitch-deck-file-urls-to-local.sql
--
-- To use a different host, replace 'nexis.example.com' in the URL below.

UPDATE pitch_decks
SET file_url = 'https://nexis.example.com/api/uploads/pitch-decks/' || id || '.' ||
  CASE
    WHEN file_type = 'ppt' THEN 'ppt'
    WHEN file_type = 'pptx' THEN 'pptx'
    ELSE 'pdf'
  END
WHERE file_url LIKE '%storage.googleapis.com%';
