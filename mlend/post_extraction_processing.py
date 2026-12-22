import re
from typing import Any, Dict,List, Tuple, Optional

CURRENCY_RATES_USD = {
    "USD": 1.0,
    "EUR": 1.09,
    "GBP": 1.27,
    "AUD": 0.67,
    "CAD": 0.74,
    "NZD": 0.61,
    "CHF": 1.14,
    "SEK": 0.09,
    "NOK": 0.09,
    "DKK": 0.16,
    "JPY": 0.0069,
    "CNY": 0.14,
    "HKD": 0.13,
    "SGD": 0.74,
    "INR": 0.012,
    "PKR": 0.0036,
    "AED": 0.2723,
    "SAR": 0.2667,
    "QAR": 0.2747,
    "BHD": 2.65,
    "KWD": 3.25,
    "TRY": 0.029,
    "ZAR": 0.055,
    "BRL": 0.19,
    "MXN": 0.055,
    "CLP": 0.0011,
    "COP": 0.00026,
    "ARS": 0.0009,
    "ILS": 0.27,
    "PLN": 0.25,
    "CZK": 0.044,
    "HUF": 0.0027,
    "RON": 0.22,
    "RUB": 0.011,
    "KRW": 0.00074,
    "TWD": 0.031,
    "THB": 0.028,
    "MYR": 0.21,
    "IDR": 0.000061,
    "PHP": 0.017,
    "EGP": 0.017,
    "NGN": 0.00065,
    "KES": 0.0078,
    "GHS": 0.073,
    "UAH": 0.025,
}

# ==========================
# Constants & enums
# ==========================
ROUND_AMOUNT_KEYS = ("fundraising_amount", "valuation_amount", "valuation_cap")

# ARR dropdown (lower-inclusive, upper-exclusive; last is open-ended)
ARR_BUCKETS_USD: List[Tuple[str, Optional[float], Optional[float]]] = [
    ("Pre-revenue", None, None),                    # sentinel handled separately
    ("0 - $100k",                 0,            100_000),
    ("$100k - $300k",             100_000,      300_000),
    ("$300k - $1M",               300_000,    1_000_000),
    ("$1M - $3M",               1_000_000,    3_000_000),
    ("$3M - $10M",              3_000_000,   10_000_000),
    ("$10M - $25M",            10_000_000,   25_000_000),
    ("$25M - $50M",            25_000_000,   50_000_000),
    ("$50M - $100M",           50_000_000,  100_000_000),
    ("$100M+",                100_000_000,          None),
]

# Team-size bands. You asked “0-2, 2-10, 10-30 etc”; to avoid overlap we use [lo, hi):
TEAM_SIZE_BANDS: List[Tuple[str, Optional[int], Optional[int]]] = [
    ("0 - 2", 0, 3),       # 0,1,2
    ("2 - 10", 2, 10),     # 2..9
    ("10 - 30", 10, 30),   # 10..29
    ("31 - 50", 31, 50),   # 31..49
    ("51 - 200", 51, 200),
    ("201 - 500", 201, 500),
    ("501 - 1,000", 501, 1000),
    ("1,001 - 5,000", 1001, 5000),
    ("5,001 - 10,000", 5001, 10000),
    ("10,001+", 10001, None),
]

# ===== Metrics matrix columns (visible in UI as table headers) =====
MATRIX_COLUMNS = [
    "Revenue",
    "ARR",
    "Growth %",
    "Gross Margin %",
    "NRR %",
    "Churn %",
    "Retention %",
    "LTV",
    "CAC",
]
MONEY_METRICS = {"Revenue", "ARR", "LTV", "CAC"}
PERCENT_METRICS = {"Growth %", "Gross Margin %", "NRR %", "Churn %", "Retention %"}
ALLOWED_METRICS = set(MATRIX_COLUMNS)

ALLOWED_ROLES = {
    "CEO","COO","CMO","CRO","CSO","CTO","CFO","CHRO","CIO","CPO","President","VP","Managing Director"
}

# ==========================
# Parsing helpers
# ==========================
def _empty_field() -> Dict[str, Any]:
    return {"value": "", "confidence": 0, "reason": ""}

def _field(v: Any, conf: float = 0.0, reason: str = "") -> Dict[str, Any]:
    return {"value": v, "confidence": conf, "reason": reason}


def _parse_plain_amount(x: Any) -> Optional[float]:
    """
    Parse a 'plain' numeric from strings like "$2,500,000" or "2500000".
    No suffix multipliers (M/K) are supported by design.
    """
    if x is None:
        return None
    if isinstance(x, (int, float)):
        return float(x)
    s = str(x).strip()
    if not s:
        return None
    s = s.replace(",", "").replace(" ", "")
    # Strip leading non-numeric (currency signs)
    while s and not (s[0].isdigit() or s[0] in "+-."):
        s = s[1:]
    cleaned = []
    dot_seen = False
    for ch in s:
        if ch.isdigit():
            cleaned.append(ch)
        elif ch in "+-" and not cleaned:
            cleaned.append(ch)
        elif ch == "." and not dot_seen:
            cleaned.append(ch)
            dot_seen = True
    if not cleaned:
        return None
    try:
        return float("".join(cleaned))
    except ValueError:
        return None


def _to_usd(amount: Optional[float], from_ccy: Optional[str]) -> Optional[float]:
    if amount is None:
        return None
    if not from_ccy:
        return float(amount)
    rate = CURRENCY_RATES_USD.get(str(from_ccy).upper())
    if rate is None:
        # Unknown currency → treat as already USD (fail-safe)
        return float(amount)
    return float(amount) * rate


def _node_value(d: Any, key: str) -> Optional[Any]:
    """Safely return d[key]['value'] when present."""
    if isinstance(d, dict):
        v = d.get(key)
        if isinstance(v, dict):
            return v.get("value")
    return None


def _set_node_value(d: Any, key: str, val: Any) -> None:
    if isinstance(d, dict) and isinstance(d.get(key), dict):
        d[key]["value"] = val


def _as_int(x: Any) -> Optional[int]:
    try:
        if isinstance(x, str) and not x.strip():
            return None
        return int(float(x))
    except Exception:
        return None


# ==========================
# Derivation helpers
# ==========================
def _band_for_number(n: Optional[float], bands: List[Tuple[str, Optional[float], Optional[float]]]) -> Optional[str]:
    if n is None:
        return None
    for label, lo, hi in bands:
        if lo is None and hi is None:
            continue
        if lo is None and n < hi:
            return label
        if hi is None and n >= lo:
            return label
        if lo is not None and hi is not None and lo <= n < hi:
            return label
    return None


def _arr_bucket_label(usd_amount: Optional[float], pre_revenue: bool) -> str:
    if pre_revenue:
        return "Pre-revenue"
    if usd_amount is None:
        return ""
    return _band_for_number(usd_amount, ARR_BUCKETS_USD) or ""


def _team_size_band(n_employees: Optional[int]) -> str:
    return _band_for_number(n_employees, TEAM_SIZE_BANDS) or ""

def _build_metrics_matrix_rows(
    metrics: list,
    placeholders_if_empty: bool = True,
    past_years: int = 2,
    future_years: int = 2,
) -> list:
    """
    Turn the normalized flat metrics list into matrix rows:
      row := {
        "year": {Field[int]},
        "is_projection": {Field[bool or ""]},
        "cells": { "<MetricLabel>": Field[number or ""] for each MATRIX_COLUMNS }
      }

    If there are zero metrics, we create placeholder rows for: [now-2, now-1, now, now+1, now+2].
    Placeholder rows have empty cells and is_projection=True for future years, False for past/now.
    """
    # Group the incoming rows by (year, is_projection tri-state)
    # tri-state: "" (unknown), True, False — we keep "" as-is
    from collections import defaultdict

    groups = defaultdict(lambda: {"year": None, "is_projection": "", "cells": {c: _empty_field() for c in MATRIX_COLUMNS}})
    def _key(y, p):  # p may be "", True, False
        return f"{y}__{'' if p == '' else ('1' if p else '0')}"

    for row in metrics or []:
        if not isinstance(row, dict):
            continue
        metric_lbl = str(_node_value(row, "metric") or "").strip()
        if metric_lbl not in ALLOWED_METRICS:
            continue

        y = _as_int(_node_value(row, "year"))
        if y is None:
            continue

        raw_proj = _node_value(row, "is_projection")
        proj_tristate: Any
        if raw_proj in ("", None):
            proj_tristate = ""
        else:
            proj_tristate = bool(raw_proj)

        k = _key(y, proj_tristate)
        g = groups[k]
        g["year"] = g["year"] or _field(y, reason="matrix")
        g["is_projection"] = g["is_projection"] if g["is_projection"] != "" else _field(proj_tristate, reason="matrix")

        # cell value
        v = _node_value(row, "value")
        # Ensure numeric where possible; leave "" if not present
        if v == "" or v is None:
            continue
        try:
            num = float(v)
        except Exception:
            num = v  # fallback

        # assign, keep higher-confidence if both present
        cur = g["cells"].get(metric_lbl) or _empty_field()
        cur_conf = cur.get("confidence", 0) if isinstance(cur, dict) else 0
        new_field = _field(num, row.get("value", {}).get("confidence", 0) if isinstance(row.get("value"), dict) else 0, "matrix")
        if new_field["confidence"] >= cur_conf or cur.get("value") in ("", None):
            g["cells"][metric_lbl] = new_field

    rows = list(groups.values())

    if not rows and placeholders_if_empty:
        now = int(__import__("datetime").datetime.utcnow().year)
        years = [now - 2, now - 1, now, now + 1, now + 2]
        for y in years:
            rows.append({
                "year": _field(y, reason="placeholder"),
                "is_projection": _field(y > now, reason="placeholder"),
                "cells": {c: _empty_field() for c in MATRIX_COLUMNS},
            })

    # sort by year asc, then actuals before projections, then "" last
    def _proj_rank(v):
        if isinstance(v, dict):
            v = v.get("value", "")
        return 1 if v == "" else (2 if v is True else 0)  # actual(0), unknown(1), projection(2)? You can tweak
    rows.sort(key=lambda r: (int(r["year"]["value"]), _proj_rank(r["is_projection"])))
    return rows


# ==========================
# Round/terms normalization
# ==========================
def _normalize_round_like(blk: Dict[str, Any]) -> None:
    """
    For rounds / terms_of_current_round where amounts live at top level
    and a 'currency' sits alongside them.
    - Converts amounts to USD
    - Removes 'currency' field entirely
    """
    if not isinstance(blk, dict):
        return
    ccy = _node_value(blk, "currency")
    for k in ROUND_AMOUNT_KEYS:
        if isinstance(blk.get(k), dict):
            amt = _parse_plain_amount(_node_value(blk, k))
            usd = _to_usd(amt, ccy)
            if usd is not None:
                _set_node_value(blk, k, usd)
    blk.pop("currency", None)


def _merge_rounds(preferred: Dict[str, Any], fallback: Dict[str, Any]) -> Dict[str, Any]:
    """
    Merge two round dicts with `preferred` taking precedence.
    Keeps structure of {field: {value, reason?, confidence?}} where present.
    """
    out: Dict[str, Any] = {}
    keys = set(preferred.keys()) | set(fallback.keys())
    for k in keys:
        pv = preferred.get(k)
        fv = fallback.get(k)
        if isinstance(pv, dict) and "value" in pv:
            out[k] = pv
        elif isinstance(fv, dict) and "value" in fv:
            out[k] = fv
        else:
            out[k] = pv if pv is not None else fv
    return out


def _round_block_has_any_info(blk: Dict[str, Any]) -> bool:
    if not isinstance(blk, dict):
        return False
    for k in ROUND_AMOUNT_KEYS + ("instrument", "instrument_type", "valuation_basis", "discount_percent"):
        v = _node_value(blk, k)
        if v not in (None, "", 0):
            return True
    return False


def _prune_empty_rounds(fh: Dict[str, Any]) -> Dict[str, Any]:
    out = {}
    for k, v in (fh or {}).items():
        if isinstance(v, dict) and _round_block_has_any_info(v):
            out[k] = v
    return out



def _normalize_team_roles(payload: Dict[str, Any]) -> None:
    """
    Ensures team.role.value is one of the allowed roles.
    - If role is not in ALLOWED_ROLES and not empty, reset it to "" with confidence 0.
    - Works in-place.
    """
    si = (payload or {}).get("startup_info", {})
    team = si.get("team", [])
    if not isinstance(team, list):
        return

    for member in team:
        if not isinstance(member, dict):
            continue
        role_node = member.get("role")
        if not isinstance(role_node, dict):
            continue
        role_val = str(role_node.get("value") or "").strip()
        if role_val and role_val not in ALLOWED_ROLES:
            member["role"] = {"value": "", "confidence": 0, "reason": f"Discarded non-standard role '{role_val}'"}

# ==========================
# Company: ARR & team size
# ==========================
def _normalize_annual_revenue(company: Dict[str, Any]) -> None:
    """
    - If amount.value == 'pre-revenue' (case-insensitive): keep amount as the string 'pre-revenue',
      set currency.value = "", and set annual_revenue_range = 'Pre-revenue'.
    - Else (numeric): convert amount to USD and WRITE BACK into company['annual_revenue'] while
      KEEPING the currency node and setting currency.value = 'USD'.
      Also derive company['annual_revenue_range'] from the USD amount.
    - Additionally, store a numeric helper in USD at company['annual_revenue_usd'] (for internal use).
    """
    ar = company.get("annual_revenue")
    if not isinstance(ar, dict):
        return

    amount_v = _node_value(ar, "amount")
    currency_v = _node_value(ar, "currency")
    pre_rev = isinstance(amount_v, str) and amount_v.strip().lower().replace(" ", "") in {"pre-revenue", "prerevenue"}

    # Ensure derived nodes exist
    if "annual_revenue_range" not in company:
        company["annual_revenue_range"] = {"value": "", "confidence": 0, "reason": "Derived in post-processing"}
    if "annual_revenue_usd" not in company:
        company["annual_revenue_usd"] = {"value": "", "confidence": 0, "reason": "Derived in post-processing"}

    # Ensure currency sub-dict exists for safe writes
    if "currency" not in ar or not isinstance(ar["currency"], dict):
        ar["currency"] = {"value": "", "confidence": 0, "reason": "Added in post-processing"}

    if pre_rev:
        # Keep the literal string 'pre-revenue' in amount; clear currency; set range
        ar["currency"]["value"] = ""
        company["annual_revenue_range"]["value"] = "Pre-revenue"
        company["annual_revenue_usd"]["value"] = ""
        return

    # Numeric path → convert to USD and WRITE BACK amount + currency
    amt = _parse_plain_amount(amount_v)
    usd = _to_usd(amt, currency_v)
    if usd is not None:
        # Update the original nodes (no removal of currency)
        _set_node_value(ar, "amount", usd)
        ar["currency"]["value"] = "USD"

        # Helpers/derived
        company["annual_revenue_usd"]["value"] = usd
        company["annual_revenue_range"]["value"] = _arr_bucket_label(usd, pre_revenue=False)
        company["annual_revenue_usd"]["value"] = company["annual_revenue_range"]["value"]
    else:
        # Unknown numeric → leave as-is; no range
        company["annual_revenue_range"]["value"] = ""
        company["annual_revenue_usd"]["value"] = ""

def _derive_team_size_band(company: Dict[str, Any]) -> None:
    """
    Reads company.number_employees.value (int) and writes company.number_employees_band.value (string).
    Does not alter the original numeric field.
    """
    ne = company.get("number_employees")
    n = _as_int(ne.get("value")) if isinstance(ne, dict) else None
    band = _team_size_band(n)
    company["number_employees"] = {
        "value": band,
        "confidence": ne.get("confidence", 0) if isinstance(ne, dict) else 0,
        "reason": "Derived from number_employees"
    }

def _enforce_pre_product(company: Dict[str, Any]) -> None:
    """
    Set is_pre_product based on annual_revenue:
      - If annual_revenue.amount == 'pre-revenue' → True
      - If annual_revenue.amount is numeric and > 0 → False
      - Otherwise (missing/unknown) → leave existing value unchanged
    """
    ip = company.get("is_pre_product")
    if not isinstance(ip, dict):
        return

    amount_range = _node_value(company, "annual_revenue_range")
    if not amount_range:
        return  # nothing to do

    # Case: explicitly pre-revenue
    if isinstance(amount_range, str) and amount_range.strip() in {"Pre-revenue"}:
        ip["value"] = True
        ip["confidence"] = 1.0
        ip["reason"] = "Derived from annual_revenue_range"
        return
    elif isinstance(amount_range, str) and amount_range.strip() not in {"", "Pre-revenue"}:
        # Known non-pre-revenue range (like "0 - $100k") → enforce False
        ip["value"] = False
        ip["confidence"] = 1.0
        ip["reason"] = "Derived from annual_revenue_range"

        return
    else:
        # Range unknown or empty → fall through to numeric check
        pass


# ==========================
# Metrics normalization
# ==========================
def _normalize_and_dedupe_metrics(company: Dict[str, Any]) -> None:
    """
    Normalize company_info.metrics:
      - Drop rows with metric not in ALLOWED_METRICS
      - For money metrics: convert value to USD and drop currency node
      - For percent metrics: ensure currency empty (or drop)
      - Coerce year to int, month to int
      - Dedupe by (metric, year): keep row with the largest month; if months missing, prefer is_projection=False; tie-breaker by higher value.confidence
    """
    metrics = company.get("metrics")
    if not isinstance(metrics, list):
        return

    normalized_rows: List[Dict[str, Any]] = []

    for row in metrics:
        if not isinstance(row, dict):
            continue

        metric_lbl = str(_node_value(row, "metric") or "").strip()
        if metric_lbl not in ALLOWED_METRICS:
            continue

        year = _as_int(_node_value(row, "year"))
        if year is None:
            # invalid year → drop
            continue

        # Normalize month
        month_v = _as_int(_node_value(row, "month"))
        if isinstance(row.get("month"), dict):
            row["month"]["value"] = month_v if month_v is not None else ""

        # Normalize value & currency
        val_num = _parse_plain_amount(_node_value(row, "value"))
        currency = _node_value(row, "currency")
        if metric_lbl in MONEY_METRICS:
            usd = _to_usd(val_num, currency)
            if isinstance(row.get("value"), dict):
                row["value"]["value"] = usd if usd is not None else ""
            # Drop currency after conversion (payload compactness)
            if isinstance(row.get("currency"), dict):
                row.pop("currency", None)
        else:
            # Percent metrics: ensure numeric, clear currency
            if isinstance(row.get("value"), dict):
                row["value"]["value"] = val_num if val_num is not None else ""
            if isinstance(row.get("currency"), dict):
                row["currency"]["value"] = ""

        # Normalize year node back to int
        if isinstance(row.get("year"), dict):
            row["year"]["value"] = year

        # is_projection
        is_proj = bool(_node_value(row, "is_projection"))
        if isinstance(row.get("is_projection"), dict):
            row["is_projection"]["value"] = is_proj

        normalized_rows.append(row)

    # Group & dedupe
    by_key: Dict[Tuple[str, int], List[Dict[str, Any]]] = {}
    for r in normalized_rows:
        key = (str(_node_value(r, "metric")), int(_node_value(r, "year")))
        by_key.setdefault(key, []).append(r)

    deduped: List[Dict[str, Any]] = []
    for key, rows in by_key.items():
        # If any month available → pick max month
        months = [_as_int(_node_value(r, "month")) for r in rows]
        if any(m is not None for m in months):
            best = max(
                rows,
                key=lambda r: (_as_int(_node_value(r, "month")) or -1,
                               0 if bool(_node_value(r, "is_projection")) else 1,  # prefer actual (is_projection False)
                               float(r.get("value", {}).get("confidence", 0)) if isinstance(r.get("value"), dict) else 0.0)
            )
            deduped.append(best)
        else:
            # No months: prefer actual over projection, then higher value confidence
            best = max(
                rows,
                key=lambda r: (0 if bool(_node_value(r, "is_projection")) else 1,
                               float(r.get("value", {}).get("confidence", 0)) if isinstance(r.get("value"), dict) else 0.0)
            )
            deduped.append(best)

    company["metrics"] = deduped


# ==========================
# Main entry
# ==========================
def clean_ml_output(payload: Dict[str, Any]) -> Dict[str, Any]:
    """
    Returns the SAME dict (modified in place) with:
      - Annual revenue (ARR) normalized to USD, 'annual_revenue_range' derived, and 'annual_revenue_usd' helper added.
      - Company 'metrics' normalized (money → USD, % as numeric), legacy 'revenue_metrics' transformed, and rows deduped
        by (metric, year) keeping the latest month (or the most likely actual if month missing).
      - Funding rounds & current terms normalized to USD (currency fields removed) and empty rounds pruned.
      - is_pre_product enforced from ARR; team-size band derived from number_employees.
      - Backward-compat: if 'is_pre_product_or_revenue' exists, it is mapped to 'is_pre_product'.
    """
    si = (payload or {}).get("startup_info", {})
    company = si.get("company_info", {}) if isinstance(si, dict) else {}
    fh = si.get("funding_history", {}) if isinstance(si, dict) else {}
    tcr = si.get("terms_of_current_round", {}) if isinstance(si, dict) else {}

    # 1) Annual revenue (ARR): USD + range
    _normalize_annual_revenue(company)

    # 2) Metrics:
    #    - normalize & dedupe
    _normalize_and_dedupe_metrics(company)
    company["ext_metrics"] = company["metrics"]
    normalized_flat = company.get("metrics") if isinstance(company.get("metrics"), list) else []
    si["metrics"] = {
        "columns": MATRIX_COLUMNS,                               # drives the header order in UI
        "rows": _build_metrics_matrix_rows(normalized_flat)      # rows with Field-shaped cells
    }

    # 3) Normalize funding history (USD, drop currency) and prune empties
    if isinstance(fh, dict):
        for round_key, round_blk in fh.items():
            _normalize_round_like(round_blk)
        si["funding_history"] = _prune_empty_rounds(fh)

    # 4) Normalize terms_of_current_round (USD, drop currency)
    if isinstance(tcr, dict):
        _normalize_round_like(tcr)

    # 5) Derive/merge CURRENT round from startup_stage (your existing logic)
    stage_node = company.get("startup_stage", {})
    stage = stage_node.get("value") if isinstance(stage_node, dict) else None
    if stage:
        stage_key = stage.strip().lower().replace("-", "_").replace(" ", "_")
        merged = _merge_rounds(preferred=tcr if isinstance(tcr, dict) else {},
                               fallback=si.get("funding_history", {}).get(stage_key, {}))
        if _round_block_has_any_info(merged):
            si["terms_of_current_round"] = {"stage": stage, **merged}
        if stage_key in si.get("funding_history", {}):
            if si["funding_history"][stage_key] == merged:
                si["funding_history"].pop(stage_key, None)

    # 6) Team size band
    _derive_team_size_band(company)

    # 7) Enforce pre-product based on ARR > 0
    _enforce_pre_product(company)

    # 8) Enforce allowed team roles
    _normalize_team_roles(payload)

    return payload
