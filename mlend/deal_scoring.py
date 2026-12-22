# deal_scoring.py
import json
from openai import OpenAI
from constants import *
from typing import Dict, Any, Optional, Tuple, List
# from main import ml_service # Avoid circular import if possible, but keep if it works
# It seems `main` imports `deal_scoring`, so this might be a circular import in the original code.
# The original code had `from main import ml_service`.
from main import ml_service 
from prompts import (
    DEAL_QA_GATHER_PROMPT, 
    DEAL_SUBSCORE_PROMPT, 
    DEAL_EXPLANATION_PROMPT, 
    DEAL_WEB_BRIEF_PROMPT_A, 
    DEAL_WEB_BRIEF_PROMPT_B,
    INVESTOR_READINESS_PROMPT,
    PEER_MATCHING_PROMPT
)

client = OpenAI(api_key=OPENAI_API_KEY)

# Expanded Scoring Weights
# Total: 100%
# Core Business (75%):
#   - Traction: 11%
#   - Business: 10.5%
#   - Market: 10%
#   - Team: 10%
#   - Unit Econ: 10%
#   - Defensibility: 10%
#   - Signals: 7.5%
#   - Valuation: 6%
# Structural & Context (25%):
#   - Peer Matching: 9%
#   - Investor Readiness: 8%
#   - Completeness: 8%

DEFAULT_WEIGHTS = {
    # Core
    "traction": 0.11,
    "business": 0.105,
    "market": 0.10,
    "team": 0.10,
    "unit_economics": 0.10,
    "defensibility": 0.10,
    "signals": 0.075,
    "valuation": 0.06,
    # Structural
    "peer_matching": 0.09,
    "investor_readiness": 0.08,
    "completeness": 0.08
}


def build_external_context_text(startup_name: str,
                                website: Optional[str] = None,
                                description: str = ""):
    """
    Stage-0: Produce two narrative briefs (A and B) with inline citations and a Sources list.
    Returns: (external_context_text, meta)
    """

    # Call your preferred web-enabled model twice with the two prompts.
    # (Use the same mechanism you already use for web-enabled calls elsewhere.)
    a_prompt = DEAL_WEB_BRIEF_PROMPT_A \
        .replace("{{startup_name}}", startup_name) \
        .replace("{{website}}", website or "unknown") \
        .replace("{{description}}", description or "")

    b_prompt = DEAL_WEB_BRIEF_PROMPT_B \
        .replace("{{startup_name}}", startup_name) \
        .replace("{{website}}", website or "unknown") \
        .replace("{{description}}", description or "")

    # If you prefer: swap to your Responses API with web tool. Here I reuse ml_service for simplicity.
    brief_a, meta_a = ml_service.call_llm(
        messages=[{"role": "system", "content": a_prompt}],
        response_format="text",
        call_type="stage0_external_context_brief_a",
        max_tokens=1500,
        model="gpt-4.1"  # or whichever web-enabled model you want here
    )

    brief_b, meta_b = ml_service.call_llm(
        messages=[{"role": "system", "content": b_prompt}],
        response_format="text",
        call_type="stage0_external_context_brief_b",
        max_tokens=1500,
        model="gpt-4.1"
    )

    # Concatenate with a clear divider (no JSON)
    external_text = (brief_a or "").strip() + \
        "\n\n---\n\n" + (brief_b or "").strip()

    meta = {
        "stage0_web_calls": 2,
        "models": ["gpt-4.1", "gpt-4.1"],
        "startup_name": startup_name,
        "website": website or None
    }
    return external_text, meta

# ---------- Stage 1: Gather (with optional web search tool) ----------


def _repair_to_answers_json(raw_text: str) -> Dict[str, Any]:
    """
    If the web-search response isn't strict JSON, do a one-shot repair to the required schema.
    """
    repair = client.chat.completions.create(
        model="gpt-4o-mini",
        temperature=0,
        response_format={"type": "json_object"},
        messages=[
            {"role": "system", "content":
             'Return only valid JSON with shape {"answers": {"<category_key>": [{"question":"...","answer":"...","sources":["..."]}]}}.'},
            {"role": "user", "content": raw_text}
        ],
    )
    txt = repair.choices[0].message.content or "{}"
    return json.loads(txt)


# ---------- Stage 1: Gather (web search preview) ----------
def run_qa_gather(pitch_deck_text: str,
                  verified_json: Dict[str, Any],
                  external_text: str) -> Tuple[Dict[str, Any], Dict[str, Any]]:
    """
    Produce answers only (and sources), per category question.
    Uses OpenAI Responses API with web_search_preview tool (no ml_service tool helper required).
    """
    print("Running Stage-1 (Gather)...")
    prompt = DEAL_QA_GATHER_PROMPT.replace("{{pitch_deck_text}}", pitch_deck_text)\
                                  .replace("{{verified_json}}", json.dumps(verified_json, ensure_ascii=False))\
                                  .replace("{{external_context}}", external_text)

    # No web tool: fall back to a plain LLM call through your ml_service
    raw, meta = ml_service.call_llm(
        messages=[{"role": "system", "content": prompt}],
        response_format="json_object",
        call_type="deal_scoring_stage1_gather_no_web",
        max_tokens=16000,
        model="gpt-4o-mini"
    )
    if raw is None:
        raise RuntimeError("stage1.gather (no web) returned no content")

    try:
        data = json.loads(raw)
    except Exception:
        data = _repair_to_answers_json(raw)

    # Normalize shape & enforce schema
    data.setdefault("answers", {})
    for k, arr in list(data["answers"].items()):
        fixed = []
        for item in (arr or []):
            q = (item.get("question") or "").strip()
            a = (item.get("answer") or "").strip() or "unknown"
            src = item.get("sources") or []
            if not isinstance(src, list):
                src = []
            fixed.append({
                "question": q,
                "answer": a,
                "sources": [s for s in src if isinstance(s, str)][:3]
            })
        data["answers"][k] = fixed

    # meta is optional; keep a minimal placeholder for consistency
    meta = {"model": QA_MODEL}
    return data, meta
# ---------- Stage 2: Subscore (answers -> per-question scores) ----------


def run_subscore_stage(qa_results: Dict[str, Any]) -> Tuple[Dict[str, Any], Dict[str, Any]]:
    """
    Input: Stage-1 answers only.
    Output: { "scores": { category_key: [ {question, label, value} ] } }
    """
    print("Running Stage-2 (Subscore)...")
    payload = {"answers": qa_results.get("answers", {})}
    prompt = DEAL_SUBSCORE_PROMPT.replace(
        "{{qa_results}}", json.dumps(payload, ensure_ascii=False))

    messages = [{"role": "system", "content": prompt}]
    resp, meta = ml_service.call_llm(
        messages=messages,
        response_format="json_object",
        call_type="deal_scoring_stage2_subscore",
        max_tokens=4000,
        model=SCORING_MODEL
    )
    if resp is None:
        raise RuntimeError("stage2.subscore returned no content")

    try:
        scores = json.loads(resp)
        scores.setdefault("scores", {})
        return scores, meta
    except Exception as e:
        head = resp[:300] if isinstance(resp, str) else str(resp)[:300]
        raise RuntimeError(
            f"stage2.subscore JSON decode failed: {e}; head: {head}") from e

# ---------- Stage 3: Programmatic category scores ----------


def compute_category_scores(qa_results: Dict[str, Any],
                            subscores: Dict[str, Any]) -> Dict[str, Any]:
    """
    Deterministically compute per-category scores + math details.
    """
    print("Running Stage-3 (Programmatic Category Scores)...")
    answers = qa_results.get("answers", {})
    subs = subscores.get("scores", {})
    out = {"by_category": []}

    ORDER = [
        ("business", "Business"),
        ("market", "Market"),
        ("team", "Team"),
        ("traction", "Traction"),
        ("unit_economics", "Unit Economics"),
        ("defensibility", "Defensibility"),
        ("signals", "Signals"),
        ("valuation", "Valuation"),
    ]

    COVERAGE_PENALTY_MAX = 20
    HIGH_SCORE_SHAVE = 5
    EVIDENCE_CAP_WEAK = 65
    STRONG_BASE_THRESHOLD = 80
    HARD_CAP = 90

    for key, label in ORDER:
        qa_items = answers.get(key, []) or []
        sub_items = subs.get(key, []) or []

        sub_map = {s.get("question"): s for s in sub_items}
        n_total = len(qa_items)
        known_vals: List[int] = []
        aligned_subs = []

        for q in qa_items:
            qtext = q.get("question")
            s = sub_map.get(qtext)
            if s:
                aligned_subs.append(s)
                label_raw = (s.get("label") or "").strip().lower()
                val = int(s.get("value") or 0)
                if label_raw != UNKNOWN_STR:
                    known_vals.append(val)
            else:
                aligned_subs.append(
                    {"question": qtext, "label": "unknown", "value": 0})

        n_known = len(known_vals)
        coverage = (n_known / n_total) if n_total else 0.0

        # Define once; used in math + scoring across both branches
        penalty_points = 0 if n_total == 0 else round(
            (1 - coverage) * COVERAGE_PENALTY_MAX)

        if n_known == 0:
            mean_known = 0.0
            base_points = 0
            # with no known answers, force 0 (penalty is just reported in math)
            category_score = 0
        else:
            mean_known = sum(known_vals) / n_known
            base_points = round(mean_known)
            optimism_shave = HIGH_SCORE_SHAVE if base_points >= STRONG_BASE_THRESHOLD else 0
            category_score = base_points - penalty_points - optimism_shave

            # Thin-evidence cap
            if n_total > 0 and (coverage < 0.40 or n_known < 2):
                category_score = min(category_score, EVIDENCE_CAP_WEAK)

            category_score = max(0, min(HARD_CAP, category_score))

        out["by_category"].append({
            "category_key": key,
            "category_label": label,
            "category_score": int(category_score),
            "qa": qa_items,
            "subs": aligned_subs,
            "math": {
                "n_total": n_total,
                "n_known": n_known,
                "coverage": round(coverage, 4),
                "mean_known": round(mean_known, 2),
                "base_points": base_points,
                "penalty_points": penalty_points
            }
        })

    return out

# ---------- Stage 4: Explanations (reasons + markdown) ----------


def run_explanation_stage(startup_name: str,
                          expl_input: Dict[str, Any]) -> Tuple[Dict[str, Any], Dict[str, Any]]:
    """
    Input: { "startup_name": ..., "by_category": [ {category_key, category_label, category_score, qa[], subs[], math{}} ... ] }
    Output: { "categories": [ {category_key, category_label, reason, rationale_markdown} ... ] }
    """
    print("Running Stage-4 (Explanations)...")
    payload = {
        "startup_name": startup_name or "",
        "by_category": expl_input.get("by_category", [])
    }
    prompt = DEAL_EXPLANATION_PROMPT.replace("{{startup_name}}", json.dumps(startup_name or ""))\
                                    .replace("{{by_category}}", "")  # reserved
    # We pass the real payload as the message content to avoid accidental string template issues
    messages = [{"role": "system", "content": prompt},
                {"role": "user", "content": json.dumps(payload, ensure_ascii=False)}]

    resp, meta = ml_service.call_llm(
        messages=messages,
        response_format="json_object",
        call_type="deal_scoring_stage4_explain",
        max_tokens=8000,
        model=EXPLAIN_MODEL
    )
    if resp is None:
        raise RuntimeError("stage4.explain returned no content")

    try:
        data = json.loads(resp)
        data.setdefault("categories", [])
        return data, meta
    except Exception as e:
        head = resp[:300] if isinstance(resp, str) else str(resp)[:300]
        raise RuntimeError(
            f"stage4.explain JSON decode failed: {e}; head: {head}") from e


# ---------- New Structural Stages (Completeness, Readiness, Peer Matching) ----------

def compute_completeness_score(by_cat_output: Dict[str, Any]) -> int:
    """
    Auto-calc score based on % of questions answered across all core categories.
    """
    total_q = 0
    total_known = 0
    
    for c in by_cat_output.get("by_category", []):
         math = c.get("math", {})
         total_q += math.get("n_total", 0)
         total_known += math.get("n_known", 0)
    
    if total_q == 0:
        return 0
    
    ratio = total_known / total_q
    # Simple linear map: 100% coverage = 100 score (capped at 100)
    score = int(round(ratio * 100))
    return min(100, score)

def run_readiness_stage(pitch_deck_text: str,
                        verified_json: Dict[str, Any]) -> Dict[str, Any]:
    """
    Evaluate professionalism, clarity, realism.
    """
    print("Running Stage-X (Investor Readiness)...")
    
    stage = (
        verified_json.get("startup_info", {})
        .get("company_info", {})
        .get("startup_stage", {})
        .get("value", "Unknown")
    )
    
    prompt = INVESTOR_READINESS_PROMPT.replace("{{pitch_deck_text}}", pitch_deck_text)\
                                      .replace("{{stage}}", str(stage))
                                      
    resp, meta = ml_service.call_llm(
        messages=[{"role": "system", "content": prompt}],
        response_format="json_object",
        call_type="deal_scoring_readiness",
        max_tokens=1000,
        model="gpt-4o" 
    )
    
    if not resp:
        return {"score": 50, "reason": "Analysis failed."}
        
    try:
        return json.loads(resp)
    except:
        return {"score": 50, "reason": "Analysis failed to parse."}

def run_peer_match_stage(startup_name: str,
                         verified_json: Dict[str, Any],
                         external_text: str) -> Dict[str, Any]:
    """
    Simulated peer comparison + Standout Insight popup.
    """
    print("Running Stage-Y (Peer Matching)...")
    
    info = verified_json.get("startup_info", {}).get("company_info", {})
    one_liner = info.get("one_liner", {}).get("value", "")
    
    prompt = PEER_MATCHING_PROMPT.replace("{{startup_name}}", startup_name)\
                                 .replace("{{one_liner}}", one_liner)\
                                 .replace("{{external_context}}", external_text)\
                                 .replace("{{sector}}", "the startup's")\
                                 .replace("{{stage}}", "current")

    resp, meta = ml_service.call_llm(
        messages=[{"role": "system", "content": prompt}],
        response_format="json_object",
        call_type="deal_scoring_peer_match",
        max_tokens=1000,
        model="gpt-4o"
    )
    
    if not resp:
        return {"score": 50, "reason": "Analysis failed.", "standout_insight": ""}

    try:
        return json.loads(resp)
    except:
        return {"score": 50, "reason": "Analysis failed.", "standout_insight": ""}


# ---------- Overall (weighted) ----------


def compute_overall_weighted(by_category: List[Dict[str, Any]],
                             weights: Optional[Dict[str, float]] = None,
                             min_categories_for_overall: int = 3) -> Tuple[Optional[int], str]:
    weights = weights or DEFAULT_WEIGHTS
    present = [(c["category_key"], c["category_score"])
               for c in by_category if isinstance(c.get("category_score"), (int, float))]
    if len(present) < min_categories_for_overall:
        return None, "Insufficient scored categories to compute an overall score."

    # normalize weights across present categories
    filtered = {k: v for k, v in weights.items() if k in {
        p[0] for p in present}}
    if not filtered or sum(filtered.values()) <= 0:
        filtered = {k: 1.0 for k, _ in present}
    s = sum(filtered.values())
    norm = {k: v / s for k, v in filtered.items()}

    overall = 0.0
    for k, v in present:
        overall += norm.get(k, 0.0) * float(v)
    return int(round(overall)), "Overall score is a weighted aggregation of 75% core business and 25% structural readiness."

# ---------- End-to-end orchestrator ----------


def _merge_scores_and_reasons(by_cat: Dict[str, Any],
                              explanations: Dict[str, Any]) -> Dict[str, Any]:
    """
    Merge Stage-3 programmatic category scores with Stage-4 explanations.
    Returns: { "categories": [ {category_key, category_label, score, reason, (optional) rationale_markdown } ] }
    """
    # Map explanations by category_key for quick lookup
    expl_map = {(c.get("category_key") or "").strip(): c
                for c in (explanations.get("categories") or [])}

    out_categories = []
    for c in by_cat.get("by_category", []):
        key = c.get("category_key")
        label = c.get("category_label")
        score = int(c.get("category_score", 0))

        e = expl_map.get(key, {})  # may be {}
        reason = (e.get("reason") or "").strip()
        # Fallback (should be rare) if the model didn't produce a reason:
        if not reason:
            # Minimal, safe fallback using known info
            nk = c.get("math", {}).get("n_known", 0)
            nt = c.get("math", {}).get("n_total", 0)
            reason = (
                f"{label} score reflects {nk}/{nt} known answers and a programmatic score of {score}/100. "
                "Details were insufficient to generate a fuller narrative."
            )

        merged = {
            "category_key": key,
            "category_label": label,
            "score": score,
            "reason": reason
        }
        # If you want the UI to use the detailed appendix later, keep it here too.
        if "rationale_markdown" in e and isinstance(e["rationale_markdown"], str):
            merged["rationale_markdown"] = e["rationale_markdown"]

        out_categories.append(merged)

    return {"categories": out_categories}


def evaluate_pitch_deck(pitch_deck_text: str,
                        verified_json: Dict[str, Any],
                        use_web: bool = False,
                        weights: Optional[Dict[str, float]] = None) -> Dict[str, Any]:
    """
    Stage 1: Gather answers (+sources)
    Stage 2: Subscore per question
    Stage 3: Programmatic category scores (+math)
    Stage 4: Explanations (reasons + markdown)
    Stage 5: Structural & Context scores (Completeness, Readiness, Peer Matching)

    Returns EXACTLY what the backend expects, plus _artifacts for debugging.
    """
    startup_name = (
        verified_json.get("startup_info", {})
        .get("company_info", {})
        .get("startup_name", {})
        .get("value", "")
    )

    website = (
        verified_json.get("startup_info", {})
        .get("company_info", {})
        .get("website", {})
        .get("value", "")
    )

    description = (
        verified_json.get("startup_info", {})
        .get("company_info", {})
        .get("one_liner", {})
        .get("value", "")
    )

    # 0) Build the external research text once (web-enabled)
    external_text, _ = build_external_context_text(
        startup_name=startup_name,
        website=website,
        description=description
    )

    # Stage 1
    qa_results, _m1 = run_qa_gather(
        pitch_deck_text, verified_json, external_text)

    # Stage 2
    sub_scores, _m2 = run_subscore_stage(qa_results)

    # Stage 3
    by_cat = compute_category_scores(qa_results, sub_scores)

    # Stage 4
    explanations, _m4 = run_explanation_stage(startup_name, by_cat)

    # --- Stage 5: Structural & Context ---
    
    # 5a. Completeness
    completeness_score = compute_completeness_score(by_cat)
    by_cat["by_category"].append({
        "category_key": "completeness",
        "category_label": "Completeness",
        "category_score": completeness_score,
        "math": {"note": "Calculated from question coverage"}
    })
    
    # 5b. Investor Readiness
    readiness_res = run_readiness_stage(pitch_deck_text, verified_json)
    by_cat["by_category"].append({
        "category_key": "investor_readiness",
        "category_label": "Investor Readiness",
        "category_score": readiness_res.get("score", 50),
        "reason": readiness_res.get("reason", "Analysis failed.")
    })
    
    # 5c. Peer Matching
    peer_res = run_peer_match_stage(startup_name, verified_json, external_text)
    by_cat["by_category"].append({
        "category_key": "peer_matching",
        "category_label": "Peer Matching",
        "category_score": peer_res.get("score", 50),
        "reason": peer_res.get("reason", "Analysis failed.")
    })
    
    # Add peer explanation to overall explanations if needed, or rely on _merge logic
    # _merge logic below uses `explanations` dict which currently only has S4 outputs.
    # We should inject new reasons into `explanations` so they get merged neatly.
    
    explanations.setdefault("categories", [])
    explanations["categories"].append({
        "category_key": "completeness",
        "category_label": "Completeness",
        "reason": f"Deck covers {completeness_score}% of standard diligence questions."
    })
    explanations["categories"].append({
        "category_key": "investor_readiness",
        "category_label": "Investor Readiness",
        "reason": readiness_res.get("reason", "")
    })
    explanations["categories"].append({
        "category_key": "peer_matching",
        "category_label": "Peer Matching",
        "reason": peer_res.get("reason", "")
    })

    # Merge Stage-3/5 scores with reasons
    scoring_obj = _merge_scores_and_reasons(by_cat, explanations)

    # Overall (weighted) — use provided weights or defaults
    overall_score, overall_comment = compute_overall_weighted(
        by_cat["by_category"], weights=weights or DEFAULT_WEIGHTS
    )

    # --- Final payload (backend-compatible) ---
    result = {
        "qa_results": {  # exactly what backend reads for per-category answers
            "answers": qa_results.get("answers", {})
        },
        # exactly where backend pulls categories[{score, reason, ...}]
        "scoring": scoring_obj,
        "overall": {
            "score": overall_score,
            "comment": overall_comment,
            "standout_insight": peer_res.get("standout_insight", "") # NEW field
        },
        # keep rich internals for debugging/UI
        "_artifacts": {
            "qa": qa_results,
            "subs": sub_scores,
            "category": by_cat,
            "explanations": explanations,
            "readiness": readiness_res,
            "peer_matching": peer_res
        }
    }
    print("Deal Score")
    return result
