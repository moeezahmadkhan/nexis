import os
import io
import gc
import json
import fitz
from typing import Iterable, List
from utils import _image_to_base64
from ml_service import MLService
from constants import SCORING_MODEL, SECTOR_MODEL, SUMMARY_MODEL, EXTRACT_MODEL
from prompts import STRUCTURE_EXTRACTION_PROMPT, VALUE_EXTRACTION_PROMPT, SECTOR_CLASSIFICATION_PROMPT,SECTOR_VALIDATION_PROMPT,STARTUP_SUMMARY_PROMPT,TEAM_EXTRACTION_PROMPT,STRUCTURE_AND_TAG_PROMPT
from logger import get_logger
from processor import DocumentProcessor
from post_extraction_processing import *
from web_enrich import enrich_company_info_with_web
import time
import traceback
from helpers import TEAM_KEYWORDS,EXEC_ROLE_HINTS,_looks_like_team_text,_interleave_indices
from progress import post_progress, overall_percent
import uuid
import asyncio, httpx
from typing import Any, List, Tuple, Optional, Callable, Dict


logger = get_logger("processor")
# Model ids come from constants.py so every one is env-overridable, which
# a gateway needs: OpenRouter namespaces them as "openai/gpt-4o-mini".
ml_service = MLService(SCORING_MODEL)
EXTRACTION_MODEL = SCORING_MODEL
PARSING_MODEL = EXTRACT_MODEL

proc = DocumentProcessor()

# ---------- helpers: streaming + batching ----------

def iter_pdf_images(pdf_bytes: bytes, scale: float = 1.25):
    """
    Yield PIL Images for each page WITHOUT keeping all pages in memory.
    scale 1.25 ≈ 90dpi; raise if needed (1.5 =~ 108dpi).
    """
    logger.info("Streaming PDF pages to images...")
    doc = fitz.open(stream=pdf_bytes, filetype="pdf")
    try:
        mat = fitz.Matrix(scale, scale)
        for page in doc:
            pix = page.get_pixmap(matrix=mat, alpha=False)
            # convert directly to PIL without storing intermediates
            from PIL import Image
            img = Image.frombytes("RGB", (pix.width, pix.height), pix.samples)
            yield img
            # drop refs ASAP
            del img, pix
            gc.collect()
    finally:
        doc.close()


def batched(iterable: Iterable, size: int):
    batch: List = []
    for item in iterable:
        batch.append(item)
        if len(batch) == size:
            yield batch
            batch.clear()
            gc.collect()
    if batch:
        yield batch

def count_pages_pdf(pdf_bytes: bytes) -> int:
    """Return number of pages in a PDF byte buffer."""
    doc = fitz.open(stream=pdf_bytes, filetype="pdf")
    try:
        return len(doc)
    finally:
        doc.close()

async def _gather_batches_concurrent(
    image_iter,
    total_pages: int,
    on_fraction: Optional[Callable[[float, Dict], None]] = None,
) -> str:
    """
    1) Build batches of 3 images from the sequential iterator.
    2) Fire concurrent LLM calls (bounded by _llm_sem inside _call_llm_for_batch_async).
    3) As each finishes, update progress and keep final text in-order by batch_id.
    """
    full_text_parts: Dict[int, str] = {}
    tasks: List[asyncio.Task] = []

    batch_id = 0
    batch: List[Any] = []

    async def submit(bid: int, batch_imgs: List[Any], b_len: int):
        try:
            text = await _call_llm_for_batch_async(batch_imgs)
            return bid, b_len, (text or "")
        except Exception as e:
            logger.error(f"[extract_full_text_streaming] batch {bid} hard-failed: {e}", exc_info=True)
            return bid, b_len, ""  # swallow to keep the run alive


    # Build tasks (rendering stays sequential, LLM calls go concurrent)
    for img in image_iter:
        batch.append(img)
        if len(batch) == 3:
            b_len = 3
            t = asyncio.create_task(submit(batch_id, batch, b_len))
            tasks.append(t)
            logger.info(f"[extract_full_text_streaming] queued batch #{batch_id} (size={b_len})")
            batch = []
            batch_id += 1

    if batch:
        b_len = len(batch)
        t = asyncio.create_task(submit(batch_id, batch, b_len))
        tasks.append(t)
        logger.info(f"[extract_full_text_streaming] queued final batch #{batch_id} (size={b_len})")

    logger.info(f"[extract_full_text_streaming] {len(tasks)} batches queued")

    # As tasks complete (out of order), collect results and post progress
    pages_done = 0
    for t in asyncio.as_completed(tasks):
        try:
            bid, b_len, text_piece = await t
        except Exception as e:
            logger.error(f"[extract_full_text_streaming] batch task failed: {e}", exc_info=True)
            raise

        full_text_parts[bid] = text_piece
        pages_done += b_len

        if total_pages and on_fraction and total_pages > 0:
            frac = min(1.0, pages_done / total_pages)
            try:
                await on_fraction(frac, {"pages_done": pages_done, "total_pages": total_pages})
            except Exception as pe:
                logger.warning(f"[extract_full_text_streaming] on_fraction error: {pe}", exc_info=True)

    # Reassemble in order of batch_id
    return "\n\n".join(full_text_parts[i] for i in sorted(full_text_parts.keys()))

async def extract_full_text_streaming(
    file_bytes: bytes,
    filename: str,
    *,
    on_fraction: Optional[callable] = None,   # async (frac: float, meta: dict) -> None
) -> str:
    t0 = time.time()
    ext = os.path.splitext(filename)[1].lower()
    tmp_path = f"/tmp/extract_{uuid.uuid4()}{ext}"
    logger.info(f"[extract_full_text_streaming] START filename={filename!r} ext={ext!r}")

    # 0) materialize (for PPT/PPTX)
    try:
        with open(tmp_path, "wb") as f:
            f.write(file_bytes)
        logger.info(f"[extract_full_text_streaming] wrote temp file -> {tmp_path}")
    except Exception as e:
        logger.error(f"[extract_full_text_streaming] failed writing temp file: {e}", exc_info=True)
        raise

    # 1) choose iterator + count pages/slides
    try:
        if ext == ".pdf":
            total_pages = count_pages_pdf(file_bytes)
            image_iter = iter_pdf_images(file_bytes, scale=1.25)
            logger.info(f"[extract_full_text_streaming] PDF detected; total_pages={total_pages}")
        else:
            try:
                total_pages = proc.count_slides(tmp_path)  # your implementation (fast path)
                logger.info(f"[extract_full_text_streaming] PPT/PPTX fast count_slides -> {total_pages}")
            except Exception as e:
                logger.warning(f"[extract_full_text_streaming] count_slides failed ({e}); using fallback")
                try:
                    from pptx import Presentation
                    prs = Presentation(tmp_path)
                    total_pages = len(prs.slides)
                    logger.info(f"[extract_full_text_streaming] fallback slide count -> {total_pages}")
                except Exception as e2:
                    total_pages = 0
                    logger.warning(f"[extract_full_text_streaming] fallback slide count failed ({e2}); total_pages=0")

            # generator that logs each slide->image conversion start
            def _ppt_image_gen():
                idx = 0
                for img in proc.ppt_to_images(tmp_path):
                    idx += 1
                    logger.debug(f"[extract_full_text_streaming] generated slide image #{idx}")
                    yield img
            image_iter = _ppt_image_gen()
    except Exception as e:
        logger.error(f"[extract_full_text_streaming] iterator init failed: {e}", exc_info=True)
        raise

    logger.info("[extract_full_text_streaming] ENTER concurrent gather")

    try:
        # 2) Concurrently process batches and stream progress as they finish
        full_text = await _gather_batches_concurrent(
            image_iter=image_iter,
            total_pages=total_pages,
            on_fraction=on_fraction,
        )

        logger.info(f"[extract_full_text_streaming] DONE concurrent gather; elapsed={(time.time()-t0):.2f}s")
        return full_text

    except Exception as e:
        logger.error(f"[extract_full_text_streaming] ERROR in concurrent gather: {e}", exc_info=True)
        raise

    finally:
        try:
            os.remove(tmp_path)
            logger.debug(f"[extract_full_text_streaming] cleaned temp {tmp_path}")
        except FileNotFoundError:
            pass
        except Exception as e:
            logger.warning(f"[extract_full_text_streaming] temp cleanup failed: {e}")
        gc.collect()

def classify_sector(pitch_deck_text: str, sectors_context: str):
    logger.info("Performing Sector Classification...")
    prompt = SECTOR_CLASSIFICATION_PROMPT.format(
        sectors=sectors_context, pitch_deck=pitch_deck_text)

    messages = [{"role": "system", "content": "\n\nYou must return a valid JSON object. The word 'json' appears here to satisfy OpenAI’s requirement." + prompt}]

    try:
        resp, meta = ml_service.call_llm(
            messages=messages,
            response_format="json_object",
            call_type="sector_classification",
            max_tokens=1000,
            model=SECTOR_MODEL
        )
    except Exception as e:
        logger.error(f"[sector_classification] LLM call failed: {e}")
        raise RuntimeError(f"sector_classification failed: {e}") from e

    if resp is None:
        raise RuntimeError("sector_classification returned no content (resp=None)")

    try:
        obj = json.loads(resp)
    except Exception as e:
        logger.error(f"[sector_classification] JSON parse error: {e}; content head: {resp}")
        raise RuntimeError(f"sector_classification JSON decode failed: {e}") from e
    
    cls = obj.get("classification") or {}
    tags = cls.get("tags") or []
    if not isinstance(tags, list):
        tags = [str(tags)]

    sub = cls.get("sub_sector")
    sub_val = None
    if isinstance(sub, dict):
        sub_val = sub.get("value")
    elif isinstance(sub, str):
        sub_val = sub

    if isinstance(sub_val, str) and sub_val.strip():
        # optional dedupe (case-insensitive); remove if you truly want no checks
        sval = sub_val.strip()
        if not any(t.lower() == sval.lower() for t in tags):
            tags.append(sval)

    cls["tags"] = tags
    cls.pop("sub_sector", None)  # remove entirely
    return cls, meta

def _format_sectors_block(sectors: List[Dict[str, str]]) -> str:
    # pretty but compact list for the prompt
    lines = []
    for s in sectors:
        lines.append(f"- {s.get('name','')} | denorm: {s.get('denormalized_name','')}")
    return "\n".join(lines) if lines else "(none)"

def validate_sector_name(proposed_name: str, sectors: List[Dict[str, str]]) -> Tuple[Dict, Dict]:
    """
    Returns (result, meta) where result matches:
      {
        "decision": "map_existing" | "create_suggestion" | "reject",
        "matched_sector_denorm": str | None,
        "confidence": float,
        "reason": str,
        "candidates": [{denorm, name, score}]   # optional
      }
    meta is the transport metadata from ml_service.call_llm
    """
    logger.info("[validate_sector_name] validating proposed sector")
    sectors_block = _format_sectors_block(sectors)

    prompt = SECTOR_VALIDATION_PROMPT.format(
        sectors_block=sectors_block,
        proposed_name=proposed_name or "(empty)"
    )

    messages = [{
        "role": "system",
        "content": "You must return a valid JSON object. The word 'json' appears here only to satisfy the LLM guardrails.\n\n" + prompt
    }]

    print("MESSAGES: ",messages)
    
    try:
        resp, meta = ml_service.call_llm(
            messages=messages,
            response_format="json_object",
            call_type="sector_validate",
            max_tokens=400,
            model=SECTOR_MODEL,
        )
        print("RESPONSE: ",resp)
    except Exception as e:
        logger.error(f"[validate_sector_name] LLM call failed: {e}")
        raise RuntimeError(f"validate_sector_name failed: {e}") from e

    if not resp:
        raise RuntimeError("validate_sector_name returned no content")

    try:
        obj = json.loads(resp)
    except Exception as e:
        logger.error(f"[validate_sector_name] JSON parse error: {e}; content head: {resp[:200]}")
        raise RuntimeError(f"validate_sector_name JSON decode failed: {e}") from e

    # sanitize result
    decision = obj.get("decision")
    matched = obj.get("matched_sector_denorm")
    confidence = obj.get("confidence")
    reason = obj.get("reason")
    candidates = obj.get("candidates") or []

    if decision not in ("map_existing", "create_suggestion", "reject"):
        decision = "create_suggestion"
    if not isinstance(matched, (str, type(None))):
        matched = None
    try:
        confidence = float(confidence)
    except Exception:
        confidence = 0.5
    if not isinstance(reason, str):
        reason = ""

    # optional: clamp confidence
    confidence = max(0.0, min(1.0, confidence))

    result = {
        "decision": decision,
        "matched_sector_denorm": matched,
        "confidence": confidence,
        "reason": reason,
        "candidates": candidates[:3] if isinstance(candidates, list) else [],
    }
    return result, meta


async def generate_startup_summary_async(full_text: str, verified_json: Any) -> Dict[str, Any]:
    """
    Async single-call summarizer. Returns:
      { "summary": { business, unit_economics, market, traction, defensibility, team, signals } }
    Mirrors generate_startup_summary but uses ml_service.call_llm_async.
    """
    MAX_CHARS = 120_000
    text_for_llm = (
        full_text[-MAX_CHARS:] if isinstance(full_text, str) and len(full_text) > MAX_CHARS
        else (full_text or "")
    )
    try:
        vj_str = json.dumps(verified_json, ensure_ascii=False, separators=(",", ":"), default=str)
    except Exception:
        vj_str = str(verified_json)

    sys_content = (
        STARTUP_SUMMARY_PROMPT
        .replace("{{pitch_deck_text}}", text_for_llm)
        .replace("{{verified_json}}", vj_str)
    )
    messages = [{"role": "system", "content": sys_content}]

    # Optional: reuse the same concurrency limiter
    async with _llm_sem:
        resp, _meta = await ml_service.call_llm_async(
            messages=messages,
            response_format="json_object",
            call_type="startup_summary_async",
            max_tokens=2000,
            model=SUMMARY_MODEL,
        )

    if resp is None:
        raise RuntimeError("startup_summary returned no content (resp=None)")

    try:
        raw = json.loads(resp)
    except Exception as e:
        logger.error(f"[startup_summary] JSON parse error: {e}; content head: {resp[:200]}")
        raise RuntimeError(f"startup_summary JSON decode failed: {e}") from e

    required = ["business", "unit_economics", "market", "traction", "defensibility", "team", "signals"]
    summary_in = raw.get("summary", {}) if isinstance(raw, dict) else {}
    out = {}
    for k in required:
        v = summary_in.get(k)
        out[k] = v.strip() if isinstance(v, str) and v.strip() else "Not mentioned."

    return {"summary": out}


def extract_values(full_text):
    MAX_CHARS = 120_000
    text_for_llm = full_text[-MAX_CHARS:] if len(full_text) > MAX_CHARS else full_text

    msgs = [
        {"role": "system", "content": VALUE_EXTRACTION_PROMPT},
        {"role": "user", "content": f"Please provide the output in JSON format as specified: {text_for_llm}"}
    ]
    try:
        resp, meta = ml_service.call_llm(
            messages=msgs,
            response_format="json_object",
            call_type="value_extraction",
            max_tokens=12000,
            model=EXTRACTION_MODEL
        )
    except Exception as e:
        # Preserve upstream cause; tell the orchestrator we failed cleanly
        logger.error(f"[value_extraction] LLM call failed: {e}")
        raise RuntimeError(f"value_extraction failed: {e}") from e

    if resp is None:
        # Should not happen because call_llm now raises, but keep a guard.
        raise RuntimeError("value_extraction returned no content (resp=None)")

    try:
        return json.loads(resp), meta
    except Exception as e:
        logger.error(f"[value_extraction] JSON parse error: {e}; content head: {resp}")
        raise RuntimeError(f"value_extraction JSON decode failed: {e}, tokens: {ml_service.count_tokens(resp)}") from e


# ---------- orchestrate: process 3 images at a time ----------

async def orchestrate_gate_aware(
    *,
    file_bytes: bytes,
    filename: str,
    sectors_context: Optional[str],
    progress_url: Optional[str],
    progress_secret: Optional[str],
    full_text_in: Optional[str] = None,
    parsed_json_in: Optional[dict] = None,
) -> Tuple[dict, str]:

    # 1) Extract text (or skip)
    if full_text_in and full_text_in.strip():
        full_text = full_text_in
        await post_progress(progress_url, progress_secret,
                            percent=overall_percent("extract_text", 1.0),
                            stage="extract_text", meta={"skipped": True})
    else:
        async def on_fraction(frac: float, meta: dict):
            await post_progress(progress_url, progress_secret,
                                percent=overall_percent("extract_text", frac),
                                stage="extract_text", meta=meta)

        full_text = await extract_full_text_streaming(file_bytes, filename, on_fraction=on_fraction)

    # 2) Values + 3) Classification (or skip if JSON provided)
    if parsed_json_in is not None:
        output = parsed_json_in
        await post_progress(progress_url, progress_secret,
                            percent=overall_percent("extract_values", 1.0),
                            stage="extract_values", meta={"skipped": True})
        await post_progress(progress_url, progress_secret,
                            percent=overall_percent("classify", 1.0),
                            stage="classify", meta={"skipped": True})
    else:
        out_values, _ = extract_values(full_text)
        await post_progress(progress_url, progress_secret,
                            percent=overall_percent("extract_values", 1.0),
                            stage="extract_values")

        sector_cls, _ = classify_sector(full_text, sectors_context or "")
        out_values["classification"] = sector_cls
        output = out_values

        await post_progress(progress_url, progress_secret,
                            percent=overall_percent("classify", 1.0),
                            stage="classify")

    # 4) Postprocess / web-enrich
    try:
        si = output.setdefault("startup_info", {})
        ci = si.setdefault("company_info", {})
        web_updates = enrich_company_info_with_web(ci)
        for key, node in web_updates.items():
            if key not in ci or not isinstance(ci[key], dict) or not ci[key].get("value"):
                ci[key] = node
    except Exception as e:
        logger.warning(f"[web_enrich] Skipped (non-fatal): {e}")

    cleaned = clean_ml_output(output)

    await post_progress(progress_url, progress_secret,
                        percent=overall_percent("postprocess", 1.0),
                        stage="postprocess")

    return cleaned, full_text




CONCURRENCY = int(os.getenv("LLM_CONCURRENCY", "4"))
_llm_sem = asyncio.Semaphore(CONCURRENCY)

async def _call_llm_for_batch_async(batch_images: List[Any]) -> str:
    # Build the payload once
    content_images = []
    try:
        for img in batch_images:
            content_images.append({
                "type": "image_url",
                "image_url": {"url": f"data:image/jpeg;base64,{_image_to_base64(img)}"}
            })
    finally:
        batch_images.clear()
        gc.collect()

    msgs = [
        {"role": "system", "content": STRUCTURE_EXTRACTION_PROMPT},
        {"role": "user", "content": [{"type": "text", "text": "Here are the slides:"}] + content_images},
    ]

    async def _one_call():
        async with _llm_sem:
            async with httpx.AsyncClient(timeout=120) as client:
                return await ml_service.call_llm_async(
                    messages=msgs,
                    response_format="text",
                    call_type="llm_extract_batch_async",
                    max_tokens=8000,
                    model=PARSING_MODEL,
                    client=client,
                    max_retries=10,          # ensure the client also retries
                    backoff_start=10.0,
                    backoff_cap=120.0,
                )

    # Extra guard: our own outer retry so a transient in the wrapper never kills the batch.
    attempts = 10
    delay = 10.0
    cap = 120.0

    for attempt in range(1, attempts + 1):
        try:
            result = await _one_call()

            # Validate shape
            if not isinstance(result, (tuple, list)) or len(result) != 2:
                raise RuntimeError(f"invalid result shape: {type(result).__name__}")

            resp, _meta = result
            if not isinstance(resp, str) or not resp.strip():
                raise RuntimeError("empty response text")

            return resp.strip()

        except Exception as e:
            if attempt == attempts:
                # Final fail: do NOT raise—log and return empty chunk so the pipeline continues
                logger.error(f"[llm_extract_batch_async] failed after {attempts} attempts: {e}", exc_info=True)
                return ""
            logger.warning(f"[llm_extract_batch_async] attempt {attempt}/{attempts} failed: {e}; backoff {delay:.1f}s")
            await asyncio.sleep(delay)
            delay = min(delay * 1.5, cap)