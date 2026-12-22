# ---- helpers.py-ish (inline in main.py for convenience) ----
from typing import List, Tuple, Dict, Any
import io, os, json, time
import fitz

TEAM_KEYWORDS = [
    "team", "founders", "founder", "co-founder", "cofounder",
    "leadership", "management", "our team", "core team"
]
EXEC_ROLE_HINTS = [
    "ceo", "cto", "cfo", "coo", "cmo", "cro", "cpo", "cso",
    "chief executive", "chief technology", "chief financial", "chief operating",
    "chief marketing", "chief revenue", "chief product", "chief strategy",
    "president", "vp", "vice president", "managing director"
]

def _looks_like_team_text(text: str) -> bool:
    t = (text or "").lower()
    return any(k in t for k in TEAM_KEYWORDS) or any(h in t for h in EXEC_ROLE_HINTS)

def _interleave_indices(n: int) -> List[int]:
    """
    Returns [1, n, 2, n-1, 3, n-2, ...] for 1-based indexing.
    """
    order = []
    l, r = 1, n
    while l <= r:
        order.append(l)
        if r != l:
            order.append(r)
        l += 1
        r -= 1
    return order

TEAM_EXTRACTION_FROM_TEXT_PROMPT = """
You will receive ONLY the raw text extracted from ONE pitch-deck slide that likely contains Team/Founders info.
Return ONLY a JSON object with:
"team": [
  {
    "first_name":   { "value": "", "confidence": 0, "reason": "" },
    "last_name":    { "value": "", "confidence": 0, "reason": "" },
    "email":        { "value": "", "confidence": 0, "reason": "" },
    "role":         { "value": "", "confidence": 0, "reason": "" },
    "founder":      { "value": "", "confidence": 0, "reason": "" },
    "linkedin_url": { "value": "", "confidence": 0, "reason": "" }
  }
]

TEAM RULES (strict):
- Include people ONLY if the slide explicitly presents a team/founders section OR clearly labels executive roles.
- Normalize role.value to one of: CEO, COO, CMO, CRO, CSO, CTO, CFO, CHRO, CIO, CPO, President, VP, Managing Director.
- If role cannot be normalized, set role.value="" and confidence 0; explain in reason.
- founder.value = true only if "Founder" or "Co-founder" appears; otherwise false.
- Parse emails/LinkedIn only if shown; otherwise leave "" with confidence 0.

Return ONLY valid JSON.
"""
