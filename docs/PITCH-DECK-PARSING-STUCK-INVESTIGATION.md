# Pitch deck parsing stuck – investigation guide

## How to check logs when testing PDF parsing

All PDF parsing flow logs use the **`[Parse]`** tag. Use these to trace a single upload end-to-end.

### One command: backend + mlend (both streams)

In one terminal, tail both services and filter by tag:

```bash
cd /opt/silmaril
docker compose logs -f backend mlend 2>&1 | grep '\[Parse\]'
```

Then upload a PDF (or trigger a deck parse). You should see, in order:

1. **Backend:** `[Parse] [Parse:Submit] deck <id> accepted by ML` → backend sent the job to mlend.
2. **mlend:** `[Parse] [Parse:ML] deck_id=... queued` → mlend accepted.
3. **mlend:** `[Parse] [Parse:Progress] POST ... stage=... percent=...` → progress updates (queued → processing → done).
4. **Backend:** `[Parse] [Parse:Progress] deckId=...` → backend received progress.
5. **Backend:** `[Parse] [Parse:Callback] deck ... applying result status=success` and `done updated=unverified` → backend saved parsed data.

If the flow stops, the last `[Parse]` line (and any error right after it) is where the failure is.

### Backend only

```bash
docker compose logs -f backend 2>&1 | grep '\[Parse\]'
```

Look for: `[Parse:Submit]`, `[Parse:Progress]`, `[Parse:Callback]`. Missing `[Parse:Callback]` or `[Parse:Progress]` with `stage=done` usually means mlend never reached the backend (URL or secret).

### mlend only

```bash
docker compose logs -f mlend 2>&1 | grep '\[Parse\]'
```

Look for: `[Parse:ML] queued`, `accepted 202`, `[Parse:Progress] OK`, `callback posted`. Errors here show ML-side failures (download, parsing, or POST to backend).

### After a test run (last 300 lines)

```bash
docker compose logs --tail=300 backend mlend 2>&1 | grep '\[Parse\]'
```

---

**Symptom (e.g. Marc’s case):** User uploads a pitch deck, gets the “Verify your pitch deck” email, clicks “Verify Now”, but the AI parser seems to stay busy and never finishes. They cannot complete verification.

**What “Verify Now” does:** The email link goes to **`/deals`** (Deals page). From there the user is expected to open the deal/deck that needs verification. Parsing is done in the background by the **mlend** service; the frontend shows “Parsing with AI…” until the backend has **parsed_data_json** for that deck.

**Why it looks “stuck”:**

1. **Parsing never completes** → `parsed_data_json` stays `NULL` in the DB.
2. **Unverified list hides it:** “Deals Pending Verification” only shows decks where **`parsed_data_json IS NOT NULL`**. So if parsing never finishes, that deck may not appear there.
3. **If they’re on the New Deal / deck flow:** The UI keeps showing “Parsing with AI…” (and progress bar) until the backend returns `parsed_data_json`. If the ML callback never updates the backend, it stays stuck.

So the root cause is always: **the backend never receives parsed data** (neither via ml-callback nor via ml-progress). Possible reasons:

- ML job never started (backend → mlend submit fails).
- ML job runs but **callback URL unreachable** from mlend (wrong or unreachable `API_PUBLIC_URL`).
- **Secret mismatch:** `ML_CALLBACK_SECRET` differs between backend and mlend → callback/progress POSTs rejected.
- ML job fails or times out before sending callback/progress.
- Network/firewall: mlend (in Docker) cannot POST to the callback host (e.g. public URL).

---

## 1. Check backend logs (on VM)

```bash
cd /opt/silmaril  # or your app path
docker compose logs --tail=500 backend 2>&1 | grep '\[Parse\]'
```

- **Look for:** `[Parse:Submit] deck <id> accepted by ML` — backend successfully submitted the job to mlend.
- **Look for:** `[Parse:Callback]` or `[Parse:Progress]` with `stage=done` — backend received parsed data.
- **Look for:** `invalid or missing secret` in Parse:Callback or Parse:Progress — secret mismatch.
- **Look for:** `[Parse:Submit] failed` or no “accepted” line — backend could not submit to mlend (e.g. ML_API_URL wrong, timeout, connection refused).

---

## 2. Check mlend logs

```bash
docker compose logs --tail=500 mlend 2>&1 | grep '\[Parse\]'
```

- **Look for:** `[Parse:ML] deck_id=... queued` and `accepted 202` → job accepted.
- **Look for:** `[Parse:Progress] OK` → progress POSTs reached the backend.
- **Look for:** `[Parse:ML] callback posted` → final result sent to backend.
- **Look for:** `[Parse:ML] Processing failed` or `[Parse:Progress] giving up` → ML or network failure.

---

## 3. Env and URL checklist (prod.env / backend + mlend)

| Variable | Where | What to check |
|----------|--------|----------------|
| `API_PUBLIC_URL` | Backend (and used in callback_url) | Must be the base URL mlend can POST to (e.g. `https://silmaril.cc/api` or `http://backend:8000/api` if mlend uses internal Docker URL). No trailing slash. |
| `API_INTERNAL_URL` | Backend | Optional. If set, used when building **file_url** for mlend so it fetches the file from the backend container (e.g. `http://backend:8000/api`) instead of the public URL. Does not change callback_url. |
| `ML_API_URL` | Backend | Must reach mlend (e.g. `http://mlend:5000` in Docker). |
| `ML_CALLBACK_SECRET` | Backend + mlend | Must be **identical** in both. Backend validates the `x-ml-secret` header on callback and progress. |

If mlend runs in the same Docker network and cannot reach the public domain (e.g. firewall or no outbound to itself), set **`API_PUBLIC_URL`** to the internal backend URL for **callback and progress** (e.g. `http://backend:8000/api`) so mlend POSTs to the backend container directly. Then restart backend and mlend.

---

## 4. Re-trigger parsing for a stuck deck (batch script)

For decks that have **file_url** but **parsed_data_json IS NULL** (parsing never completed), you can re-trigger ML:

```bash
cd /opt/silmaril
# Ensure prod.env (or .env) has BACKEND_URL, ML_API_URL, ML_CALLBACK_SECRET
npx ts-node backend/scripts/batch-extract-decks.ts trigger
```

(Or run the same logic manually: for each such deck, POST to `ML_API_URL/process-pitch-deck` with `file_url`, `deck_id`, `callback_url`, `callback_secret`.)

After fixing env (and optionally re-triggering), have the user refresh and try again; new uploads should get callbacks and show up for verification.

---

## 5. Quick DB check for Marc’s deck

If you have the deck id or can identify the upload (e.g. by startup name “Wodandgo” or file name “WODANDGO_Deck_English.pdf”):

```bash
docker compose exec db psql -U nexis_user -d nexis_db_dev -c "
  SELECT id, file_name, status, parsed_data_json IS NOT NULL AS has_parsed, error_message, created_at
  FROM pitch_decks
  WHERE file_name ILIKE '%wodandgo%' OR file_name ILIKE '%WODANDGO%'
  ORDER BY created_at DESC
  LIMIT 5;
"
```

- `has_parsed = f` → parsing never completed; backend never got result.
- `status = 'failed'` and `error_message` set → check that message (e.g. ML submit failed, or ML callback reported failure).

---

## 6. Summary for replying to Jed / stakeholder

- **Issue:** Pitch deck AI parser appears to stay busy; user cannot complete “Verify” after uploading.
- **Cause:** Parsed result is never saved (`parsed_data_json` stays null), usually because the ML service (mlend) never successfully sends the result back to the backend (wrong callback URL, secret mismatch, or mlend failure).
- **Fix:** Confirm `API_PUBLIC_URL` and `ML_CALLBACK_SECRET` on backend and mlend; ensure mlend can reach the callback URL; check backend and mlend logs; re-trigger parsing for stuck decks if needed.
- **Prevention:** After any env or URL change (e.g. domain, Docker networking), verify callback and progress URLs and secrets and run a test upload.
