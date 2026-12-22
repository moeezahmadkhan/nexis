// src/services/dealService.ts
import { api, apiForm } from './api';
import { CategoryKey } from '@/types/scoring';
export type PitchDeckStatus = 'pending' | 'unverified' | 'verified' | 'failed';

export interface PitchDeckRow {
  id: string;
  status: PitchDeckStatus;
  file_name?: string | null;
  file_url?: string | null;
  file_type?: 'pdf' | 'ppt' | 'pptx' | 'link' | null;
  source_type?: 'file' | 'url' | null;
  parsed_data_json?: any | null;
  error_message?: string | null;
  created_at?: string;
  updated_at?: string;
}

export type DriveAccessRole = 'reader' | 'commenter' | 'writer' | 'organizer';
export interface DataroomAccessResp {
  has_access: boolean;
  role: DriveAccessRole | null;
  url: string | null;           // the folder URL we tested
  source?: 'startup' | 'ours' | null; // optional (if your API returns it)
}

export interface CreateUploadSessionResp {
  deck_id: string;
  upload_init_url: string;  // GCS "resumable init" URL
  object_url: string;       // public GCS object URL for the file
}

export interface CompleteUploadResp {
  ok: boolean;
}

export type UploadProgressHandler = (info: {
  loaded: number;
  total: number;
  pct: number; // 0..100
  chunkBytes?: number;
}) => void;

export interface UploadFileResp {
  id: string;
  status: PitchDeckStatus;
  file_name?: string;
}
export interface UploadLinkResp {
  id: string;
  status: PitchDeckStatus;
  file_url?: string;
}

export interface SubSectorOption {
  id: string;
  name: string;
  denormalized_name: string;
}

export interface SectorOption {
  id: string;
  name: string;
  denormalized_name: string;
  subSectors: SubSectorOption[];
}

export const DEAL_PIPELINE_STAGES = [
  "New Deal",
  "In Review",
  "In Diligence",
  "Funding/Investment",
  "Closed",
  "Dropped",
] as const;

export type ShareOpts = {
  recommendToOthers?: boolean;
  currency?: string;
};

type StartUploadResp = { deck_id: string; start_url: string; public_url: string };

export interface DealListItemDto {
  id: string;
  startup_id: string;
  startup_name: string | null;
  one_liner: string | null;
  country: string | null;
  region: string | null;
  is_pre_product: boolean | null;
  sector_id: string | null;
  sector_name: string | null;
  tags: string[] | null;

  diligence_stage: string | null;   // Pipeline Stage (will be normalized)
  funding_goal_usd: string | null;  // for display we compute K/M
  stage: string | null;             // Funding round stage (Seed, A, …)
  last_updated: string;

  annual_revenue_usd?: string | null;       // e.g., "Pre-revenue", "$0–$100k"
  is_currently_raising?: boolean | null;    // founder fundraising flag
  ai_score?: number | null;                 // latest AI overall score (0–100)
  founder_user_id?: string | null;          // to mark “Mine”
  uploaded_by_user_id?: string | null;      // to mark “Uploaded by me”
}

export interface MoneyCell {
  value: number | null;
  value_usd: number | null;
}

export type MetricCellValue = number | null | MoneyCell;

export interface MetricMatrixRow {
  year: number | null;
  is_projection: boolean | null;
  cells: Record<string, MetricCellValue>;
}
export interface MetricMatrix {
  columns: string[];
  rows: MetricMatrixRow[];
}

/** legacy (old backend) — keep for backward compat with any old data */
export interface MetricRowDto {
  metric: string;
  year: number;
  amount: number;
  currency?: string;
  stage_or_round?: string;
}

export function isMoneyCell(v: MetricCellValue): v is MoneyCell {
  return v !== null && typeof v === 'object' && 'value' in v && 'value_usd' in v;
}

export interface FundingRoundDto {
  id: string;
  round_type: RoundTypeFE | null;
  fundraising_amount: string | null;        // raw, in deal currency
  fundraising_amount_usd: string | null;    // converted
  instrument: FundingInstrumentFE | null;
  instrument_type: ConvertibleInstrumentTypeFE | null;
  valuation_amount: string | null;          // raw, in deal currency
  valuation_amount_usd: string | null;      // converted
  valuation_basis: ValuationBasisFE | null;
  valuation_cap: string | null;             // raw, in deal currency
  valuation_cap_usd: string | null;         // converted
  discount_percent: number | null;
  created_at: string;
  updated_at: string;
}

// What DealHeaderSection needs for a round, in one object
export type HeaderRoundMap = {
  id: string | null;
  // Raw (OPTIONAL) if header wants to deep-link / reuse later
  raw?: FundingRoundDto | null;

  // Canonical fields (raw-ish)
  round_type: string | null;            // "seed" | "series_a" | ...
  instrument: string | null;            // "equity" | "convertible_financing"
  instrument_type: string | null;       // SAFE/Note/etc (nullable)
  valuation_amount_usd: string | null;  // equity-only
  valuation_basis: string | null;       // "pre_money" | "post_money"
  valuation_cap_usd: string | null;     // convertible-only
  fundraising_amount_usd: string | null;
  discount_percent: number | null;
  updated_at: string | null;
  created_at: string | null;

  // Derived, presentation-ready (header can render directly)
  stageDisplay: string | null;          // e.g. "Seed"
  typeDisplay: string | null;           // e.g. "Equity" / "Convertible Instrument"
  dateDisplay: string | null;           // e.g. "Nov 2025"
  valuationDisplay: string | null;      // "$12.5M (Pre-money)" OR "$8M cap"
  dateQuarterDisplay: string | null;    // e.g. "Q4 2025"
  valuationAmountDisplay: string | null;     // e.g. "$12.5M"
  valuationQualifierDisplay: string | null;  // e.g. "Pre-money" / "Post-money" / "cap"
  amountDisplay: string | null;         // "$500K"
};


export interface StartupSummaryDto {
  business?: string | null;
  unit_economics?: string | null;
  market?: string | null;
  traction?: string | null;
  defensibility?: string | null;
  team?: string | null;
  signals?: string | null;
}

export interface DealDetailDto {
  id: string;
  diligence_stage: string | null;
  pitch_deck_file_url: string | null;
  pitch_deck_id: string | null;
  pitch_deck_status?: PitchDeckStatus | null;
  open_to_recommendations: boolean;
  created_at: string;
  updated_at: string;
  currency: string;
  fx_as_of_date: string | null;

  startup: {
    id: string;
    name: string | null;
    website: string | null;
    country: string | null;
    region: string | null;
    one_liner: string | null;
    sector: { id: string | null; name: string | null; denormalized_name: string | null } | null;
    sub_sector: { id: string | null; name: string | null; denormalized_name: string | null } | null;
    tags: string[] | null;
    linkedin_url: string | null;
    is_pre_product: boolean | null;
    number_employees: string | null;
    our_dataroom_url: string | null;
    startup_dataroom_url: string | null;
    annual_revenue: string | null;
    annual_revenue_usd: string | null;
    metrics: MetricMatrix | null;
    company_summary: StartupSummaryDto | null;
    founder_user_id: string | null;
  };
  team: Array<{
    id: string;
    first_name: string;
    last_name: string;
    email: string;
    role: string;
    founder: boolean | null;
    linkedin_url: string | null;
    is_registered?: boolean;
    access_role?: 'editor' | 'viewer';
  }>;
  current_round: FundingRoundDto | null;
  funding_rounds: FundingRoundDto[];
  my_in_pipeline: boolean | null,
  my_pipeline_stage: string | null,
  my_pipeline_id: string | null
  founder_is_fundraising: boolean | null
  founder_is_verified: boolean | null
  analytics_approved?: boolean
}

export type FundingInstrumentFE = 'equity' | 'convertible_financing';
export type ConvertibleInstrumentTypeFE =
  | 'post_money_safe' | 'pre_money_safe' | 'convertible_note' | 'kiss' | 'asa';
export type RoundTypeFE = 'idea_mvp' | 'pre_seed' | 'seed' | 'series_a' | 'series_b' | 'series_c' | 'series_d' | 'series_e';
export type ValuationBasisFE = 'pre_money' | 'post_money';

const toYesNo = (v: boolean | null | undefined) =>
  v === true ? 'Yes' : v === false ? 'No' : '—';


// --- Deal Scoring DTOs ---

export type DealScoreOrigin = 'ai' | 'investor';
export type DealScoreStatus = 'pending' | 'processing' | 'completed' | 'failed' | 'none';

export interface DealScoreItemDtoFE {
  category_key: string;
  category_label: string;
  score: number;                // 0–100
  reason: string | null;
  answers?: Record<string, any> | null; // Stage-1 answers snapshot for the category
}
export interface ScoreStatusResponse {
  status: DealScoreStatusDtoFE; // 'none' | 'pending' | 'processing' | 'completed' | 'failed'
}


export interface DealScoreDtoFE {
  id: string;
  investorName: string;
  organizationName: string;
  deal_id: string;
  origin: DealScoreOrigin;
  status: Exclude<DealScoreStatus, 'none'>; // backend won't store 'none'
  overall_score: number | null;
  created_by?: string | null;
  created_at: string;
  updated_at: string;
  items?: DealScoreItemDtoFE[];
}

export const DEAL_SCORE_STATUS = {
  NONE: 'none',
  PENDING: 'pending',
  PROCESSING: 'processing',
  COMPLETED: 'completed',
  FAILED: 'failed',
} as const;

export type DealScoreStatusDtoFE =
  typeof DEAL_SCORE_STATUS[keyof typeof DEAL_SCORE_STATUS];

export interface StartDealScoringResp {
  score_id: string;
  status: 'pending' | 'processing';
}


export interface UpdateContactPatch {
  id?: string;
  _delete?: boolean;
  first_name?: string | null;
  last_name?: string | null;
  email?: string | null;
  linkedin?: string | null;
  role?: string | null;
}

export interface UpdateStartupPatch {
  name?: string | null;
  website?: string | null;
  country?: string | null;
  region?: string | null;
  one_liner?: string | null;
  sector_id?: string | null;
  sub_sector_id?: string | null;
  linkedin_url?: string | null;
  is_pre_product?: boolean | null;
  number_employees?: string | null;
  startup_dataroom_url?: string | null;
  our_dataroom_url?: string | null;
  annual_revenue_usd?: string | null;
  tags?: string[] | null;

  /** send the normalized matrix shape (numbers or nulls; strings ok—BE sanitizes) */
  metrics?: MetricMatrix | any;

  contacts?: UpdateContactPatch[];
}

export interface UpdateFundingRoundPatch {
  id?: string;
  _delete?: boolean;
  set_current?: boolean;

  round_type?: RoundTypeFE | null;
  instrument?: FundingInstrumentFE | null;
  instrument_type?: ConvertibleInstrumentTypeFE | null;

  fundraising_amount_usd?: number | string | null;
  valuation_cap_usd?: number | string | null;
  discount_percent?: number | string | null;

  valuation_amount_usd?: number | string | null;
  valuation_basis?: ValuationBasisFE | null;
}

export interface UpdateTeamPatch {
  id?: string;
  _delete?: boolean;
  first_name?: string | null;
  last_name?: string | null;
  role?: string | null;
  email?: string | null;
  linkedin_url?: string | null;
  founder?: boolean | null;
  access_role?: 'editor' | 'viewer';
}

export interface UpdateDealPatch {
  diligence_stage?: string | null;
  startup?: UpdateStartupPatch;
  funding_rounds?: UpdateFundingRoundPatch[];
  open_to_recommendations?: boolean;
  current_round_id?: string | null;
  team?: UpdateTeamPatch[];
  pitch_deck_id?: string | null;
}

export interface DealListItemWithMyFieldsDto extends DealListItemDto {
  my_is_owner: boolean;                   // I'm the founder/owner
  my_is_uploader: boolean;                // I uploaded the deck
  my_in_pipeline: boolean;                // I've added to "My Deals"
  my_pipeline_stage: string | null;       // my personal pipeline stage (if any)
  my_pipeline_id: string | null;          // investor_deals.id (if any)
}

// Small helpers for new endpoints
export interface UpdatePipelineStageResp {
  status: 'ok';
  from: string | null;
  to: string;
}

export interface AddToMyPipelineResp {
  investor_deal_id: string;              // id of investor_deals row
  stage?: string | null;                 // initial stage (optional)
}

/** K/M formatter (closest readable unit). Examples: 1234 -> "1.2K", 1500000 -> "1.5M" */
function toKM(value: number | string | null | undefined): string | null {
  if (value == null) return null;
  const n = typeof value === 'string' ? Number(value) : value;
  if (!isFinite(n as number)) return null;

  const abs = Math.abs(n as number);
  // Prefer M when it’s at least ~1M, otherwise K (allow 0.xK for sub-1k)
  if (abs >= 1_000_000) {
    const m = (n as number) / 1_000_000;
    return `$${m.toFixed(m >= 10 ? 1 : 2).replace(/\.0+$/, '')}M`;
  }
  const k = (n as number) / 1_000;
  return `$${k.toFixed(k >= 10 ? 1 : 2).replace(/\.0+$/, '')}K`;
}

export function normalizeFundingStage(raw?: string | null): string | null {
  if (!raw) return null;
  const s = String(raw).trim().toLowerCase()
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  // map common variants to canonical labels
  if (/(pre\s*seed|preseed)/.test(s)) return "Pre Seed";
  if (/^seed$/.test(s)) return "Seed";
  if (/series\s*a/.test(s)) return "Series A";
  if (/series\s*b/.test(s)) return "Series B";
  if (/series\s*c/.test(s)) return "Series C";
  if (/series\s*d/.test(s)) return "Series D";
  if (/series\s*e/.test(s)) return "Series E";
  if (/(angel|pre-?angel)/.test(s)) return "Angel";
  return raw; // leave as-is if no mapping
}

function normalizePipelineStage(raw?: string | null): string | null {
  if (!raw) return null;
  const s = String(raw).trim().toLowerCase();

  if (s.includes("new")) return "New Deal";
  if (s.includes("review")) return "In Review";
  if (s.includes("diligence")) return "In Diligence";
  if (s.includes("fund") || s.includes("invest")) return "Funding/Investment";
  if (s.includes("close")) return "Closed";
  if (s.includes("drop") || s.includes("reject")) return "Dropped";
  return raw; // fallback
}
const ALLOWED_STATUSES = ['none', 'pending', 'processing', 'completed', 'failed'] as const;

function normalizeStatus(s: unknown): DealScoreStatusDtoFE {
  const norm = (s ?? '').toString().trim().toLowerCase();
  return (ALLOWED_STATUSES as readonly string[]).includes(norm)
    ? (norm as DealScoreStatusDtoFE)
    : DEAL_SCORE_STATUS.NONE;
}

async function checkFounderUploadEligibility() {
  return api<{ hasAny: boolean; rows: Array<{ deal_id: string; startup_id: string; startup_name: string; website: string | null }> }>(
    '/pitch-deck/upload-eligibility', // GET or POST; your BE can serve either
    { method: 'GET' }
  );
}

export type UploadEligibilityRow = {
  source: 'deal' | 'invite';
  startup_id: string | null;
  startup_name: string | null;
  website: string | null;
  // deal-linked fields
  deal_id?: string;
  // invite-linked fields
  invite_id?: string;
  deck_id?: string | null;
};

export async function getUploadEligibility(opts?: { email?: string }) {
  const qs = opts?.email ? `?email=${encodeURIComponent(opts.email)}` : '';

  return api<{
    eligible: boolean;
    hasDeals: boolean;
    hasPendingInvite: boolean;
    counts: { deals: number; pendingInvites: number };
    reasons: string[];
    deals: UploadEligibilityRow[];          // <-- added
  }>(`/pitch-deck/upload-eligibility${qs}`, { method: 'GET' });
}


async function startResumableUpload(filename: string, mime: string) {
  return api<{ deck_id: string; start_url: string }>(
    '/pitch-deck/upload-start',
    { method: 'POST', body: { filename, mime } }
  );
}

async function startSignedUpload(filename: string, mime: string, sizeBytes: number): Promise<StartUploadResp> {
  return api<StartUploadResp>('/pitch-deck/upload-start', {
    method: 'POST',
    body: { filename, mime, sizeBytes },
  });
}

async function uploadPitchDeckViaSignedUrl(
  file: File,
  opts: { onProgress?: UploadProgressHandler } = {}
): Promise<{ deckId: string }> {
  const { deck_id, start_url } = await startSignedUpload(file.name, file.type || 'application/pdf', file.size);

  // Local fallback: if start_url contains our custom endpoint, it's a multipart POST
  if (start_url.includes('/upload-local/')) {
    const fd = new FormData();
    fd.append('file', file);
    // Simulate some progress since fetch doesn't support it natively
    opts.onProgress?.({ loaded: 10, total: 100, pct: 10 });
    // apiForm prepends BASE_URL, so we extract the relative path
    const path = start_url.split('/pitch-deck/')[1];
    await apiForm(`/pitch-deck/${path}`, fd);
    opts.onProgress?.({ loaded: 100, total: 100, pct: 100 });
  } else {
    // Standard GCS resumable PUT
    await uploadResumable(file, start_url, (pct) => opts.onProgress?.({ loaded: pct, total: 100, pct }));
  }

  await completeSignedUpload(deck_id);
  return { deckId: deck_id };
}


const MAX_BYTES = 100 * 1024 * 1024; // 100 MB

async function uploadResumable(
  file: File,
  sessionUrl: string,
  onProgress?: (pct: number) => void
) {
  if (file.size > MAX_BYTES) {
    throw new Error('File too large (max 100 MB)');
  }

  const chunkSize = 8 * 1024 * 1024; // 8MB
  let offset = 0;

  async function queryOffset() {
    const res = await fetch(sessionUrl, {
      method: 'PUT',
      headers: { 'Content-Range': `bytes */${file.size}` }
    });
    if (res.status === 308) {
      const range = res.headers.get('Range'); // e.g., "bytes=0-8388607"
      if (range) offset = parseInt(range.split('-')[1], 10) + 1;
    } else if (res.ok) {
      offset = file.size; // already complete
    } else if (res.status === 404) {
      throw new Error('Upload session expired—start a new upload');
    }
  }

  function sendChunk(chunk: Blob, start: number, end: number): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('PUT', sessionUrl, true);
      xhr.setRequestHeader('Content-Type', file.type || 'application/pdf');
      xhr.setRequestHeader('Content-Range', `bytes ${start}-${end - 1}/${file.size}`);

      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable && onProgress) {
          const sent = start + e.loaded;
          onProgress(Math.round((sent / file.size) * 100));
        }
      };

      xhr.onreadystatechange = () => {
        if (xhr.readyState !== 4) return;
        if (xhr.status === 308) { resolve(); }                 // continue
        else if (xhr.status === 200 || xhr.status === 201) { resolve(); } // finished
        else reject(new Error(`Chunk failed: ${xhr.status} ${xhr.responseText || ''}`));
      };

      xhr.onerror = () => reject(new Error('Network error'));
      xhr.send(chunk);
    });
  }

  while (offset < file.size) {
    const end = Math.min(offset + chunkSize, file.size);
    const chunk = file.slice(offset, end);

    let attempt = 0;
    while (true) {
      try {
        await sendChunk(chunk, offset, end);
        offset = end; // advance on success
        break;
      } catch (err) {
        attempt += 1;
        if (attempt >= 5) throw err;

        // backoff: 500ms, 1s, 2s, 4s
        const delay = 500 * Math.pow(2, attempt - 1);
        await new Promise(r => setTimeout(r, delay));

        // resync with server offset before retrying next loop
        await queryOffset();

        // If server says we're already beyond this chunk, skip it.
        if (offset >= end) break;
      }
    }
  }

  if (onProgress) onProgress(100);
}



// Step 3: tell backend to continue (it will fetch from GCS and submit to ML)
async function completeSignedUpload(deckId: string) {
  return api<{ ok: true; deck_id: string }>(
    `/pitch-deck/upload-complete/${encodeURIComponent(deckId)}`,
    { method: 'POST' }
  );
}

async function completeResumable(deckId: string) {
  return api<{ ok: true; deck_id: string }>(`/pitch-deck/upload-complete/${encodeURIComponent(deckId)}`, { method: 'POST' });
}

async function scoreDeal(deckId: string) {
  return api<{ score_id: string; status: string }>(`/pitch-deck/${encodeURIComponent(deckId)}/score`, {
    method: 'POST',
  });
}


export const dealService = {
  async uploadFile(file: File) {
    const fd = new FormData();
    fd.append('file', file, file.name);
    return apiForm<UploadFileResp>('/pitch-deck/upload-file', fd);
  },

  async uploadLink(args: { url: string; link_type?: string; filename_hint?: string }) {
    return api<UploadLinkResp>('/pitch-deck/upload-link', { method: 'POST', body: args });
  },

  async deletePitchDeck(id: string) {
    return api<{ deleted: boolean }>(`/pitch-deck/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },

  scoreDeal,

  checkFounderUploadEligibility,
  getUploadEligibility,

  async getPitchDeck(id: string) {
    return api<PitchDeckRow>(`/pitch-deck/${id}`);
  },

  async updateDeal(id: string, patch: UpdateDealPatch): Promise<DealDetailDto> {
    return api<DealDetailDto>(`/deal/${id}`, {
      method: 'PUT',
      body: patch,
    });
  },

  async getInvestorNotes(dealId: string): Promise<{ investor_name: string; note: string }[]> {
    return api<{ investor_name: string; note: string }[]>(`/deal/${encodeURIComponent(dealId)}/investor-notes`);
  },

  async getAllDeals(): Promise<Array<
    DealListItemWithMyFieldsDto & {
      funding_goal_display: string | null;
      fundraising_display: 'Yes' | 'No' | '—';
    }
  >> {
    const rows = await api<DealListItemWithMyFieldsDto[]>('/deal/all');
    return rows.map(r => ({
      ...r,
      // keep your existing display/normalization behavior
      stage: normalizeFundingStage(r.stage),
      diligence_stage: normalizePipelineStage(r.diligence_stage),
      funding_goal_display: toKM(r.funding_goal_usd),
      fundraising_display: toYesNo(r.is_currently_raising),
    }));
  },

  /** Founder/Admin: update the *deal-level* pipeline (deals.diligence_stage). */
  async updateDealPipelineStage(
    dealId: string,
    stage: typeof DEAL_PIPELINE_STAGES[number],
    note?: string
  ): Promise<UpdatePipelineStageResp> {
    return api<UpdatePipelineStageResp>(`/deal/${encodeURIComponent(dealId)}/pipeline-stage`, {
      method: 'PUT',
      body: { stage, note },
    });
  },


  async pollPitchDeck(id: string, opts: { intervalMs?: number; timeoutMs?: number; signal?: AbortSignal } = {}) {
    const intervalMs = opts.intervalMs ?? 2000;
    const timeoutMs = opts.timeoutMs ?? 1200000;
    const start = Date.now();
    while (true) {
      if (opts.signal?.aborted) throw new Error('Polling aborted');
      const row = await dealService.getPitchDeck(id);
      if (row.status === 'unverified' || row.status === 'failed') return row;
      if (Date.now() - start > timeoutMs) throw new Error('Timed out waiting for processing');
      await new Promise(r => setTimeout(r, intervalMs));
    }
  },

  /**
   * Step 1: Ask the backend for a GCS resumable upload session.
   * Returns { deck_id, upload_init_url, object_url }.
   */
  async createUploadSession(file: File) {
    return api<CreateUploadSessionResp>('/pitch-deck/upload-session', {
      method: 'POST',
      body: {
        fileName: file.name,
        contentType: file.type || 'application/pdf',
      },
    });
  },

  /**
   * Step 2 (A): Start the resumable session (POST to upload_init_url) and
   * return the session location URL (from the Location header).
   * You usually don’t need to call this directly—use uploadFileResumable() below.
   */
  async startGcsResumable(upload_init_url: string, contentType: string) {
    const res = await fetch(upload_init_url, {
      method: 'POST',
      headers: {
        'x-goog-resumable': 'start',
        'Content-Type': contentType || 'application/pdf',
      },
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      throw new Error(`Failed to init GCS resumable: ${res.status} ${txt}`);
    }
    const sessionUrl = res.headers.get('Location');
    if (!sessionUrl) throw new Error('Missing GCS resumable session Location header');
    return sessionUrl;
  },

  /**
   * Step 2 (B): Upload the file in chunks (default 5 MB) to the resumable session URL.
   * Emits progress via onProgress (optional).
   * Returns the final Response.
   *
   * NOTE: Uses fetch with chunked PUTs and Content-Range (resumable-friendly).
   */
  async putFileToGcsResumable(
    sessionUrl: string,
    file: File,
    opts: { chunkSize?: number; onProgress?: UploadProgressHandler } = {}
  ) {
    const chunkSize = opts.chunkSize ?? 5 * 1024 * 1024; // 5 MB
    const total = file.size;
    let offset = 0;
    const onProgress = opts.onProgress;

    while (offset < total) {
      const end = Math.min(offset + chunkSize, total);
      const chunk = file.slice(offset, end);
      const contentRange = `bytes ${offset}-${end - 1}/${total}`;

      const res = await fetch(sessionUrl, {
        method: 'PUT',
        headers: {
          'Content-Type': file.type || 'application/octet-stream',
          'Content-Range': contentRange,
        },
        body: chunk,
      });

      // 308: incomplete; 200/201: finished
      if (!(res.status === 308 || res.ok)) {
        const text = await res.text().catch(() => '');
        throw new Error(`GCS chunk upload failed: ${res.status} ${text}`);
      }

      offset = end;

      if (onProgress) {
        onProgress({
          loaded: offset,
          total,
          pct: Math.round((offset / total) * 100),
          chunkBytes: chunk.size,
        });
      }

      // If completed (200 or 201), return
      if (res.ok && offset >= total) {
        return res;
      }
    }

    // A safety return; normally we exit above on res.ok.
    return new Response(null, { status: 200 });
  },

  /**
   * Step 3: Tell the backend the object is in GCS so it can send to ML.
   */
  async completeUpload(deckId: string) {
    return api<CompleteUploadResp>(`/pitch-deck/complete/${encodeURIComponent(deckId)}`, {
      method: 'POST',
    });
  },

  /**
   * High-level convenience:
   * Creates a session → uploads in chunks to GCS → completes → returns { deckId }
   * Optionally, pass onProgress to receive upload progress (0..100).
   */
  async uploadPitchDeckResumable(
    file: File,
    opts: { onProgress?: UploadProgressHandler; chunkSize?: number } = {}
  ): Promise<{ deckId: string }> {
    // 1) Session
    const { deck_id, upload_init_url } = await dealService.createUploadSession(file);

    // Local fallback
    if (upload_init_url.includes('/upload-local/')) {
      const fd = new FormData();
      fd.append('file', file);
      opts.onProgress?.({ loaded: 10, total: 100, pct: 10 });
      const path = upload_init_url.split('/pitch-deck/')[1];
      await apiForm(`/pitch-deck/${path}`, fd);
      opts.onProgress?.({ loaded: 100, total: 100, pct: 100 });
      await dealService.completeUpload(deck_id);
      return { deckId: deck_id };
    }

    // 2) Start resumable
    const sessionUrl = await dealService.startGcsResumable(
      upload_init_url,
      file.type || 'application/pdf'
    );
    // 3) Upload file
    await dealService.putFileToGcsResumable(sessionUrl, file, {
      chunkSize: opts.chunkSize,
      onProgress: opts.onProgress,
    });
    // 4) Complete on backend
    await dealService.completeUpload(deck_id);
    return { deckId: deck_id };
  },

  async updatePitchDeckResumable(
    deckId: string,
    file: File,
    opts: { onProgress?: UploadProgressHandler; chunkSize?: number } = {}
  ): Promise<{ deckId: string }> {
    // 1) Session
    const { start_url } = await api<{ deck_id: string; start_url: string }>(
      `/pitch-deck/upload-update/${encodeURIComponent(deckId)}`,
      {
        method: 'POST',
        body: {
          filename: file.name,
          mime: file.type || 'application/pdf',
          sizeBytes: file.size,
        },
      }
    );

    // Local fallback
    if (start_url.includes('/upload-local/')) {
      const fd = new FormData();
      fd.append('file', file);
      opts.onProgress?.({ loaded: 10, total: 100, pct: 10 });
      const path = start_url.split('/pitch-deck/')[1];
      await apiForm(`/pitch-deck/${path}`, fd);
      opts.onProgress?.({ loaded: 100, total: 100, pct: 100 });
      await completeSignedUpload(deckId);
      return { deckId };
    }

    // 2) Start resumable
    const sessionUrl = await dealService.startGcsResumable(
      start_url,
      file.type || 'application/pdf'
    );
    // 3) Upload file
    await dealService.putFileToGcsResumable(sessionUrl, file, {
      chunkSize: opts.chunkSize,
      onProgress: opts.onProgress,
    });
    // 4) Complete on backend
    await completeSignedUpload(deckId);
    return { deckId };
  },

  // Connections
  async createConnectionRequest(dealId: string, message: string, intent: string) {
    return api('/connections/request', {
      method: 'POST',
      body: { dealId, message, intent },
    });
  },

  async getIncomingRequests() {
    return api<any[]>('/connections/incoming');
  },

  async getSentRequests() {
    return api<any[]>('/connections/sent');
  },

  async getMyConnections() {
    return api<any[]>('/connections/active');
  },

  async getHasUnreadConnections() {
    return api<{ has_unread: boolean }>('/connections/unread');
  },

  async acceptRequest(requestId: string) {
    return api(`/connections/${requestId}/accept`, { method: 'POST' });
  },

  async declineRequest(requestId: string) {
    return api(`/connections/${requestId}/decline`, { method: 'POST' });
  },

  async createConnectionFromEmail(body: { token: string }) {
    return api('/connections/from-email', {
      method: 'POST',
      body,
    });
  },

  async sendMessage(connectionId: string, content: string) {
    return api<any>('/messages', {
      method: 'POST',
      body: { connectionId, content },
    });
  },

  async getMessages(connectionId: string, limit = 50, offset = 0) {
    return api<any[]>(`/messages/${connectionId}?limit=${limit}&offset=${offset}`);
  },

  async markMessagesRead(connectionId: string) {
    return api<void>(`/messages/${connectionId}/read`, { method: 'POST' });
  },

  async getUserProfile(userId: string) {
    return api<any>(`/user/${userId}`);
  },

  async verifyPitchDeck(id: string, payload: any, share?: ShareOpts) {
    // send exactly the (possibly edited) parsed_data_json you show the user
    return api(`/pitch-deck/${id}/verify`, {
      method: 'POST',
      body: {
        action: "verify",
        parsed_data_json: payload,
        recommend_to_other_investors: !!share?.recommendToOthers,
        currency: share?.currency,
      },
    });
  },


  provisionDealRoom(deckId: string, body: {
    writerEmails?: string[];
    readerEmails?: string[];
    commenterEmails?: string[];
    fireAndForget?: boolean;
  }) {
    return api(`/pitch-deck/${deckId}/provision-dealroom`, {
      method: 'POST',
      body,
    });
  },

  async checkDataroomAccess(dealId: string) {
    return api<DataroomAccessResp>(`/deal/${encodeURIComponent(dealId)}/dataroom/access`);
  },

  //// SECTORS:
  async getSectorOptions(opts: { useCache?: boolean } = {}): Promise<SectorOption[]> {
    const data = await api<SectorOption[]>('/sector/options');
    return data;
  },

  async getDealsBasic(): Promise<Array<DealListItemDto & {
    funding_goal_display: string | null;
    fundraising_display: 'Yes' | 'No' | '—'
  }>> {
    const rows = await api<DealListItemDto[]>('/deal');
    return rows.map(r => ({
      ...r,
      stage: normalizeFundingStage(r.stage),
      diligence_stage: normalizePipelineStage(r.diligence_stage),
      funding_goal_display: toKM(r.funding_goal_usd),
      fundraising_display: toYesNo(r.is_currently_raising),
    }));
  },

  async getDealDetail(id: string): Promise<
    DealDetailDto & {
      current_round_goal_display: string | null;
      current_round_valuation_display: string | null; // equity: valuation_amount_usd, convertible: valuation_cap_usd
      startup_revenue_display: string | null;
      rounds_with_display: Array<
        FundingRoundDto & {
          fundraising_display: string | null;
          valuation_display: string | null; // same rule as above
        }
      >;
    }
  > {
    const data = await api<DealDetailDto>(`/deal/${id}`);

    const pickValuation = (r?: FundingRoundDto | null) =>
      r
        ? (r.instrument === 'convertible_financing'
          ? r.valuation_cap_usd
          : r.valuation_amount_usd)
        : null;

    const current_round_goal_display = toKM(data.current_round?.fundraising_amount_usd ?? null);
    const current_round_valuation_display = toKM(pickValuation(data.current_round));
    const startup_revenue_display = toKM(data.startup?.annual_revenue_usd ?? null);

    const rounds_with_display = (data.funding_rounds ?? []).map(r => ({
      ...r,
      fundraising_display: toKM(r.fundraising_amount_usd),
      valuation_display: toKM(pickValuation(r)),
    }));

    return {
      ...data,
      current_round_goal_display,
      current_round_valuation_display,
      startup_revenue_display,
      rounds_with_display,
    };
  },

  async getDealsByUser(userId: string): Promise<Array<DealListItemDto & { funding_goal_display: string | null; fundraising_display: 'Yes' | 'No' | '—' }>> {
    const rows = await api<DealListItemDto[]>(`/deal/user/${userId}`);
    return rows.map(r => ({
      ...r,
      stage: normalizeFundingStage(r.stage),
      diligence_stage: normalizePipelineStage(r.diligence_stage),
      funding_goal_display: toKM(r.funding_goal_usd),
      fundraising_display: toYesNo(r.is_currently_raising),
    }));
  },

  /** Ask the founder for Drive access to this deal’s data room (emails founder). */
  async requestAccess(dealId: string, note?: string) {
    return api<{ status: 'ok' }>(`/deal/${encodeURIComponent(dealId)}/dataroom/request-access`, {
      method: 'POST',
      body: note ? { note } : {},
    });
  },

  /** Invite someone to view this deal (emails invitee). */
  async inviteViewer(dealId: string, toEmail: string, note?: string) {
    return api<{ status: 'ok' }>(`/deal/${encodeURIComponent(dealId)}/invite`, {
      method: 'POST',
      body: note ? { toEmail, note } : { toEmail },
    });
  },

  /** Kick off AI company summary creation for a pitch deck. */
  async summarizePitchDeck(deckId: string) {
    // Backend controller shows: @Post(':id/summarize')
    // Your other pitch-deck routes use the '/pitch-deck/:id/*' base, so:
    return api<any>(`/pitch-deck/${encodeURIComponent(deckId)}/summarize`, {
      method: 'POST',
    });
  },

  // ---------- DEAL SCORING (AI) ----------

  /** Kick off AI scoring job (async). Requires the related pitch-deck ID. */
  async startDealScoring(deckId: string) {
    return api<StartDealScoringResp>(`/pitch-deck/${deckId}/score`, {
      method: 'POST',
    });
  },



  /** Status-only endpoint for polling the AI score of a deal. */
  async getDealScoreStatus(dealId: string) {
    // Accept both {status: "..."} and "..." during transition
    const raw = await api<ScoreStatusResponse | DealScoreStatusDtoFE>(`/deal/${dealId}/score/status`);
    const status = typeof raw === 'string' ? raw : raw?.status;
    return normalizeStatus(status);
  },

  /** Latest AI score (with items). Returns null if not found yet. */
  async getAiDealScore(dealId: string) {
    try {
      return await api<DealScoreDtoFE>(`/deal/${dealId}/score/ai`);
    } catch (err: any) {
      // Treat 404 (no AI score yet) as null for convenience
      if (err?.status === 404) return null;
      throw err;
    }
  },

  /** All human (non-AI) scores for a deal (with items). */
  async getHumanDealScores(dealId: string) {
    return api<DealScoreDtoFE[]>(`/deal/${dealId}/scores/human`);
  },

  // dealService.ts
  async getMyInvestorScore(dealId: string) {
    return api<{
      overall_score: number;
      created_at: string;
      items: { category_key: CategoryKey; score: number; reason?: string | null }[];
    } | null>(`/deal/${dealId}/scores/investor/me`);
  },


  /** Poll until AI score finishes (completed or failed). Returns the final status payload. Retries on network errors (e.g. ERR_NETWORK_CHANGED). */
  async pollDealScoreStatus(
    dealId: string,
    opts: { intervalMs?: number; timeoutMs?: number; signal?: AbortSignal } = {}
  ): Promise<DealScoreStatusDtoFE> {
    const intervalMs = opts.intervalMs ?? 2000;
    const timeoutMs = opts.timeoutMs ?? 10 * 60 * 1000; // 10 min
    const start = Date.now();
    const fetchWithRetry = async (retries = 3): Promise<DealScoreStatusDtoFE> => {
      for (let attempt = 1; attempt <= retries; attempt++) {
        try {
          return await dealService.getDealScoreStatus(dealId);
        } catch (e) {
          if (attempt === retries) throw e;
          await new Promise(r => setTimeout(r, 2000));
        }
      }
      throw new Error('Failed to load score status');
    };

    while (true) {
      if (opts.signal?.aborted) throw new Error('Polling aborted');

      const status = await fetchWithRetry();

      if (status === 'completed' || status === 'failed') {
        return status;
      }

      if (Date.now() - start > timeoutMs) {
        throw new Error('Timed out waiting for deal score');
      }
      await new Promise(r => setTimeout(r, intervalMs));
    }
  },

  /**
   * Convenience: wait until AI scoring completes, then fetch the AI score.
   * Returns { status, score } where score is null if failed.
   */
  async waitForAiDealScore(
    dealId: string,
    opts: { intervalMs?: number; timeoutMs?: number; signal?: AbortSignal } = {}
  ): Promise<{ status: DealScoreStatusDtoFE; score: DealScoreDtoFE | null }> {
    const status = await dealService.pollDealScoreStatus(dealId, opts);
    const score =
      status === 'completed'
        ? (await dealService.getAiDealScore(dealId))
        : null;
    return { status, score };
  },

  setStartupDataroomUrl(startupId: string, url: string) {
    return api<{ status: 'ok' | 'no_read' | 'invalid_url'; url?: string; message?: string; serviceAccountEmail?: string }>(
      `/dataroom-sync-log/${startupId}/dataroom/url`,
      { method: 'POST', body: { url } }
    );
  },

  getStartupDataroomStatus(startupId: string) {
    return api<{
      our_url: string | null;
      startup_url: string | null;
      startup_access: 'ok' | 'no_read' | 'invalid_url' | 'missing';
      embed: { our_folder_id: string | null; startup_folder_id: string | null };
    }>(`/dataroom-sync-log/${startupId}/dataroom/status`);
  },

  uploadToDealRoom(startupId: string, files: File[]) {
    const fd = new FormData();
    for (const f of files) fd.append('files', f, f.name);
    return apiForm<{ count: number; results: Array<{ filename: string; status: 'uploaded' | 'failed'; url?: string; error?: string }> }>(
      `/dataroom-sync-log/${startupId}/dataroom/upload`,
      fd
    );
  },
  async deleteDeal(id: string) {
    return api<{ deleted: boolean }>(`/deal/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },
  startResumableUpload,
  completeResumable,
  startSignedUpload,
  completeSignedUpload,
  uploadPitchDeckViaSignedUrl,
};