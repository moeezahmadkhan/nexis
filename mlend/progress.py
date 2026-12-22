# progress.py
from __future__ import annotations
from typing import Optional, Dict
import httpx, asyncio, json, time
from constants import ML_CALLBACK_SECRET
from logger import get_logger

log = get_logger("progress")

STAGE_WEIGHTS = {
    "extract_text": 0.40,
    "extract_values": 0.30,
    "classify":      0.20,
    "postprocess":   0.10,
}

def overall_percent(stage_key: str, stage_fraction: float) -> int:
    done_before = 0.0
    for k, w in STAGE_WEIGHTS.items():
        if k == stage_key:
            break
        done_before += w
    pct = (done_before + STAGE_WEIGHTS.get(stage_key, 0.0) * max(0.0, min(1.0, stage_fraction))) * 100.0
    return int(round(pct))

async def post_progress(
    progress_url: Optional[str],
    secret: Optional[str],
    *,
    percent: int,
    stage: str,
    meta: Optional[Dict] = None,
    status: Optional[str] = None,
    parsed_data_json: Optional[Dict] = None,
    full_text: Optional[str] = None,
    retries: int = 3,
    backoff_base: float = 0.75,
    # NOTE: set to False only if you’re calling a dev box with self-signed certs
    verify_tls: bool = True,
) -> None:
    if not progress_url:
        log.warning("[Parse] [Parse:Progress] skipped: empty progress_url")
        return

    payload = {
        "percent": max(0, min(100, int(percent))),
        "stage": stage,
        "meta": meta or {},
        "status": status or "processing",
    }
    if parsed_data_json is not None:
        payload["parsed_data_json"] = parsed_data_json
    if full_text is not None:
        payload["full_text"] = full_text
    headers = {"x-ml-secret": (secret or ML_CALLBACK_SECRET)}

    log.info("[Parse] [Parse:Progress] POST %s stage=%s percent=%s", progress_url, stage, percent)

    for attempt in range(1, retries + 1):
        try:
            async with httpx.AsyncClient(timeout=15, verify=verify_tls) as client:
                resp = await client.post(progress_url, json=payload, headers=headers)
                # Log non-2xx clearly
                if resp.status_code >= 400:
                    log.error("[Parse] [Parse:Progress] HTTP %s POST %s text=%s", resp.status_code, progress_url, resp.text[:300])
                    resp.raise_for_status()
                else:
                    log.info("[Parse] [Parse:Progress] OK %s POST %s", resp.status_code, progress_url)
                return
        except Exception as e:
            log.error("[Parse] [Parse:Progress] attempt %s/%s failed: %s", attempt, retries, e)
            if attempt == retries:
                log.critical("[Parse] [Parse:Progress] giving up POST %s", progress_url)
                return
            await asyncio.sleep(backoff_base * attempt)
