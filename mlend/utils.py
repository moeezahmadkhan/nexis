import time
import io
import base64
from PIL import Image
import os
import json
import pandas as pd


def _image_to_base64(img: Image.Image, max_size = (800, 800), quality: int = 100) -> str:
    """
    Converts a PIL Image to base64-encoded PNG with reduced size and quality.

    Parameters:
    - img: The PIL Image to convert.
    - max_size: The maximum size (width, height) to resize the image to (preserving aspect ratio).
    - quality: Compression quality for the image (0-100), only used if saving as JPEG. PNG ignores this.

    Returns:
    - str: base64-encoded string of the resized/compressed image.
    """
    # Resize image while maintaining aspect ratio
    # img.thumbnail(max_size, Image.Resampling.LANCZOS)
    
    # Convert to RGB if not already (some models may not handle alpha channels well)
    if img.mode != "RGB":
        img = img.convert("RGB")

    # Save as JPEG in memory with reduced quality
    buffered = io.BytesIO()
    img.save(buffered, format="JPEG", quality=quality, optimize=True)

    return base64.b64encode(buffered.getvalue()).decode()

def flatten_json(y: dict) -> dict:
    """
    Recursively flattens a nested dict into a single‐level dict,
    joining keys with underscores.  Lists become JSON strings.
    """
    out = {}
    def _flatten(x, name=''):
        if isinstance(x, dict):
            for k, v in x.items():
                _flatten(v, name + k + '_')
        elif isinstance(x, list):
            out[name[:-1]] = json.dumps(x, ensure_ascii=False)
        else:
            out[name[:-1]] = x
    _flatten(y)
    return out

def save_extraction_record(
    output: dict,
    filename: str,
    mode: str,
    sector_model: str,
    value_model: str,
    data_model: str = ''
):
    """
    Builds one flat record from the orchestrate() output and writes/appends
    it to files/extracted_data.csv (creating it if needed).
    """

    # --- 1) Start with the run‐level info
    record = {
        'filename':     filename,
        'mode':         mode,
        'sector_model': sector_model,
        'value_model':  value_model,
        'data_model':   data_model,
    }

    # --- 2) Flatten sector_classification
    sec = output.get('sector_classification', {})
    sector_flat = flatten_json(sec)
    # These keys come out as exactly: sector, sub_sector, confidence,
    # matched_keywords (JSON), new_keywords (JSON), sector_reasoning, sub_sector_reasoning
    record.update(sector_flat)

    # --- 3) Flatten extracted_info
    extracted = output['extracted_values'].get('extracted_info',
                                              output['extracted_values'])
    ext_flat = flatten_json(extracted)

    # --- 4) Shorten & remap each extracted key
    for long_k, v in ext_flat.items():
        # drop any of these long prefixes
        for p in ('company_info_', 'terms_of_current_round_', 'funding_history_'):
            if long_k.startswith(p):
                short_k = long_k[len(p):]
                break
        else:
            short_k = long_k

        # remap suffixes
        if short_k.endswith('_value'):
            final_k = short_k[:-len('_value')]
        elif short_k.endswith('_confidence'):
            final_k = short_k[:-len('_confidence')] + '_conf'
        elif short_k.endswith('_reason'):
            final_k = short_k[:-len('_reason')] + '_reason'
        else:
            final_k = short_k

        record[final_k] = v

    # --- 4.5) Add stats from output["stats"]
    stats = output.get("stats", {})
    for stat_key in ["total_pages", "total_cost_usd", "cost_per_page_usd",
                     "total_time_sec", "time_per_page_sec",
                     "total_credits", "credits_per_page"]:
        if stat_key in stats:
            record[stat_key] = stats[stat_key]


    # --- 4.6) Add formatted founders and employees
    extracted_info = output["extracted_values"].get("extracted_info", {})

    founders = extracted_info.get("founders", [])
    employees = extracted_info.get("employees", [])

    if founders:
        record["founders"] = format_people(founders, label_prefix="Founder")
    if employees:
        record["employees"] = format_people(employees, label_prefix="Employee")

    # --- 5) Write/append to CSV
    csv_path = "files/extracted_data.csv"
    os.makedirs(os.path.dirname(csv_path), exist_ok=True)
    df = pd.DataFrame([record])
    if os.path.exists(csv_path):
        df.to_csv(csv_path, mode='a', header=False, index=False)
    else:
        df.to_csv(csv_path, index=False)


def save_output_json(
    output: dict,
    filename: str,
    mode: str,
    folder: str = "../../output_jsons"
) -> str:
    """
    Dumps the full output JSON to <folder>/mode_<base_filename>.json
    and returns the JSON file path.
    """
    # Ensure folder exists
    json_dir = os.path.abspath(folder)
    os.makedirs(json_dir, exist_ok=True)

    # Build path
    base, _ = os.path.splitext(filename)
    json_path = os.path.join(json_dir, mode + "_" + base + ".json")

    # Write JSON
    with open(json_path, "w", encoding="utf-8") as f:
        json.dump(output, f, indent=2, ensure_ascii=False)

    return json_path


def format_people(people: list, label_prefix="Person") -> str:
    lines = []
    for idx, person in enumerate(people, start=1):
        lines.append(f"{label_prefix} #{idx}:")
        for key in ["first_name", "last_name", "role"]:
            if key in person:
                val = person[key].get("value", "")
                conf = person[key].get("confidence", 0)
                lines.append(f"{key}: {val} ({conf})")
        # Optional: reason if available
        if "role" in person and "reason" in person["role"]:
            lines.append(f"reason: {person['role']['reason']}")
        # Founder tags (if any)
        if "founder_tags" in person and isinstance(person["founder_tags"], list) and person["founder_tags"]:
            for tag in person["founder_tags"]:
                tag_val = tag.get("value", "")
                tag_conf = tag.get("confidence", 0)
                reason = tag.get("reason", "")
                lines.append(f"founder_tag: {tag_val} ({tag_conf}) reason: {reason}")
        elif "founder_tags" in person:
            lines.append("founder_tags: []")
        lines.append("")  # spacer between people
    return "\n".join(lines).strip()


def save_structured_markdown(
    output: dict,
    filename: str,
    mode:str,
    folder: str = "../../converted_markdowns"
) -> str:
    """
    Dumps output['full_text'] to <folder>/mode_<base_filename>.md
    and returns the Markdown content.
    """
    # ensure folder exists
    md_dir = os.path.abspath(folder)
    os.makedirs(md_dir, exist_ok=True)

    # build path
    base, _ = os.path.splitext(filename)
    md_path = os.path.join(md_dir, mode +"_"+ base + ".md")

    # pull & serialize full_text
    structured = output.get("full_text", "")
    if isinstance(structured, list):
        chunks = []
        for pg in structured:
            # each page as pretty JSON
            chunks.append(json.dumps(pg, ensure_ascii=False, indent=2))
        content = "\n\n".join(chunks)
    else:
        content = structured

    # write file
    with open(md_path, "w", encoding="utf-8") as f:
        f.write(content)

    return content



import csv
import os

def format_field(value, confidence, reason=""):
    if value == "":
        return ""
    field = f"{value}\nconf: {confidence}"
    if reason:
        field += f"\nreason: {reason}"
    return field

def append_pitch_deck_to_csv(
    output,
    csv_filename="pitch_decks.csv"
):
    extracted_data = output['extracted_values']
    run_meta = output['run_meta']
    info = extracted_data["extracted_info"]
    company = info["company_info"]
    terms = info["terms_of_current_round"]
    history = info.get("funding_history", {})
    founders = info.get("founders", [])
    sector_data = output.get("sector_classification", {})
    stats = output.get("stats", {})
    perf = output.get("meta", {}).get("performance", {})

    # Base metadata
    row = {
        "filename": run_meta['filename'],
        "mode": run_meta['mode'],
        "sector_model": run_meta['sector_model'],
        "company_model": run_meta['company_model'],
        "parse_model": run_meta['parse_model'],
        "total_pages": stats.get("total_pages", ""),
        "total_cost_usd": stats.get("total_cost_usd", ""),
        "cost_per_page_usd": stats.get("cost_per_page_usd", ""),
        "total_time_sec": stats.get("total_time_sec", ""),
        "time_per_page_sec": stats.get("time_per_page_sec", ""),
        "parsing_cost_usd": perf.get("parsing_cost_usd", ""),
        "sector_cost_usd": perf.get("sector_cost_usd", ""),
        "value_cost_usd": perf.get("value_cost_usd", ""),
        "total_credits": perf.get("total_credits", ""),
        "credits_per_page": perf.get("credits_per_page", "")
    }

    # Company info
    row.update({
        "startup_name": format_field(**company["startup_name"]),
        "website": format_field(**company["website"]),
        "country": format_field(**company["country"]),
        "region": format_field(**company["region"]),
        "one_liner": format_field(**company["one_liner"]),
        "startup_stage": format_field(**company["startup_stage"]),
        "annual_revenue": format_field(
            value=company["revenue_information"]["amount"]["value"],
            confidence=company["revenue_information"]["amount"]["confidence"],
            reason=company["revenue_information"]["amount"].get("reason", "")
        ),
        "pre_product/pre_revenue": format_field(
            value=company["is_pre_product_or_revenue"]["value"],
            confidence=company["is_pre_product_or_revenue"]["confidence"],
            reason=company["is_pre_product_or_revenue"].get("reason", "")
        )
    })

    founder_entries = []
    all_tags = set()

    for founder in founders:
        first = founder["first_name"]["value"]
        last = founder["last_name"]["value"]
        role = founder["role"]["value"]
        conf = founder["role"]["confidence"]
        reason = founder["role"].get("reason", "")
        tags = [tag["value"] for tag in founder.get("founder_tags", [])]
        all_tags.update(tags)

        founder_block = f"{first} {last}\n{role}\nconf: {conf}"
        if reason:
            founder_block += f"\nreason: {reason}"
        if tags:
            founder_block += f"\ntags: {', '.join(tags)}"

        founder_entries.append(founder_block)

    row["founders"] = "\n---\n".join(founder_entries)
    row["founder_tags"] = ", ".join(sorted(all_tags))

    # Terms of current round
    row["TOR fundraising amount"] = format_field(**terms["fundraising_amount"])
    row["TOR instrument"] = format_field(**terms["instrument"])
    row["TOR instrument type"] = format_field(**terms["instrument_type"])
    row["TOR valuation"] = format_field(**terms["valuation_or_cap"])

    # Define round keys and labels
    round_keys = ["idea_mvp","pre_seed", "seed", "series_a", "series_b", "series_c", "series_d", "series_e"]
    funding_fields = [
        ("fundraising_amount", "fundraising amount"),
        ("instrument", "instrument"),
        ("instrument_type", "instrument type"),
        ("valuation_or_cap", "valuation"),
        ("discount_percent", "discount")
    ]

    history_columns = []
    for round_key in round_keys:
        round_label = round_key.replace("_", "-")
        for _, label in funding_fields:
            history_columns.append(f"{round_label} {label}")

    for round_key in round_keys:
        round_data = history.get(round_key, None)
        if round_data:
            round_label = round_key.replace("_", "-")
            for field_key, label in funding_fields:
                field_data = round_data.get(field_key, {"value": "", "confidence": 0})
                reason = field_data.get("reason", "")
                col_name = f"{round_label} {label}"
                row[col_name] = format_field(
                    value=field_data.get("value", ""),
                    confidence=field_data.get("confidence", 0),
                    reason=reason
                )

    # Sector classification
    if sector_data:
        row["sector"] = format_field(
            value=sector_data.get("sector", ""),
            confidence=sector_data.get("confidence", 0),
            reason=sector_data.get("sector_reasoning", "")
        )
        row["sub-sector"] = format_field(
            value=sector_data.get("sub_sector", ""),
            confidence=sector_data.get("confidence", 0),
            reason=sector_data.get("sub_sector_reasoning", "")
        )
        row["matched_keywords"] = "; ".join(sector_data.get("matched_keywords", []))
    else:
        row["sector"] = ""
        row["sub-sector"] = ""
        row["matched_keywords"] = ""

    # Column ordering
    base_columns = [
        "filename", "mode", "sector_model", "company_model", "parse_model",
        "total_pages", "total_cost_usd", "cost_per_page_usd",
        "total_time_sec", "time_per_page_sec",
        "parsing_cost_usd", "sector_cost_usd", "value_cost_usd",
        "total_credits", "credits_per_page",
        "startup_name", "website", "country", "region", "one_liner", "startup_stage",
        "annual_revenue", "pre_product/pre_revenue", "founder_tags", "founders",
        "sector", "sub-sector", "matched_keywords",
        "TOR fundraising amount", "TOR instrument", "TOR instrument type", "TOR valuation"
    ]

    all_columns = base_columns + history_columns

    for col in all_columns:
        if col not in row:
            row[col] = ""

    write_header = not os.path.exists(csv_filename)
    with open(csv_filename, mode="a", newline='', encoding="utf-8") as csvfile:
        writer = csv.DictWriter(csvfile, fieldnames=all_columns)
        if write_header:
            writer.writeheader()
        writer.writerow(row)
