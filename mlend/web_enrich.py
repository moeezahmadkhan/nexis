# web_enrich.py
import os
import json
from typing import Optional, Dict, Any, List, Tuple
from constants import ENRICH_MODEL, SCORING_MODEL, make_openai_client

# Honours OPENAI_BASE_URL, so an OpenAI-compatible gateway can be used.
client = make_openai_client()

# ----- Regions mapping (extend as you like) -----
REGION_MAP = {
    "N America": {
        "US", "CA", "MX", "GL"
    },
    "LATAM": {
        "AR", "BO", "BR", "CL", "CO", "CR", "CU", "DO", "EC", "SV", "GT", "HT", "HN", "JM", "NI", "PA", "PY", "PE", "PR", "UY", "VE", "BZ", "GY", "SR", "BS", "BB", "TT", "DM", "LC", "KN", "VC"
    },
    "Western & Central Europe": {
        "GB", "IE", "FR", "DE", "NL", "BE", "LU", "CH", "AT", "IT", "ES", "PT", "LI", "MC", "SM", "AD", "VA", "MT"
    },
    "Eastern Europe": {
        "PL", "CZ", "SK", "HU", "RO", "BG", "UA", "MD", "BY", "RU", "BA", "HR", "RS", "SI", "MK", "AL", "ME", "GE", "AM", "AZ", "XK"
    },
    "Nordics": {
        "SE", "NO", "FI", "DK", "IS", "FO", "AX"
    },
    "Middle East": {
        "AE","SA","QA","BH","KW","OM","JO","LB","SY","IQ","IR","YE","PS","TR","IL"
    },
    "Africa": {
        "DZ","AO","BJ","BW","BF","BI","CV","CM","CF","TD","KM","CG","CD","CI","DJ",
    "EG","GQ","ER","SZ","ET","GA","GM","GH","GN","GW","KE","LS","LR","LY","MG",
    "MW","ML","MR","MU","MA","MZ","NA","NE","NG","RE","RW","ST","SN","SC","SL",
    "SO","ZA","SS","SD","TZ","TG","TN","UG","EH","ZM","ZW"
    },
    "North Asia": {  # Greater North/East Asia core
        "CN","JP","KR","TW","HK","MO","MN","KZ"
    },
    "South East Asia": {
        "SG","MY","ID","TH","VN","PH","KH","LA","MM","BN","TL"
    },
    "South Asia": {
        "AF","BD","BT","IN","MV","NP","PK","LK"
    },
    "Oceania": {
        "AU","NZ","FJ","PG","SB","TO","WS","VU","NR","TV","FM","PW",
    "KI","MH","PF","NC"
    },
}


def force_region_from_country(company_info: Dict[str, Any]) -> Dict[str, Any]:
    """
    Country is the source of truth. If country exists and is mapped, set region to the mapped region.
    If country exists but is not mapped, clear region. If no country, leave region as-is.
    Returns partial updates to merge into company_info.
    """
    updates: Dict[str, Any] = {}

    def v(node, default=""):
        return node.get("value", default) if isinstance(node, dict) else default

    country = (v(company_info.get("country"), "") or "").strip().upper()
    if not country:
        return updates  # nothing to do

    mapped = map_country_to_region(country)
    if mapped:
        # only write if missing/mismatched
        current_region = v(company_info.get("region"), "")
        if current_region != mapped:
            updates["region"] = {
                "value": mapped,
                "confidence": 0.95,
                "reason": f"Region forced from country {country} via REGION_MAP."
            }
    else:
        # country provided but not mapped -> do not guess; clear region
        if v(company_info.get("region"), ""):
            updates["region"] = {
                "value": "",
                "confidence": 0,
                "reason": f"Region cleared because country {country} is not mapped in REGION_MAP."
            }

    return updates


def map_country_to_region(country_code: Optional[str]) -> Optional[str]:
    if not country_code:
        return None
    cc = country_code.upper()
    for region, codes in REGION_MAP.items():
        if cc in codes:
            return region
    return None


# ---------- Team size bands (for guidance & validation) ----------
TEAM_SIZE_BANDS: List[Tuple[str, Optional[int], Optional[int]]] = [
    ("0 - 2", 0, 3),           # 0,1,2
    ("2 - 10", 2, 10),         # 2..9
    ("10 - 30", 10, 30),       # 10..29
    ("31 - 50", 31, 50),       # 31..49
    ("51 - 200", 51, 200),
    ("201 - 500", 201, 500),
    ("501 - 1,000", 501, 1000),
    ("1,001 - 5,000", 1001, 5000),
    ("5,001 - 10,000", 5001, 10000),
    ("10,001+", 10001, None),
]


def _band_for_number(n: Optional[int]) -> str:
    if n is None:
        return ""
    for label, lo, hi in TEAM_SIZE_BANDS:
        if lo is None and hi is None:
            continue
        if lo is None and n < hi:
            return label
        if hi is None and n >= lo:
            return label
        if lo is not None and hi is not None and lo <= n < hi:
            return label
    return ""


# ---------- OpenAI Responses + web_search_preview ----------


SEARCH_PROMPT_TEMPLATE = """
You will use a web search tool to find the official website and (if confidently known) the
country (ISO 3166-1 alpha-2) of this startup, and then write a concise, plain-English 1–2 sentence description
of what the company does (avoid marketing fluff and avoid financial metrics like ARR).

INPUT
- Name: {name} from PitchDeck
- Description/context: {desc}

INSTRUCTIONS
1) Identify the official website:
   • Prefer the startup’s own domain (e.g., https://example.com), not LinkedIn or Crunchbase.
   • Return the HTTPS root domain (e.g., "https://www.example.com").
2) Identify the country_code (ISO-2) **only** if confidently found on the company’s site
   (About/Contact/legal footer) or a reliable page (e.g., reputable press).
   If uncertain, leave country_code empty "".
3) Provide an evidence_url where you found the website/country.

Return STRICT JSON (no commentary, no markdown) exactly as:
{{
  "startup_name": "",
  "website": "",
  "country_code": "",
  "evidence_url": "",
}}
""".strip()

TEAM_SIZE_PROMPT_TEMPLATE = """
You will use a web search tool to determine the approximate team size (number of employees) for the startup.

INPUT
- Startup name: {name}
- Known website (optional): {website_hint}

INSTRUCTIONS
1) Search the public web for the most recent and reliable headcount signal:
   • Prefer: company LinkedIn page, "About us" page, press releases, reputable profiles (e.g., Crunchbase), or news.
   • If LinkedIn shows a RANGE (e.g., "11–50 employees") choose a single integer estimate within that range
     (prefer the midpoint). If LinkedIn shows an EXACT number (e.g., "34 employees") use that exact number.
   • If multiple sources disagree, choose the most recent OR the source with the clearest evidence and note this in reason.
2) Map the chosen integer estimate to one of these bands (exact label):
   "0 - 2","2 - 10","10 - 30","31 - 50","51 - 200","201 - 500","501 - 1,000","1,001 - 5,000","5,001 - 10,000","10,001+"
3) Return STRICT JSON only as:
{{
  "startup_name": "",
  "team_size_estimate": 0,
  "team_size_band": "",
  "evidence_url": "",
  "evidence_source": ""
}}

NOTES
- If nothing credible is found, set team_size_estimate = 0 and team_size_band = "" and evidence_url = "".
- Do NOT include commentary or markdown; return only JSON.
""".strip()


def lookup_startup_via_web(
    startup_name: str,
    description: Optional[str] = None,
    num_results: int = 6
) -> Dict[str, Any]:
    """
    Calls GPT-4.1 with web_search_preview to fetch official website + country_code.
    Returns: { startup_name, website, country_code, evidence_url }
    """
    prompt = SEARCH_PROMPT_TEMPLATE.format(
        name=startup_name.strip(),
        desc=(description or "").strip() or "(none)"
    )

    resp = client.responses.create(
        model=ENRICH_MODEL,
        tools=[{"type": "web_search_preview"}],
        tool_choice={"type": "web_search_preview"},
        input=prompt,
        instructions=f"Use a web search tool to retrieve at least {num_results} results.",
    )
    raw = resp.output_text or "{}"
    try:
        data = json.loads(raw)
        print("DATA: ", data)
    except Exception:
        # If the model returned text, try to salvage with a second pass:
        # Ask the model to convert to the required JSON (no web tool this time).
        repair = client.chat.completions.create(
            model=SCORING_MODEL,
            messages=[
                {"role": "system", "content": "Return only valid JSON with keys: startup_name, website, country_code, evidence_url."},
                {"role": "user", "content": raw}
            ],
            temperature=0,
            response_format={"type": "json_object"}
        )
        data = json.loads(repair.choices[0].message.content or "{}")

    # Normalize website to https root if possible
    site = (data.get("website") or "").strip()
    if site and not site.startswith("http"):
        site = "https://" + site.lstrip("/")

    # Normalize country code
    cc = (data.get("country_code") or "").strip().upper()
    if len(cc) != 2:
        cc = ""

    return {
        "startup_name": data.get("startup_name") or startup_name,
        "website": site,
        "country_code": cc,
        "evidence_url": (data.get("evidence_url") or "").strip(),
    }


def lookup_team_size_via_web(
    startup_name: str,
    website_hint: Optional[str] = None,
    num_results: int = 6
) -> Dict[str, Any]:
    """
    Calls GPT-4.1 with web_search_preview to fetch an estimated headcount and band with evidence.
    Returns: { startup_name, team_size_estimate, team_size_band, evidence_url, evidence_source }
    """
    prompt = TEAM_SIZE_PROMPT_TEMPLATE.format(
        name=startup_name.strip(),
        website_hint=(website_hint or "").strip()
    )

    resp = client.responses.create(
        model=ENRICH_MODEL,
        tools=[{"type": "web_search_preview"}],
        tool_choice={"type": "web_search_preview"},
        input=prompt,
        instructions=f"Use a web search tool to retrieve at least {num_results} results focusing on LinkedIn/company pages.",
    )
    raw = resp.output_text or "{}"
    try:
        data = json.loads(raw)
    except Exception:
        # Salvage to valid JSON
        repair = client.chat.completions.create(
            model=SCORING_MODEL,
            messages=[
                {"role": "system", "content": "Return only valid JSON with keys: startup_name, team_size_estimate, team_size_band, evidence_url, evidence_source."},
                {"role": "user", "content": raw}
            ],
            temperature=0,
            response_format={"type": "json_object"}
        )
        data = json.loads(repair.choices[0].message.content or "{}")

    # Coerce estimate to int (midpoint is expected in the tool output if a range was found)
    try:
        est = int(float(data.get("team_size_estimate") or 0))
    except Exception:
        est = 0

    # Validate/repair band from integer if model left it empty or mismatched
    band = (data.get("team_size_band") or "").strip()
    computed_band = _band_for_number(est)
    if not band or (computed_band and band != computed_band):
        band = computed_band

    return {
        "startup_name": data.get("startup_name") or startup_name,
        "team_size_estimate": est,
        "team_size_band": band,
        "evidence_url": (data.get("evidence_url") or "").strip(),
        "evidence_source": (data.get("evidence_source") or "").strip(),
    }


def enrich_company_info_with_web(company_info: Dict[str, Any]) -> Dict[str, Any]:
    """
    Reads name/one_liner from your parsed JSON node, performs web lookup,
    and returns partial updates you can merge into company_info:
      - website
      - country
      - region
    Each subfield carries {value, confidence, reason}.
    """
    def v(node, default=""):
        return node.get("value", default) if isinstance(node, dict) else default

    pre_fixes = force_region_from_country(company_info)
    updates: Dict[str, Any] = {}
    if pre_fixes:
        updates.update(pre_fixes)

    name = v(company_info.get("startup_name"), "").strip()
    desc = v(company_info.get("one_liner"), "").strip()

    print("INFORMATION AFTER VALUE EXTRACTION: ", name, desc)
    print(company_info)
    print("_________________________________")
    if not name:
        return {}

    found = lookup_startup_via_web(name, desc)
    print("INFORMATION FOUND FROM WEB-SEARCH: ", found)
    updates: Dict[str, Any] = {}

    # Website
    if found["website"]:
        updates["website"] = {
            "value": found["website"],
            "confidence": 0.85,  # explicit via official site / search
            "reason": f"Found official website via web search. Evidence: {found['evidence_url']}"[:500]
        }

    # Country + Region
    if found["country_code"]:
        region = map_country_to_region(found["country_code"])
        print("Region Mapping", region)
        updates["country"] = {
            "value": found["country_code"],
            "confidence": 0.75,
            "reason": f"Country reported on website/source. Evidence: {found['evidence_url']}"[:500]
        }
        if region:
            updates["region"] = {
                "value": region,
                "confidence": 0.95,  # deterministic mapping
                "reason": f"Country {found['country_code']} maps to {region} by programmatic region map."
            }

    shadow = dict(company_info)
    for k, v_ in updates.items():
        shadow[k] = v_
    post_fixes = force_region_from_country(shadow)
    print("POST FIXE", post_fixes)
    if post_fixes:
        updates.update(post_fixes)

    existing_ne = company_info.get("number_employees")
    extracted_ne_val = v(existing_ne, "")
    should_fetch_team = not extracted_ne_val  # empty string -> fetch

    print("SHOULD FETCH TEAM: ", should_fetch_team)

    if should_fetch_team:
        ts = lookup_team_size_via_web(name, found.get("website"))
        print("FOUND ABOUT TS: ", ts)
        # Only write if we have a positive estimate OR at least a band
        if ts["team_size_estimate"] > 0 or ts["team_size_band"]:
            reason_bits = []
            if ts["evidence_source"]:
                reason_bits.append(f"Source: {ts['evidence_source']}")
            if ts["evidence_url"]:
                reason_bits.append(f"Evidence: {ts['evidence_url']}")
            reason = "; ".join(reason_bits) or "Estimated from public sources."

            # Confidence heuristic: higher if LinkedIn / company site, otherwise moderate
            src_lower = (ts["evidence_source"] or "").lower()
            conf = 0.85 if any(k in src_lower for k in [
                               "linkedin", "company site", "official"]) else 0.7

            updates["number_employees"] = {
                "value": ts["team_size_estimate"] if ts["team_size_estimate"] > 0 else "",
                "confidence": conf,
                "reason": reason[:500]
            }

            print("UPDATES: ", updates)

    return updates
