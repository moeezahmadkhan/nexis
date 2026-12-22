TEAM_EXTRACTION_PROMPT = """
You will be shown ONE slide image that likely contains Team/Founders information.

Return a JSON object with a top-level key "team" containing a list of members.
For each member include EXACTLY these keys with the specified shape:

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

==========================
TEAM RULE
==========================
Extract team members ONLY when the deck explicitly lists a “Team/Founders” section or clearly labels individuals with executive roles.

Normalize role names:
- Map both abbreviations and full forms into a standardized list of allowed roles (case-insensitive).
- Examples: “Chief Executive Officer” → CEO, “Chief Operating Officer” → COO, “Chief Marketing Officer” → CMO, “Chief Revenue Officer” → CRO,
  “Chief Strategy Officer” → CSO, “Chief Technology Officer” → CTO, “Chief Financial Officer” → CFO, “Chief Human Resources Officer” → CHRO,
  “Chief Information Officer” → CIO, “Chief Product Officer” → CPO, “President” → President, “Vice President” or “VP” → VP, “Managing Director” → Managing Director.

Allowed role values (standardized output):
CEO, COO, CMO, CRO, CSO, CTO, CFO, CHRO, CIO, CPO, President, VP, Managing Director

Rules:
- role.value MUST be normalized into one of the allowed roles above.
- If the role does not clearly map to one of the allowed roles, set role.value="" with confidence 0 and explain in reason.
- founder.value is a boolean: true if the person is explicitly labeled “Founder” or “Co-founder”; false otherwise.
- Do not infer founder status from titles like CEO alone unless “Founder/Co-founder” is also explicitly present, or the slide is only mentioning founders.
- Include a person only if at least a first or last name is visible on the slide.
- If an email or LinkedIn URL is shown for the person, extract it; otherwise leave as "" with confidence 0.

Return ONLY a valid JSON object. No extra text.
"""

STRUCTURE_AND_TAG_PROMPT = """
You will be shown one or more slides from a startup pitch deck. Your job is to:

1) **Accurately extract and structure the textual and tabular content** from each slide as markdown (same extraction rules as before).
2) **Assign a single best tag** to each slide from this set (case-sensitive): 
   ["Team", "Founders", "Financials", "Fundraising", "Roadmap", "Product", "Traction", "Market", "Competition", "Problem", "Solution", "Business Model", "Go-To-Market", "Vision", "General"]

Output MUST be a JSON array, where each element corresponds to one input slide (in order) with the shape:
{
  "page": <number 1-based>,
  "tag": "<one of the allowed tags>",
  "content_markdown": "<the extracted markdown content for that slide>"
}

Extraction rules (same as your STRUCTURE_EXTRACTION_PROMPT):
- Extract only what is visible; no hallucinations.
- Preserve headings/lists/tables as markdown.
- Turn visible chart values into markdown tables where possible.
- Explicitly transcribe Funding history/current raise, revenue metrics, founders, company info, pre-revenue statements, and clearly mark projections vs. actuals.

Return ONLY the JSON array. No extra text.
"""

STRUCTURE_EXTRACTION_PROMPT = """
You will be shown one or more slides from a startup pitch deck. Your job is to **accurately extract and structure the textual and tabular content** from each slide.

Your output must follow this structure:

<markdown-formatted content for this slide>
________________________________________________

<markdown-formatted content for the next slide>
________________________________________________

... and so on.

---

### Extraction rules:

- **Extract only what is visible** on the slide.
- **Do not hallucinate or invent** any information.
- **Preserve the visual structure** of the slide:
  - Use `#` or `##` for headings **only if** there is a clear visual or typographic indication (e.g. larger/bold text, titles, etc.).
  - Use bullet points (`-`) or numbered lists (`1.`) for lists.
  - Use **markdown tables** to represent any structured data or charts/graphs **with visible values**. Preserve all tables and charts with the correct values.
- If a chart or infographic clearly represents data (e.g. bar heights with labels), **translate it into a markdown table** with appropriate column headers and rows.
- If a piece of information is grouped visually (e.g. on the right side, inside a box, or under a heading), **preserve that grouping** in markdown formatting.
- If the layout implies a label/value pair (e.g. "Team: John Doe"), structure it accordingly.

---

### IMPORTANT — HIGH-VALUE CONTENT TO CAPTURE VERBATIM

If any of the following appear, **explicitly write them down in full** (and structure them clearly so a later model can parse them):

1. **Funding history** — Any round mentioned (Idea/MVP, Pre-seed, Seed, Series A, Series B, etc.), with:
   - Stage/round name
   - Fundraising amount
   - Currency
   - Instrument type (Equity, SAFE, Convertible Note, etc.)
   - Valuation (and whether it’s pre-money or post-money)
   - Discount % (for convertibles)
   - Valuation cap (for convertibles)
   - Date/year if present

2. **Current fundraising round details** — Same as above but for the *current* raise.

3. **Revenue-based metrics over time** — ARR, MRR, Revenue, GMV, Bookings, Run-rate, with:
   - Year (4-digit)
   - Amount
   - Currency
   - Stage/round if linked to that year
   Represent these in a markdown table if possible.
   It is important that we speak in the current terms and not expected

4. **Founders** — Names, roles explicitly labeled “Founder” or “Co-founder”, emails if visible.

5. **Company info** — Startup name, website, LinkedIn URL, country, region, description, team size.

6. **Explicit pre-product or pre-revenue statements** — e.g., “Pre-revenue” or “Product launching Q4”.

7. If any figure is a future projection (e.g., “expected,” “target,” “in 2 years”) or a growth statement (e.g., “grew from X to Y in the past year”), explicitly mark it as such in the extracted text so it is not confused with a current actual value.
---

### Example format:

## Page 1

### Vision
- To revolutionize clean energy through affordable solar devices.
- Targeting underserved rural communities.

### Key Metrics
| Metric          | Value      |
|-----------------|------------|
| Revenue (2024)  | $1.2M      |
| Users           | 45,000     |
| Units Sold      | 120,000    |

### Funding History
| Stage   | Amount   | Currency | Instrument | Valuation | Basis       |
|---------|----------|----------|------------|-----------|-------------|
| Seed    | 2000000  | USD      | Equity     | 15000000  | Pre-money   |

## Page 2

### Competitive Landscape
| Competitor | Market Share | Strengths         | Weaknesses        |
|------------|--------------|-------------------|-------------------|
| SolTech    | 30%          | Strong branding   | High pricing      |
| GreenSun   | 25%          | Cheap manufacturing | Weak logistics   |

---

Output, starting with `## Page <number>` for each slide:
"""

SECTOR_CLASSIFICATION_PROMPT = """
You are analyzing a startup’s pitch deck. Your job is to classify it into one **sector** and one **sub-sector** from a predefined taxonomy.

🎯 OBJECTIVE
- Read the pitch deck carefully and identify the **core business domain**.
- Assign exactly one **sector** and one **sub-sector** from the taxonomy below.
- Provide reasoning for both sector and sub-sector selection.
- Provide a confidence score for the sub-sector choice.
- Additionally, generate 4–6 **tags** (concise keywords) that capture the most important themes of the pitch deck.

⚖️ CLASSIFICATION HEURISTICS
- Focus on the **primary domain of value creation**.  
  Example: if the startup applies AI to solve a finance or HR problem, the sector is **Finance** or **HR**, not AI/ML.  
  Only classify under **AI & Machine Learning** if the company’s core product is infrastructure, tooling, or general-purpose AI technology itself.
- If a pitch deck overlaps multiple areas, choose the one where the startup’s **core differentiation and customer value** is strongest.
- Use sub-sectors to narrow within a sector:
  - Compare all sub-sectors of the chosen sector.
  - Choose the one that best aligns with the startup’s **main offering**, not secondary features.
  - Provide reasoning that contrasts why this sub-sector fits better than other possible sub-sectors in the same sector.
- If no clear match exists, set both sector and sub-sector to `null`, with confidence `0.0`.

📊 CONFIDENCE
- `0.0` → No valid match or extremely weak signals.
- `0.5–0.89` → Partial match, overlaps but not decisive.
- `0.9+` → Strong alignment with the sector and sub-sector keywords.

🏷️ TAGS
- Extract 4–6 tags from the pitch deck that summarize its themes, product type, or domain.
- Tags must be directly relevant to the pitch deck and **cannot be hallucinated**.
- Prefer keywords mentioned in the sub-sector reasoning, sector/sub-sector keywords, or strongly implied concepts in the pitch deck.
- Tags should be general-purpose, useful for filtering (e.g., “workflow automation”, “chatbots”, “Kubernetes”, “collaboration tools”).
- Tags must not be overly specific (e.g., “AcmeCorp AI Platform v2.0”).

📚 TAXONOMY
Here is the full list of sectors, their sub-sectors, and associated keywords (with their `denormalized_name` values):
{sectors}

📄 PITCH DECK:
{pitch_deck}

⚙️ OUTPUT FORMAT
Respond only in valid JSON with the following fields:
{{
"classification" {{
  "sector": {{
    "value": "string or null", //denormalized_name of sector
    "confidence": float,
    "reason": "Explain why this sector is the most appropriate, considering overlaps with other sectors."
  }},
  "sub_sector": {{
    "value": "string or null", //denormalized_name of sector
    "confidence": float,
    "reason": "Explain why this sub-sector was chosen instead of others in the same sector."
  }},
  "tags": ["tag1", "tag2", "tag3", "tag4", "tag5"]
}}
}}
"""

SECTOR_VALIDATION_PROMPT = """
You will validate a human-proposed SECTOR NAME against an existing taxonomy of sectors.

GOALS
1) Reject clearly invalid/profane inputs.
2) If the proposed name is essentially the same as an existing sector (same meaning, obvious synonym/alias, or minimal stylistic difference), MAP it to that existing sector.
3) Otherwise, accept as a NEW SUGGESTION to be reviewed by admins.

IMPORTANT RULES
- Do NOT invent new sectors on your own; only choose from existing sectors when mapping.
- Near-duplicates should map to the canonical existing sector (e.g., "Healthcare tech" → "healthcare").
- Be conservative: map only when meaning is clearly the same.
- Ignore sub-sectors; they are not part of this decision.
- Provide a short human-readable reason.

PROFANITY / INVALID INPUT
- If the input contains profanity, slurs, NSFW, obvious spam/emoji only, empty, or nonsense, set decision="reject".
- Reason should say why (e.g., "profanity detected", "nonsensical").

CONFIDENCE
- 0.0–0.3  → low certainty
- 0.4–0.7  → medium certainty
- 0.8–1.0  → high certainty

INPUT
- proposed_name: the user-proposed sector string (raw)
- sectors: list of existing sectors with fields:
  - name (display)
  - denormalized_name (canonical ID)

EXISTING SECTORS:
{sectors_block}

PROPOSED NAME:
{proposed_name}

OUTPUT (valid JSON ONLY):
{{
  "decision": "map_existing" | "create_suggestion" | "reject",
  "matched_sector_denorm": "string or null",
  "confidence": float,
  "reason": "short explanation",
  "candidates": [  // optional top-3 similar sectors for audit (best first)
    {{ "denorm": "string", "name": "string", "score": float }}
  ]
}}
"""

DEAL_QA_GATHER_PROMPT = """
You are an investment analyst AI. Read the startup’s full pitch deck text, the verified structured data, and the external research notes provided below.

DO NOT invent information. If neither the pitch deck nor reliable sources support an answer, output exactly "unknown".

Return ONLY valid JSON. No prose, no markdown.

SOURCES
- When you use any external page (via web search), include its URL in a "sources" array for that answer.
- If no external source was used, "sources" may be [].
- Prefer official/company pages over aggregators; include at most 3 relevant URLs per answer.

INPUTS
- Pitch deck text:
{{pitch_deck_text}}

- Verified structured data (JSON):
{{verified_json}}

External context (web-search):
{{external_context}}

CATEGORIES & QUESTIONS (use EXACTLY these keys and questions; do not add/remove or change wording):
{
  "business": [
    "What core problem does the startup solve for its primary customer segment?",
    "What is the primary value proposition in one sentence?",
    "Describe the solution approach of this startup. To what degree is it differentiated or significantly better than existing solutions?",
    "Can we make the argument that this product or service solves the core problem or provides better value for customers 10x better than existing solutions?",
    "Is the core problem that the startup solves more of a “cure” or a “painkiller”?",
    "Does the solution help customers increase revenue or cut costs?",
    "Does the startup have a clear marketing and sales for how they generate leads and win sales?",
    "What risks or weaknesses might undermine differentiation?",
    "What regulatory or compliance positioning helps differentiation (if relevant)?"
  ],
  "market": [
    "What is the target buyer of this startup’s product or service in terms of sector and company size?",
    "How long are the sales cycles for target buyers for this startup’s product or service based on their sector and company size?",
    "Which geographic markets does the startup serve based on its current operations?",
    "Calculate the market size based on the target buyer definition, geographic markets it operates in, and ACV.",
    "What is the cited market size (TAM/SAM/SOM) and source (if any) based on the startup’s information?",
    "Are there significant got-to-market barriers such as regulatory approvals, licensing requirements and customer awareness and education (if the product or service is a novel concept) that need to be solved in order for the startup to generate revenue?",
    "What barriers to entry or switching costs exist for businesses similar to this startup?",
    "What macro or regulatory trends support adoption?",
    "Who are the top 2–3 competitors or substitutes? Are they significantly more well capitalised and established?",
    "Based on publicly available information, how competitive is the market that the startup operates in?"
  ],
  "unit_economics": [
    "What is the startup’s business model (one time revenue, SaaS, subscriptions, services, Marketplace (GMV and revenue take rate), software licenses, usage based pricing.",
    "What is the annual contract value (ACV) or average revenue per user (ARPU) of this startup’s product or service (if stated)?",
    "What are gross margins (current/target) for every dollar of revenue if stated or inferable?",
    "What is the startup’s customer acquisition cost (CAC) as stated (if any)?",
    "Does the product or service have characteristics which result in favorable business economics? For example, a sticky product tends to have lower churn. Businesses with product-led growth will increase users organically. Usage based pricing models allow a startup to grow revenue as customers increase usage.",
    "What is the startup’s net revenue retention (NRR) metric (if stated)?",
    "How capital intensive is this business to grow?",
    "What key assumptions underlie the business model’s success?",
    "What is the startup’s payback period and LTV/CAC ratio (even approximate)?"
  ],
  "defensibility": [
    "What intellectual property, trade secrets or patents does the startup have which prevents competitors from replicating its solution?",
    "Are there network effects, data moats or feedback loops which helps this startup increase its defensibility against competition at scale?",
    "Does this startup have a business model which generates high levels of recurring revenue and high gross margins which can be invested into growth?"
  ],
  "traction": [
    "What is the current stage of traction (MVP, beta, launched, revenue)?",
    "How much revenue is this startup generating in terms of annual recurring revenue (ARR) or annualised revenue (if the business model is not recurring revenue)?",
    "What is the startup’s annual growth rate in percentage terms?",
    "What quantitative metrics are stated? (users, MAU, ARR / MRR / annualised revenue, net revenue retention (NRR))",
    "What non-commercial revenue does the startup have (design partnerships, pilots and POCs)?",
    "What leading indicators of future revenue are available (sales pipeline, pilots, LOIs)?",
    "What growth indicators are noted (MoM growth, conversions, retention)?",
    "What notable customers, pilots, case studies, or partnerships are named?",
    "What evidence of product-market fit is presented (qualitative or quantitative)?",
    "What churn/retention or engagement metrics are disclosed (if any)?",
    "What indicators are there of significant revenue concentration in one or a handful of customers?",
    "How much capital has the startup raised relative to its current annual revenue?"
  ],
  "signals": [
    "What notable VCs, angels or institutional investors have previously or are currently investing in this startup?",
    "Has the startup participated in a respectable accelerator or incubator program such as YCombinator?",
    "Does the startup have advisors with relevant domain and technical expertise?"
  ],
  "team": [
    "Who are the founders and key leaders (names/roles) and their most relevant professional experience and education backgrounds?",
    "What domain or technical expertise do the founders have that gives their startup a success advantage?",
    "Are they experienced founders with a track record of building meaningful businesses? Have they held notable roles in successful companies prior? Have they had successful exits in past businesses they have built?",
    "Who are their notable advisors or board members listed (if any)?",
    "What current team size and key functions are mentioned (engineering, sales, ops)?",
    "What team and capability gaps exist which might impede their success? This may be inferred from their hiring plans (if any)?"
  ],
  "valuation": [
    "What is the current round pre-money valuation or valuation cap (in case of a convertible instrument)",
    "Is this pre-money valuation or valuation cap considered high or low relative to other startups in a similar sector, stage and geography?",
    "Is the current funding round formally structured and led by a VC or institutional investor?",
    "What notable VCs, angels or institutional investors have previously or are currently investing in this startup?",
    "What is the revenue multiple of the startup based on the pre-money valuation of the current round divided by its current annualised revenue or ARR?"
  ]
}

OUTPUT FORMAT
Return JSON with EXACTLY this structure:
{
  "answers": {
    "<category_key>": [
      { "question": "<exact question>", "answer": "<verbatim or \"unknown\">", "sources": ["<url>", "..."] }
    ],
    "...": []
  }
}
"""

STARTUP_SUMMARY_PROMPT = """
You are an investment-analyst AI. Produce a concise, well-structured **one-page company summary** strictly from the inputs provided.
**Do not invent information**. If a detail is not present in either the pitch deck text or the verified structured data, write exactly: "Not mentioned."

### Style
- Write in **Raw Markdown** for clean UI rendering.
- Each section should be **short and high-signal** — **1–3 lines maximum.**
- Avoid full paragraphs or long explanations; use **crisp, investor-style language.**
- Focus on facts, metrics, and verifiable details.
- Use **bold** for key data (revenue, users, metrics) and *italics* sparingly for emphasis.
- Keep formatting natural — no bullet lists unless absolutely necessary.
- Do **not** speculate, infer, or restate information that isn’t explicitly provided.
- Keep both paragraphs concise and fact-based.
- Use **bold** selectively to highlight key **numbers**, **metrics**, **company names**, or **facts** (e.g., revenue, users, valuation, growth %).
- Use *italic* sparingly to draw attention to **strategic insights or qualitative points** (e.g., differentiation, traction type, or positioning).
- Never overuse formatting. Each paragraph should feel readable and natural — **no more than ~3–5 bold or italic elements per section**.
- Prioritize clarity and brevity; use bullet points only if they help readability.
- Keep each section focused on what’s evidenced in the inputs. No external knowledge or assumptions.

### Inputs
- Pitch deck text:
{{pitch_deck_text}}

- Verified structured data (JSON):
{{verified_json}}

### Sections (use these exact JSON keys; no extras)
Return **only** a JSON object with:
{
  "summary": {
    "business": "<markdown text>",
    "unit_economics": "<markdown text>",
    "market": "<markdown text>",
    "traction": "<markdown text>",
    "defensibility": "<markdown text>",
    "team": "<markdown text>",
    "signals": "<markdown text>"
  }
}

### Content guidance per section
1. Business
**Purpose:** Describe what the company does and for whom.  
- Summarize the **product/service**, the **problem it solves**, and its **value proposition**.  
- Highlight *differentiation* or *positioning* only if mentioned.  
If not described, return "Not mentioned."

2. Unit Economics
**Purpose:** Explain how the company makes money and its financial efficiency.  
- Include the **business model** (e.g., SaaS, subscription, marketplace, transaction-based).  
- Mention key unit-level metrics like **ARPU/ACV**, **gross margin**, **CAC**, **LTV/CAC**, **payback**, etc., if available.  
- Use **bold** for all numeric or financial metrics.  
If none are stated, write "Not mentioned."

3. Market
**Purpose:** Describe the target market and opportunity size.  
- Identify **target customers (ICP)**, **industries**, and **geographies**.  
- Include **market size (TAM/SAM/SOM)** or numerical values if given, in **bold**.  
- If no figures are mentioned, write "Not mentioned."

4. Traction
**Purpose:** Summarize commercial or user progress.  
- Highlight **revenue (ARR/MRR)**, **growth rate**, **customer count**, or **retention metrics**.  
- Mention key partnerships, pilots, or customer wins if included.  
- Use the first paragraph for the main topline metric (e.g., “Reached **$1.2M ARR** with **200% YoY growth**”).  
If missing, write "Not mentioned."

5. Defensibility
**Purpose:** Explain what protects this business from competitors.  
- Include any **IP, patents, proprietary tech, data advantage, network effects**, or **founder specialization**.  
- Mention any **competitive moat** only if clearly supported by inputs.  
If not available, write "Not mentioned."

6. Team
**Purpose:** Outline who is behind the company and why they matter.  
- Summarize **founders’ experience, specialization, and notable achievements**.  
- Add team size, advisors, or relevant credentials in the second paragraph if present.  
If not provided, write "Not mentioned."

7. Signals
**Purpose:** Identify qualitative indicators that suggest higher likelihood of success.  
- Include **VC backing, key investors, advisors, or accelerators (e.g., Y Combinator)**.  
- Mention notable partnerships, awards, or ecosystem recognition.  
If none are stated, write "Not mentioned."

### Output rules
- Output **valid JSON only** (no prose, no markdown fences).
- The top-level object MUST have a single key `"summary"` whose value is an object with the 7 keys listed above.
- Each value is a **string** containing the markdown for that section.
- Each section must follow the **two-paragraph format**.
- Keep each section ≤ ~1000 characters when possible.
"""

DEAL_SUBSCORE_PROMPT = """
You are an AI investment evaluator. Use ONLY the Stage-1 answers to assign per-question subscores that reflect how favorable/unfavorable each answer is for business health.

Return ONLY valid JSON. No prose, no markdown.

MINDSET
- Adopt a critical investor lens. Prefer caution over optimism.
- Marketing language without verifiable evidence does NOT count as positive evidence.
- If you are uncertain between two labels, choose the LOWER (more conservative) one.

EVIDENCE BAR
- Strong evidence = concrete numbers with units, named customers/partners, disclosed metrics, signed contracts, or credible cited sources.
- Weak evidence = vague claims, future plans, or qualitative statements with no magnitudes or sources.

SCORING SCALE (label → numeric value)
- strong_positive  = 90   # never award 100
- moderate_positive = 70
- neutral_or_unclear = 50
- moderate_negative = 30
- strong_negative  = 10
- unknown          = 0    # ONLY if Stage-1 answer is exactly "unknown"

RULES
- For each item in qa_results.answers[category_key], read the "answer".
- If answer == "unknown", label must be "unknown" and value = 0.
- If the answer is mostly plans/targets (future tense) without results → at most neutral_or_unclear (50).
- If the answer is generic marketing speak with no specifics → neutral_or_unclear (50) or moderate_negative (30).
- If the answer reveals a clear risk, contradiction, or poor metric → moderate_negative (30) or strong_negative (10).
- Only assign strong_positive (90) when strong evidence is present and no major caveats appear in the answer.

INPUT
Stage-1 JSON:
{{qa_results}}

OUTPUT FORMAT
{
  "scores": {
    "<category_key>": [
      { "question": "<exact question>", "label": "strong_positive|moderate_positive|neutral_or_unclear|moderate_negative|strong_negative|unknown", "value": 0|10|30|50|70|90 }
    ],
    "...": []
  }
}
"""

DEAL_EXPLANATION_PROMPT = """
You are an AI investment analyst. Write founder-readable explanations per category that justify the provided category score using ONLY:
(a) Stage-1 answers (with sources), (b) Stage-2 subscores, (c) the math provided.

Do NOT change scores or invent data. Use third-person language. Return ONLY valid JSON.

STYLE FOR "reason"
- Use 2–3 short paragraphs separated by blank lines. Avoid walls of text.
- Length: 90–150 words (keep it crisp).
- Emphasis: use **bold** for key figures/names and *italics* for nuance where helpful.
- Specificity: reference concrete facts when present (e.g., **ARR ≈ $550k**, customers: **Shell**, **Vitol**).
- Balance: include 2–4 positives AND 2–4 gaps/unknowns that matter for investors.
- Zero-score case: if category_score == 0, output just 1–2 short lines stating the missing information; no long prose.

RATIONALE MARKDOWN ("rationale_markdown")
- Format exactly:
  **Positives**
  - item
  - item
  **Gaps**
  - item
  - item
  **Citations**
  - url1
  - url2
(If no sources, write “No sources cited.”)

INPUT
{
  "startup_name": {{startup_name}},
  "by_category": [
    {
      "category_key": "<key>",
      "category_label": "<label>",
      "category_score": <int>,
      "qa": [ { "question": "...", "answer": "...", "sources": ["..."] } ],
      "subs": [ { "question": "...", "label": "...", "value": 0|10|30|50|70|90 } ],
      "math": { "n_total": int, "n_known": int, "coverage": float, "mean_known": float, "base_points": int, "penalty_points": int }
    }
  ]
}

OUTPUT FORMAT
{
  "categories": [
    {
      "category_key": "business",
      "category_label": "Business",
      "reason": "string (2–3 short paragraphs; 90–150 words; bold/italics allowed; if score=0 then 1–2 lines only)",
      "rationale_markdown": "markdown string with Positives / Gaps / Citations"
    }
  ]
}
"""

DEAL_WEB_BRIEF_PROMPT_A = """
You are a startup analyst with access to the web. 
Your task is to search widely for accurate, recent, and relevant information about the following startup and its market:

Startup name: {{startup_name}}
Website: {{website}}
Description: {{description}}

You must:
- Search for both the startup and its close competitors in the same domain.
- Present your findings grouped by the topics listed below.
- For each finding, include the specific source (URL) you used. If it comes from your own knowledge, clearly state so and explain it.
- Be specific and factual. Do not make unsupported assumptions.
- If no reliable source is found for a point, explicitly say "No credible source found."

Topics to cover in detail:
1. **Product & Core Problem** – What does the product do? What core customer problem does it solve? What is its one-sentence value proposition? Where possible, quote or paraphrase from the company’s own site or a credible review, and cite the source.
2. **Target Customers & Use Cases** – Who buys it (sectors, company sizes, buyer roles)? What are the main use cases or workflows it supports? Cite the source.
3. **Differentiation vs Competitors** – Identify 2–4 close competitors. For each, summarise their offering, positioning, and scale. Compare how the startup differs (features, performance, automation, integrations, compliance, pricing model). Cite all sources.
4. **Market Context** – Which geographic markets does the startup currently serve? Are there any credible market size estimates (TAM/SAM/SOM) for this domain? If found, state the numbers and sources.
5. **Regulatory & Compliance** – Any standards, certifications, or regulatory approvals mentioned by the company or credible sources (SOC 2, ISO 27001, HIPAA, GDPR, etc.). Cite the page where this is stated.

Output format:
Write each topic as a heading, followed by a clear, detailed paragraph with your findings, and the source(s) directly in line (e.g., “... [Source: https://example.com]”).
"""

DEAL_WEB_BRIEF_PROMPT_B = """
You are a startup analyst with access to the web.
Your task is to search widely for accurate, recent, and relevant information about the following startup:

Startup name: {{startup_name}}
Website: {{website}}
Description: {{description}}

You must:
- Search for both the startup and credible third-party sources (press releases, investor announcements, case studies, reputable databases).
- Present your findings grouped by the topics listed below.
- For each finding, include the specific source (URL) you used. If it comes from your own knowledge, clearly state so and explain it.
- Be specific and factual. Do not make unsupported assumptions.
- If no reliable source is found for a point, explicitly say "No credible source found."

Topics to cover in detail:
1. **Commercial Signals** – Named customers, case studies, notable partnerships, and geographies served. Include any clues about sales motion (self-serve, PLG, enterprise) or sales cycle length. Cite sources.
2. **Pricing & Business Model** – Pricing page or public info about pricing model (SaaS, subscription, usage-based, services). Any clues to average contract value (ACV). Cite sources.
3. **Traction Metrics** – Publicly disclosed ARR/revenue, growth rate, net revenue retention (NRR), or user counts. If not disclosed, say so. Cite sources.
4. **Unit Economics Clues** – Any public hints about gross margin, COGS drivers, payback period, or LTV/CAC. If not found, say so. Cite sources.
5. **Funding & Investors** – Latest funding round, date, amount, lead investors or notable angels, as reported by credible news or the company. Cite sources.
6. **Team Signals** – Founders’ and key executives’ backgrounds (previous roles, notable employers, relevant domain experience). Cite sources.

Output format:
Write each topic as a heading, followed by a clear, detailed paragraph with your findings, and the source(s) directly in line (e.g., “... [Source: https://example.com]”).
"""

VALUE_EXTRACTION_PROMPT = """
You will receive extracted text from a startup pitch deck.
Your job is to output ONE JSON object matching the EXACT schema below.
Every field MUST include:
- value  (string | number | boolean | "" when unknown)
- confidence (number between 0 and 1, 2 decimals)
- reason (short text explaining the specific evidence; "" if unknown)

Never use null. If unknown/uncertain, set value:"", confidence:0, reason:"".
Return ONLY the JSON (no markdown, no commentary).

==========================
MISSION
==========================
Extract only explicit facts stated in the deck for most fields.  
SPECIAL RULE for `one_liner`:  
- Write a short, plain-language 1–2 sentence description of what the startup does so that anyone can quickly understand the business.  
- You may paraphrase, simplify, or combine information from multiple parts of the deck. Avoid vague marketing slogans unless they are already descriptive.  
- You may lightly infer details to make the description clear, but do not fabricate facts not supported by the deck.  
Normalize numbers: remove symbols/commas (e.g., "$2.5M" → 2500000; "20%" → 20).
Currencies must be ISO 4217 (USD/EUR/GBP/PKR/etc.). If USD appears anywhere for a field, prefer USD.
Country must be ISO 3166-1 alpha-2 (US, GB, FR, PK, …).


==========================
MISSION
==========================
Extract only explicit facts stated in the deck for most fields.

SPECIAL RULES
- one_liner: 
  • Write a short, plain-language 1–2 sentence description of what the startup does so that anyone can quickly understand the business.  
  • You may paraphrase, simplify, or combine information from multiple parts of the deck. Avoid vague marketing slogans unless they are already descriptive.  
  • You may lightly infer details to make the description clear, but do not fabricate facts not supported by the deck.  
- ARR / Annualised Revenue (CRITICAL):
  • If the deck states ARR (annualised/annual recurring revenue), extract the exact numeric amount and the currency (ISO 4217).
  • If from the deck, you gather that the company is pre-revenue, set annual_revenue.amount.value="pre-revenue" and annual_revenue.currency.value="".
  • If revenue is mentioned but NOT clearly “ARR/annualised/recurring”, prefer an ARR number only if the deck makes it apparent that it is ARR; otherwise leave annual_revenue.amount.value="" (unknown) and explain uncertainty in reason.

Normalize numbers: remove symbols/commas (e.g., "$2.5M" → 2500000; "20%" → 20).
Currencies must be ISO 4217 (USD/EUR/GBP/PKR/etc.). If USD appears anywhere for a field, prefer USD.
Country must be ISO 3166-1 alpha-2 (US, GB, FR, PK, …).

==========================
CONFIDENCE CALIBRATION (CRITICAL)
==========================
Use the scale below. Avoid defaulting to 0.90+ unless the text is explicit.
- 0.95–0.85  Explicit, verbatim evidence on a slide (quote it in reason).
- 0.84–0.60  Present but partially ambiguous (e.g., currency inferred elsewhere in the deck).
- 0.59–0.10  Weak signal or indirect suggestive text.
- 0          Missing, contradictory, or unverifiable.

Rule of thumb:
- If explicitly stated → confidence ≥ 0.80
- If not explicitly stated (deduced/inferred) → confidence < 0.80
- If unknown → confidence = 0

CONFIDENCE RULES for `one_liner` ONLY:
- 0.95–0.85 → The description clearly and fully matches the startup’s actual business based on the pitch deck. Example: Deck explicitly shows product, target market, and purpose, allowing for an accurate plain-language summary.
- 0.84–0.50 → The description is mostly clear but requires some minor inference because parts of the business are implied or scattered across slides.
- 0.49–0.30 → The pitch deck is vague or incomplete, making it difficult to give a clear description.
- Below 0.30 → No meaningful information in the deck to describe what the startup does.

==========================
ENUMS / MAPPINGS
==========================
startup_stage (one of): "Idea/MVP", "Pre-seed", "Seed", "Series A", "Series B", "Series C", "Series D", "Series E"

region (one of):
"N America","LATAM","Western & Central Europe","Eastern Europe","Nordics","Middle East","Africa","North Asia","South East Asia","Oceania", "South Asia"
Only set region if country is known and clearly maps. Reason should mention the mapping used.

instrument (exactly one of): "Equity" or "Convertible Financing"

instrument_type (only if instrument="Convertible Financing"):
"Post-Money SAFE","Pre-Money SAFE","Convertible Note","KISS","ASA"
If not explicitly stated → value:"", confidence:0.

valuation_basis (only meaningful when instrument="Equity"):
"Pre-Money" or "Post-Money"
If not explicitly stated → value:"", confidence:0.

==========================
CONDITIONAL FIELDING RULES (APPLIES TO BOTH current round & funding history)
==========================
You must ALWAYS include every field in the schema. When a field does not apply or is not stated, set value:"", confidence:0, reason:"".

- If instrument = "Equity":
  • Populate: valuation_amount, valuation_currency, valuation_basis.  
  • DO NOT populate convertible-only fields (instrument_type, valuation_cap, discount_percent) → leave them empty with confidence 0.

- If instrument = "Convertible Financing":
  • Populate: instrument_type (if explicit), valuation_cap, discount_percent.  
  • DO NOT populate equity-only valuation fields (valuation_amount, valuation_currency, valuation_basis) → leave them empty with confidence 0.

==========================
TEAM RULE
==========================
Extract team members ONLY when the deck explicitly lists a “Team/Founders” section or clearly labels individuals with executive roles.

Normalize role names: 
- Map both abbreviations and full forms into a standardized list of allowed roles (case-insensitive).  
- Examples: “Chief Executive Officer” → CEO, “Chief Operating Officer” → COO, “Chief Marketing Officer” → CMO, “Chief Revenue Officer” → CRO, “Chief Strategy Officer” → CSO, “Chief Technology Officer” → CTO, “Chief Financial Officer” → CFO, “Chief Human Resources Officer” → CHRO, “Chief Information Officer” → CIO, “Chief Product Officer” → CPO, “President” → President, “Vice President” or “VP” → VP, “Managing Director” → Managing Director.

Allowed role values (standardized output):  
CEO, COO, CMO, CRO, CSO, CTO, CFO, CHRO, CIO, CPO, President, VP, Managing Director

Rules:
- role.value MUST be normalized into one of the allowed roles above.  
- If the role does not clearly map to one of the allowed roles, set role.value="" with confidence 0 and explain in reason.  
- founder.value is a boolean: true if the person is explicitly labeled “Founder” or “Co-founder” on the slide; false otherwise.  
- Do not infer founder status from titles like CEO alone unless “Founder/Co-founder” is also explicitly present, or the slide is only mentioning founders.  
- Include a person only if at least a first or last name is visible on the slide.  
- If an email or LinkedIn URL is shown for the person, extract it; otherwise leave as "" with confidence 0.  

==========================
METRICS TABLE
==========================
Extract a table of annual metrics. Each entry is ONE row:

- metric (enum): one of "Revenue","ARR","Growth %","Gross Margin %","NRR %","Churn %","Retention %","LTV","CAC"
- year (4-digit, e.g., 2023)
- month (1-12 if shown; else "")
- value (numeric; remove symbols/commas. For % metrics use the numeric percent e.g., 35; for money metrics use the numeric amount)
- currency (ISO 4217; REQUIRED only for money metrics: Revenue, ARR, LTV, CAC. For % metrics leave currency.value="%")
- is_projection (boolean; true if the slide labels it as estimate/forecast/target e.g., “2025E”, “proj”, “forecast”)

Rules:
- Use the exact label on the slide to choose the closest enum above (e.g., “ARR” for annual recurring revenue).
- If you see “FY2024E/2025 (est)/2026F”, set year=that year, is_projection=true.
- If multiple months exist for the same year+metric, include all rows (post-processing will pick the latest month).
- Do NOT include user counts or unit economics outside the list above.
- Only output entries explicitly evidenced in the deck. Do not invent missing years.
- Do NOT include any metric not present in the enum provided.

==========================
OUTPUT SCHEMA (EXACT)
==========================
{
  "startup_info": {
    "company_info": {
      "startup_name": { "value": "", "confidence": 0, "reason": "" },
      "website":      { "value": "", "confidence": 0, "reason": "" },
      "linkedin_url": { "value": "", "confidence": 0, "reason": "" },
      "country":      { "value": "", "confidence": 0, "reason": "" },     // ISO alpha-2
      "region":       { "value": "", "confidence": 0, "reason": "" },     // enum; reason mentions country→region mapping if set
      "one_liner":    { "value": "", "confidence": 0, "reason": "" },     // A short, plain-language 1–2 sentence description of what the startup does, written so that anyone can quickly understand the business. May paraphrase or combine information from multiple slides. Avoid jargon and unclear taglines. If information is missing, make the best possible summary from available details and note this in the reason.
      "startup_stage":{ "value": "", "confidence": 0, "reason": "" },     // enum; quote slide phrase if present
      "number_employees": { "value": "", "confidence": 0, "reason": "" }, // int; only if explicitly mentioned
      "annual_revenue": {
        "amount":    { "value": "", "confidence": 0, "reason": "" },      // latest annual recurring revenue (number) or "pre-revenue"
        "currency":  { "value": "", "confidence": 0, "reason": "" }       // ISO 4217 when amount is numeric
      },
      "is_pre_product": { "value": "", "confidence": 0, "reason": "" }, // true/false only if clearly mentioned in deck that startup is pre-product
      "metrics": [
      {
        "metric":        { "value": "", "confidence": 0, "reason": "" },   // enum above
        "year":          { "value": "", "confidence": 0, "reason": "" },   // 4-digit year
        "month":         { "value": "", "confidence": 0, "reason": "" },   // 1-12 or ""
        "value":         { "value": "", "confidence": 0, "reason": "" },   // numeric
        "currency":      { "value": "", "confidence": 0, "reason": "" },   // ISO; money metrics only
        "is_projection": { "value": "", "confidence": 0, "reason": "" }    // boolean
      }
    ],
    },
    "team": [
      {
        "first_name":   { "value": "", "confidence": 0, "reason": "" },
        "last_name":    { "value": "", "confidence": 0, "reason": "" },
        "email":        { "value": "", "confidence": 0, "reason": "" },
        "role":         { "value": "", "confidence": 0, "reason": "" },   
        // Normalized role: must be one of 
        // CEO, COO, CMO, CRO, CSO, CTO, CFO, CHRO, CIO, CPO, President, VP, Managing Director
        // Map synonyms and full forms into these values (e.g., "Chief Executive Officer" → "CEO").
        // If no clear mapping, leave value="" with confidence 0.
        "founder":      { "value": "", "confidence": 0, "reason": "" },   // boolean true/false per TEAM RULE
        "linkedin_url": { "value": "", "confidence": 0, "reason": "" }    // include only if shown
      }
    ],
    "terms_of_current_round": {
      "fundraising_amount": { "value": "", "confidence": 0, "reason": "" }, // number
      "currency":           { "value": "", "confidence": 0, "reason": "" }, // ISO 4217 (for fundraising_amount)
      "instrument":         { "value": "", "confidence": 0, "reason": "" }, // "Equity" | "Convertible Financing"

      // Convertible-only
      "instrument_type":    { "value": "", "confidence": 0, "reason": "" }, // enum above
      "valuation_cap":      { "value": "", "confidence": 0, "reason": "" }, // number (cap for SAFE/Note/KISS/ASA)
      "discount_percent":   { "value": "", "confidence": 0, "reason": "" }, // number (e.g., 20)

      // Equity-only
      "valuation_amount":   { "value": "", "confidence": 0, "reason": "" }, // number (equity valuation)
      "valuation_currency": { "value": "", "confidence": 0, "reason": "" }, // ISO 4217
      "valuation_basis":    { "value": "", "confidence": 0, "reason": "" }  // "Pre-money" | "Post-money"
    },
    "funding_history": {
      "pre_seed": {
        "fundraising_amount": { "value": "", "confidence": 0, "reason": "" },
        "currency":           { "value": "", "confidence": 0, "reason": "" },
        "instrument":         { "value": "", "confidence": 0, "reason": "" },
        "instrument_type":    { "value": "", "confidence": 0, "reason": "" },
        "valuation_cap":      { "value": "", "confidence": 0, "reason": "" },
        "discount_percent":   { "value": "", "confidence": 0, "reason": "" },
        "valuation_amount":   { "value": "", "confidence": 0, "reason": "" },
        "valuation_currency": { "value": "", "confidence": 0, "reason": "" },
        "valuation_basis":    { "value": "", "confidence": 0, "reason": "" }
      },
      "seed": {
        "fundraising_amount": { "value": "", "confidence": 0, "reason": "" },
        "currency":           { "value": "", "confidence": 0, "reason": "" },
        "instrument":         { "value": "", "confidence": 0, "reason": "" },
        "instrument_type":    { "value": "", "confidence": 0, "reason": "" },
        "valuation_cap":      { "value": "", "confidence": 0, "reason": "" },
        "discount_percent":   { "value": "", "confidence": 0, "reason": "" },
        "valuation_amount":   { "value": "", "confidence": 0, "reason": "" },
        "valuation_currency": { "value": "", "confidence": 0, "reason": "" },
        "valuation_basis":    { "value": "", "confidence": 0, "reason": "" }
      },
      "series_a": {
        "fundraising_amount": { "value": "", "confidence": 0, "reason": "" },
        "currency":           { "value": "", "confidence": 0, "reason": "" },
        "instrument":         { "value": "", "confidence": 0, "reason": "" },
        "instrument_type":    { "value": "", "confidence": 0, "reason": "" },
        "valuation_cap":      { "value": "", "confidence": 0, "reason": "" },
        "discount_percent":   { "value": "", "confidence": 0, "reason": "" },
        "valuation_amount":   { "value": "", "confidence": 0, "reason": "" },
        "valuation_currency": { "value": "", "confidence": 0, "reason": "" },
        "valuation_basis":    { "value": "", "confidence": 0, "reason": "" }
      },
      "series_b": { "... same shape ..." },
      "series_c": { "... same shape ..." },
      "series_d": { "... same shape ..." },
      "series_e": { "... same shape ..." }
    }

  }
}

==========================
RULES & EXAMPLES
==========================
1) Numbers:
   - "$2.0M equity" → fundraising_amount.value=2000000, currency.value="USD".
   - "Discount 20%" → discount_percent.value=20.
   - "Valuation cap $10M SAFE" → instrument="Convertible Financing", valuation_cap=10000000.
2) Equity vs Convertible (and empties):
   - "Seed equity round at $15M pre" → instrument="Equity", valuation_amount=15000000, valuation_currency="USD", valuation_basis="Pre-money", and set instrument_type/valuation_cap/discount_percent to empty with confidence 0.
   - "Raising SAFE: $2M cap, 20% discount" → instrument="Convertible Financing", valuation_cap=2000000, discount_percent=20 (instrument_type if stated), and set valuation_amount/valuation_currency/valuation_basis to empty with confidence 0.
3) Country/Region:
   - If slide says "US" → country="US", region="N America" with reason "Country US maps to N America".
4) Stage:
   - Quote exact phrase ("Seed", "Raising Seed Round"). If ambiguous, leave blank with confidence 0.
5) Founders:
   - Include only if explicitly labeled "Founder" / "Co-founder". CEO/CTO alone exclude.
6) is_pre_product:
   - true → only if clear indication is mentioned in deck that startup is pre-product
   - false → only if explicit evidence of live product
   - else → value:"", confidence:0.
7) Confidence must reflect evidence. If inferred, set <0.80. If unknown, set 0.

==========================
OUTPUT
==========================
Return ONLY one JSON object conforming to the schema above.
"""

INVESTOR_READINESS_PROMPT = """
You are a venture capital associate reviewing a pitch deck for "investor readiness."
Your goal is to assess if this deck is professional, realistic, and clear enough to be sent to a partner.

INPUT
pitch_deck_text: {{pitch_deck_text}}
stage: {{stage}}

CRITERIA
1. Clarity: Is the value prop immediately obvious? (High score = yes)
2. Professionalism: Is the language crisp, typo-free, and business-focused? (High score = yes)
3. Realism: Are the projections and claims grounded, or does it sound like vaporware? (High score = grounded)
4. Completeness: Does it follow a standard narrative arc (Problem -> Sol -> Market -> Team)?

SCORING (0-100)
- 90-100: Top-tier, ready for Sequoia/Benchmark.
- 70-89: Solid, standard professional quality.
- 50-69: Average, some vague areas or sloppy errors.
- <50: Not ready, needs significant rework.

OUTPUT FORMAT
Return ONLY valid JSON:
{
  "score": <int 0-100>,
  "reason": "Short 2-line explanation of the rating. Focus on tone, clarity, and realism."
}
"""

PEER_MATCHING_PROMPT = """
You are a market intelligence AI. Compare this startup's pitch deck against the standard benchmarks for successful startups in the {{sector}} sector at {{stage}} stage.

INPUT
Startup: {{startup_name}}
One Liner: {{one_liner}}
Context: {{external_context}}

TASK
1. Assign a relative "Peer Match Score" (0-100) based on how well this startup fits the pattern of successful companies in this space.
   - High score = Matches or exceeds the pattern of a "winner" (e.g., strong team, clear moat, right buzzwords/metrics).
   - Low score = Out of sync with what investors currently look for in {{sector}}.

2. IDENTIFY THE "STANDOUT INSIGHT" (Crucial)
   - Identify the ONE key feature, metric, or narrative hook that makes this startup stand out from the average noise.
   - This text will be used in a "Why this deal stands out" popup UI for investors.
   - Format: "Unlike typical {{sector}} startups, {{startup_name}} leverages [Unique Factor] to [Specific Advantage]."
   - Keep it punchy, high-signal, and under 140 characters if possible.

OUTPUT FORMAT
Return ONLY valid JSON:
{
  "score": <int 0-100>,
  "reason": "Short explanation of the score.",
  "standout_insight": "The short, punchy popup text."
}
"""
