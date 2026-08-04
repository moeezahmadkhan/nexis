#!/usr/bin/env bash
# Run from repo root (e.g. /opt/silmaril). Rewrites pitch_decks.file_url from GCS to local URLs.
set -e
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$REPO_ROOT"
sudo docker compose exec -T db psql -U nexis_user -d nexis_db_dev -f - < "$SCRIPT_DIR/rewrite-pitch-deck-file-urls-to-local.sql"
echo "Done. Run: sudo docker compose exec db psql -U nexis_user -d nexis_db_dev -c \"SELECT id, file_url FROM pitch_decks LIMIT 5;\" to verify."
