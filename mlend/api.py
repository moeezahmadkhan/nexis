import os
import asyncio
import json
import httpx
import traceback
from fastapi import FastAPI, UploadFile, File, HTTPException, Query, Form
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from typing import Any, Dict, Optional, List, Literal
from starlette.responses import JSONResponse
from deal_scoring import evaluate_pitch_deck
from logger import get_logger
from constants import BACKEND_URL, ML_CALLBACK_SECRET
from main import validate_sector_name, generate_startup_summary_async, orchestrate_gate_aware
from progress import post_progress, overall_percent
import mimetypes
from urllib.parse import urlparse, urlunparse

logger = get_logger("api")

app = FastAPI()

# Enable CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=[BACKEND_URL],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class DealScoreAsyncRequest(BaseModel):
    score_id: str
    deck_id: str
    full_text: str
    verified_json: dict
    callback_url: str
    callback_secret: Optional[str] = None


class SectorItem(BaseModel):
    name: str
    denormalized_name: str


class SectorValidationRequest(BaseModel):
    name: str
    sectors: List[SectorItem]


class SectorValidationCandidate(BaseModel):
    denorm: str
    name: str
    score: float


class SectorValidationResponse(BaseModel):
    decision: Literal["map_existing", "create_suggestion", "reject"]
    matched_sector_denorm: Optional[str] = None
    confidence: float
    reason: str
    candidates: Optional[List[SectorValidationCandidate]] = None


class StartupSummaryAsyncRequest(BaseModel):
    deck_id: str = Field(..., description="Deck UUID from app DB")
    full_text: str = Field(...,
                           description="Full text corpus (pitch, website, etc.)")
    verified_json: Any = Field(...,
                               description="Verified data object or JSON string")
    callback_url: str
    callback_secret: str = ""


class FoundersFastResponse(BaseModel):
    status: Literal["success", "failed"]
    deck_id: Optional[str] = None
    team: Optional[List[Dict[str, Any]]] = None
    source_pages: Optional[List[int]] = None
    reason: Optional[str] = None


# Allowed file extensions (we lowercase before comparison)
MAX_DOWNLOAD_MB = 100
ALLOWED_EXTENSIONS = {".pdf", ".ppt", ".pptx"}


def _ensure_api_prefix(url: str) -> str:
    """
    Ensure backend controller URLs include /api prefix.
    - http://host/pitch-deck/...  -> http://host/api/pitch-deck/...
    - http://host/api/pitch-deck/... remains unchanged
    """
    raw = (url or "").strip()
    if not raw:
        return raw

    try:
        p = urlparse(raw)
        path = p.path or ""

        if path.startswith("/api/") or path == "/api":
            return raw

        if not path or path == "/":
            new_path = "/api"
        else:
            new_path = f"/api{path if path.startswith('/') else '/' + path}"

        return urlunparse((p.scheme, p.netloc, new_path, p.params, p.query, p.fragment))
    except Exception:
        return raw

def _to_internal_url(url: str) -> str:
    """
    Rewrite any localhost/127.0.0.1 callback URL to use the Docker service name
    so mlend can reach the backend container regardless of what the caller sent.
    """
    if not url:
        return url
    try:
        p = urlparse(url)
        if p.hostname in ("localhost", "127.0.0.1"):
            internal = urlunparse((p.scheme, f"backend:{p.port or 8000}", p.path, p.params, p.query, p.fragment))
            return internal
    except Exception:
        pass
    return url


async def _download_bytes_from_url(url: str, *, max_mb: int = MAX_DOWNLOAD_MB) -> tuple[bytes, str]:
    """
    Downloads up to max_mb from url and returns (bytes, filename_guess).
    Raises HTTPException on errors / unsupported types.
    """
    try:
        async with httpx.AsyncClient(timeout=60) as client:
            resp = await client.get(url, follow_redirects=True)
            resp.raise_for_status()
            content = resp.content
    except Exception as e:
        logger.error(f"[_download_bytes_from_url] failed for url={url}: {e}")
        raise HTTPException(400, f"Could not download file: {e}")

    if not content:
        raise HTTPException(400, "Downloaded file is empty")

    if len(content) > max_mb * 1024 * 1024:
        raise HTTPException(413, f"File exceeds {max_mb}MB limit")

    # filename guess from URL path
    path = urlparse(url).path
    guess = os.path.basename(path) or "deck"
    if "." not in guess:
        # infer from content-type
        ct = resp.headers.get("content-type", "")
        ext = mimetypes.guess_extension(ct.split(";")[0].strip()) or ""
        if ext in (".jpe", ".jpeg"):  # avoid jpg guesses
            ext = ""
        guess = guess + ext

    # enforce supported extension if possible
    _, ext = os.path.splitext(guess.lower())
    if ext and ext not in ALLOWED_EXTENSIONS:
        # some providers send no/odd extension; last try via content-type
        ct = resp.headers.get("content-type", "")
        ext2 = mimetypes.guess_extension(ct.split(";")[0].strip()) or ""
        if ext2.lower() not in ALLOWED_EXTENSIONS:
            raise HTTPException(400, f"Unsupported file type from URL: {ext or ext2}")

        guess = (guess.rsplit(".", 1)[0] if "." in guess else guess) + ext2

    return content, guess

@app.get("/health")
async def health_check():
    return {"status": "ok", "message": "Service is healthy"}

@app.post("/validate-suggested-sector", response_model=SectorValidationResponse)
async def sector_validate(req: SectorValidationRequest):
    """
    Validates a human-proposed sector name against existing sectors.
    Returns decision + (optional) matched sector.
    """
    try:
        # your function returns (result, meta)
        result, _meta = validate_sector_name(
            proposed_name=req.name,
            sectors=[s.dict() for s in req.sectors],
        )
        # result should already match the response shape
        return result
    except Exception as e:
        logger.error(f"[sector_validate] failed: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/score-deal-async")
async def score_deal_async(req: DealScoreAsyncRequest):
    """
    Accepts a scoring job and returns immediately.
    Performs Stage-1 (QA) -> Stage-2 (Scoring) -> programmatic overall in background,
    then POSTs the result to callback_url with x-ml-secret.
    """
    # schedule background task
    asyncio.create_task(_score_and_callback(req))
    return JSONResponse(status_code=202, content={"status": "accepted", "score_id": req.score_id})


async def _score_and_callback(req: DealScoreAsyncRequest):
    # Parse verified_json robustly if it's a JSON string
    verified_obj = req.verified_json
    if isinstance(verified_obj, str):
        try:
            verified_obj = json.loads(verified_obj)
        except Exception as e:
            await _safe_callback(req.callback_url, req.callback_secret, {
                "status": "failed",
                "error_message": f"verified_json parse error: {e}"
            })
            return

    try:
        result = evaluate_pitch_deck(
            pitch_deck_text=req.full_text,
            verified_json=verified_obj)
        payload = {"status": "success", "result": result}
    except Exception as e:
        logger.critical(f"Scoring failed: {e}", exc_info=True)
        payload = {"status": "failed", "error_message": str(e)}

    await _safe_callback(req.callback_url, req.callback_secret, payload)


async def _safe_callback(callback_url: str, secret: Optional[str], payload: dict):
    headers = {"x-ml-secret": secret or ML_CALLBACK_SECRET}
    try:
        async with httpx.AsyncClient(timeout=30) as client:
            resp = await client.post(callback_url, json=payload, headers=headers)
            resp.raise_for_status()
    except Exception as e:
        logger.critical(f"Callback POST failed: {e}")


async def _post_callback(callback_url: str, payload: dict, secret: str):
    headers = {"x-ml-secret": secret or ML_CALLBACK_SECRET}
    async with httpx.AsyncClient(timeout=30) as client:
        resp = await client.post(callback_url, json=payload, headers=headers)
        resp.raise_for_status()
    return resp


@app.post("/summarize-startup-async")
async def summarize_startup_async(req: StartupSummaryAsyncRequest):
    asyncio.create_task(_summarize_and_callback(req))
    return JSONResponse(status_code=202, content={"status": "accepted", "deck_id": req.deck_id})


async def _summarize_and_callback(req: StartupSummaryAsyncRequest):
    # Parse verified_json robustly if it's a JSON string
    verified_obj = req.verified_json
    if isinstance(verified_obj, str):
        try:
            verified_obj = json.loads(verified_obj)
        except Exception as e:
            await _safe_callback(req.callback_url, req.callback_secret, {
                "status": "failed",
                "error_message": f"verified_json parse error: {e}"
            })
            return

    try:
        result = await generate_startup_summary_async(full_text=req.full_text,
            verified_json=verified_obj,
        )

        payload = {"status": "success", "result": result}

    except Exception as e:
        logger.critical(f"Startup summary failed: {e}", exc_info=True)
        payload = {"status": "failed", "error_message": str(e)}

    await _safe_callback(req.callback_url, req.callback_secret, payload)


async def _process_and_callback(
    file_bytes: bytes,
    filename: str,
    callback_url: str | None,
    callback_secret: str | None,
    sectors_context: str | None,
    progress_url: str | None,
    full_text_in: str | None = None,
    parsed_json_in: dict | None = None,
):
    """
    Run orchestrate_main, then POST success/failed to backend callback.
    This function MUST swallow exceptions so the background task doesn't crash the loop.
    """
    try:
        result, full_text = await orchestrate_gate_aware(
            file_bytes=file_bytes,
            filename=filename,
            sectors_context=sectors_context,
            progress_url=progress_url,
            progress_secret=callback_secret,
            full_text_in=full_text_in,
            parsed_json_in=parsed_json_in,
        )
        payload = {"status": "success",
                   "result": result, "full_text": full_text}
        # Send result in progress too so backend has parsed_data_json even if callback fails
        await post_progress(progress_url, callback_secret, percent=100, stage="done", status="unverified",
                           parsed_data_json=result, full_text=full_text)
    except Exception as e:
        logger.critical("[Parse] [Parse:ML] Processing failed: %s\n%s", e, traceback.format_exc())
        payload = {"status": "failed", "error_message": str(e)}
        await post_progress(progress_url, callback_secret,
                            percent=overall_percent("extract_text", 0.0),
                            stage="failed", meta={"reason": str(e)}, status="failed")

    if callback_url:
        try:
            await _post_callback(callback_url, payload, callback_secret or "")
            logger.info("[Parse] [Parse:ML] callback posted url=%s status=%s", callback_url, payload.get("status"))
        except Exception as cb_err:
            logger.critical("[Parse] [Parse:ML] callback POST failed: %s\n%s",
                            cb_err, traceback.format_exc())

@app.post("/process-pitch-deck")
async def process_file(
    file: UploadFile = File(None),                 # <-- make optional
    file_url: str | None = Form(None),            # <-- NEW
    deck_id: str | None = Form(None),
    callback_url: str | None = Form(None),
    callback_secret: str | None = Form(None),
    sectors_context: str = Form(None),
    full_text: str | None = Form(None),
    parsed_json_in: str | None = Form(None),
    progress_url: str | None = Form(None),
):
    if callback_url:
        callback_url = _ensure_api_prefix(callback_url)
    if progress_url:
        progress_url = _ensure_api_prefix(progress_url)
        callback_url = _to_internal_url(_ensure_api_prefix(callback_url))
    if progress_url:
        progress_url = _to_internal_url(_ensure_api_prefix(progress_url))

    # derive progress_url if not provided
    if not progress_url and deck_id:
        base = (BACKEND_URL or "").rstrip("/")
        progress_url = _ensure_api_prefix(f"{base}/pitch-deck/ml-progress/{deck_id}")
        progress_url = _to_internal_url(_ensure_api_prefix(f"{base}/pitch-deck/ml-progress/{deck_id}"))

    logger.info("[Parse] [Parse:ML] deck_id=%s queued filename=%s", deck_id, file.filename if file and file.filename else file_url or "(unknown)")
    await post_progress(progress_url, callback_secret,
                        percent=0, stage="queued",
                        meta={"filename": (file.filename if file and file.filename else file_url or "(unknown)")})

    # --- Prefer URL if provided ---
    file_bytes: bytes
    filename: str

    if file_url:
        file_bytes, filename = await _download_bytes_from_url(file_url)
    else:
        if not file:
            raise HTTPException(400, "Either file or file_url is required")
        filename = file.filename or ""
        _, ext = os.path.splitext(filename.lower())
        if ext not in ALLOWED_EXTENSIONS:
            raise HTTPException(400, f"Unsupported file type: {ext or '(none)'} {filename}")
        file_bytes = await file.read()

    try:
        if callback_url:
            # background
            asyncio.create_task(_process_and_callback(
                file_bytes=file_bytes,
                filename=filename,
                callback_url=callback_url,
                callback_secret=callback_secret,
                sectors_context=sectors_context,
                progress_url=progress_url,
                full_text_in=full_text,
                parsed_json_in=json.loads(parsed_json_in) if parsed_json_in else None,
            ))
            logger.info("[Parse] [Parse:ML] deck_id=%s accepted 202", deck_id)
            return JSONResponse(status_code=202, content={"status": "accepted", "deck_id": deck_id})
        else:
            # sync (rare)
            result, ft = await orchestrate_gate_aware(
                file_bytes=file_bytes, filename=filename,
                sectors_context=sectors_context,
                progress_url=progress_url, progress_secret=callback_secret,
                full_text_in=full_text,
                parsed_json_in=json.loads(parsed_json_in) if parsed_json_in else None,
            )
            return {"status": "success", "result": result, "full_text": ft}

    except HTTPException:
        raise
    except Exception as e:
        logger.critical("[Parse] [Parse:ML] Error in /process-pitch-deck: %s", e, exc_info=True)
        if callback_url:
            asyncio.create_task(_post_callback(callback_url,
                                {"status": "failed", "error_message": str(e)},
                                callback_secret or ""))
        raise HTTPException(500, detail=str(e))
