// src/services/investorDealService.ts
import { api } from './api';
import { DealScoreDtoFE } from './dealService';

export type PipelineStageLabel =
    | 'New Deal'
    | 'In Review'
    | 'In Diligence'
    | 'Funding/Investment'
    | 'Closed'
    | 'Dropped';

export type PipelineStageApi =
    | 'new'
    | 'in_review'
    | 'in_diligence'
    | 'funding'
    | 'investment'
    | 'closed'
    | 'dropped';

const LABEL_TO_API: Record<PipelineStageLabel, PipelineStageApi> = {
    'New Deal': 'new',
    'In Review': 'in_review',
    'In Diligence': 'in_diligence',
    'Funding/Investment': 'funding',     // maps to the first half of your combined label
    'Closed': 'closed',
    'Dropped': 'dropped',
};

export interface InvestorCategoryScoreInput {
    category_key: string;          // e.g. "team", "market"
    category_label: string;        // e.g. "Team"
    score: number;                 // 0..100
    reason?: string;                // required for human scoring
}

export interface SubmitInvestorScorePayload {
    user_id?: string;                               // the investor author
    items: InvestorCategoryScoreInput[];           // at least one
    overall_score?: number | null;                 // optional; computed if omitted
}

export interface InvestmentThesisFE {
    stages?: string[];
    sectors?: string[];     // denormalized keys (e.g., "edtech","consumer")
    regions?: string[];     // optional (e.g., "LATAM")
    countries?: string[];   // ISO2 (e.g., "US","BR")
    minimum_revenue?: string | null; // "$300k - $1M", etc.
    pre_product?: boolean | null;
    pre_revenue?: boolean | null;
    additional_criteria?: string | null;
}

function clampScore(n: unknown): number {
    const x = Number(n);
    if (!Number.isFinite(x)) return 0;
    return Math.max(0, Math.min(100, Math.round(x)));
}

function computeOverall(items: InvestorCategoryScoreInput[]): number {
    if (!items?.length) return 0;
    const sum = items.reduce((a, it) => a + clampScore(it.score), 0);
    return Math.round(sum / items.length);
}

const API_TO_LABEL: Record<PipelineStageApi, PipelineStageLabel> = {
    new: 'New Deal',
    in_review: 'In Review',
    in_diligence: 'In Diligence',
    funding: 'Funding/Investment',
    investment: 'Funding/Investment',    // backend has both; FE shows a single bucket
    closed: 'Closed',
    dropped: 'Dropped',
};

function toApiStage(stage: PipelineStageLabel | PipelineStageApi): PipelineStageApi {
    const s = String(stage).toLowerCase().replace(/\s+/g, '_');
    if (s in API_TO_LABEL) return s as PipelineStageApi;
    // assume it's a label
    return LABEL_TO_API[stage as PipelineStageLabel];
}

function toLabelStage(stage: PipelineStageApi | string | null | undefined): PipelineStageLabel | null {
    if (!stage) return null;
    const key = stage as PipelineStageApi;
    return API_TO_LABEL[key] ?? null;
}

// Optional: K/M display like in dealService
function toKM(value: number | string | null | undefined): string | null {
    if (value == null) return null;
    const n = typeof value === 'string' ? Number(value) : value;
    if (!isFinite(n as number)) return null;
    const abs = Math.abs(n as number);
    if (abs >= 1_000_000) {
        const m = (n as number) / 1_000_000;
        return `$${m.toFixed(m >= 10 ? 1 : 2).replace(/\.0+$/, '')}M`;
    }
    const k = (n as number) / 1_000;
    return `$${k.toFixed(k >= 10 ? 1 : 2).replace(/\.0+$/, '')}K`;
}

// ---------- DTOs ----------

export interface InvestorProfile {
    stages?: string[];        // e.g., ["Seed","Series C"]
    sectors?: string[];       // denormalized keys (e.g., "edtech","consumer")
    geographies?: string[];   // ISO2 countries
    founder_type?: string | null;
    investor_type?: string | null;
    minimum_revenue?: string | null; // "$300k - $1M"
    pre_revenue?: boolean | null;
    pre_product?: boolean | null;

}

export interface RecommendDealsDto {
    limit?: number;
    reset?: boolean;
    min_score?: number;
    allow_fallback?: boolean;
    min_fill?: number;
    log_scoring?: boolean;
}
// ADD/REPLACE this type in src/services/investorDealService.ts
export interface InvestorDealListItem {
    investor_deal_id: string;
    deal_id: string;
    is_recommended: boolean;
    stage: PipelineStageLabel | null;
    recommended_score: number | null;


    // shallow deal info for cards/list
    startup_id: string;
    startup_name: string | null;
    one_liner: string | null;
    country: string | null;
    region: string | null;
    sector_id: string | null;
    sector_name: string | null;
    tags: string[] | [];

    // optional/legacy
    funding_goal_usd: number | string | null;
    funding_goal_display: string | null;

    stage_label: string | null; // funding round label (e.g., "Seed")
    last_updated: string;
    is_pre_product: boolean | null;

    // NEW from backend
    annual_revenue_usd: string | null;     // "Pre-revenue", "0 - $100k", "$300k - $1M", …
    is_currently_raising: boolean | null;  // Yes/No/unknown
    ai_score: number | null;               // latest overall AI score (completed or latest fallback)
    is_my_deal: boolean;                   // explicit ownership marker for investors
}

export interface SwipeDealItem {
    id: string;                        // deal id
    startup_id: string;

    startup_name: string;              // name of the startup
    one_liner: string;                 // short description of the startup

    pitch_deck_id: string | null;      // id of the pitch deck
    pitch_deck_file_url: string | null;// URL to the pitch deck file

    sector_key: string | null;             // sector name, not id
    sector_name: string | null;             // sector name, not id

    tags: string[];                    // startup tags

    stage_label: string | null;        // e.g. "pre_seed", "Seed", "Series A"
    annual_revenue_usd: string | null; // "Pre-revenue", "0 - $100k", "$300k - $1M", …
    is_pre_product: boolean | null;    // whether it's pre-product

    pre_post_product_label: string | null; // "Pre-product" or "Post-product"
    is_revenue_generating: boolean | null; // whether startup is generating revenue

    country: string | null;            // ISO2 country code
    region: string | null;             // normalized region string

    ai_score: number | null;           // latest completed AI score
}

function toSwipeDealItem(r: any): SwipeDealItem {
    const tags: string[] =
        Array.isArray(r?.tags)
            ? r.tags
            : typeof r?.tags === 'string'
                ? r.tags.replace(/[{}]/g, '').split(',').map(s => s.trim()).filter(Boolean)
                : [];

    const aiScoreRaw =
        r?.ai_score == null
            ? null
            : (typeof r.ai_score === 'string' ? Number(r.ai_score) : r.ai_score);

    const aiScore = Number.isFinite(aiScoreRaw as number) ? (aiScoreRaw as number) : null;

    // Normalize booleans (also accept "true"/"false" strings just in case)
    const toBoolOrNull = (v: unknown): boolean | null => {
        if (typeof v === 'boolean') return v;
        if (typeof v === 'string') {
            if (v.toLowerCase() === 'true') return true;
            if (v.toLowerCase() === 'false') return false;
        }
        return null;
    };

    // Handle a few possible shapes/keys for deck fields
    const pitchDeckId =
        r?.pitch_deck_id ??
        r?.pitchDeckId ??
        null;

    const pitchDeckFileUrl =
        r?.pitch_deck_file_url ||
        r?.pitchDeckFileUrl ||
        r?.pitch_deck_url ||
        r?.pitchDeckUrl ||
        r?.deck_url ||
        r?.deckUrl ||
        r?.pitch_deck?.file_url ||
        r?.pitchDeck?.fileUrl ||
        null;

    return {
        id: String(r?.id),
        startup_id: String(r?.startup_id),

        // NEW FIELDS
        startup_name: typeof r?.startup_name === 'string' ? r.startup_name : "",
        one_liner: typeof r?.one_liner === 'string' ? r.one_liner : "",
        pitch_deck_id: pitchDeckId != null ? String(pitchDeckId) : null,
        pitch_deck_file_url: typeof pitchDeckFileUrl === 'string' ? pitchDeckFileUrl : null,
        pre_post_product_label: typeof r?.pre_post_product_label === 'string' ? r.pre_post_product_label : null,
        is_revenue_generating: toBoolOrNull(r?.is_revenue_generating),

        // EXISTING FIELDS
        sector_key: r?.sector_key ?? null,
        sector_name: r?.sector_name ?? null,

        tags,

        stage_label: r?.stage_label ?? null,
        annual_revenue_usd: r?.annual_revenue_usd ?? null,
        is_pre_product: toBoolOrNull(r?.is_pre_product),

        country: r?.country ?? null,
        region: r?.region ?? null,

        ai_score: aiScore,
    };
}

// REPLACE normalizeListItem with this:
function normalizeListItem(r: any): InvestorDealListItem {
    const fundingGoal = r.funding_goal_usd ?? r.cr_fundraising_amount_usd ?? null;

    return {
        investor_deal_id: r.investor_deal_id,
        deal_id: r.deal_id,
        is_recommended: !!r.is_recommended,
        stage: toLabelStage(r.stage),
        recommended_score: r.recommended_score != null ? Number(r.recommended_score) : null,

        startup_id: r.startup_id,
        startup_name: r.startup_name ?? null,
        one_liner: r.one_liner ?? r.startup_one_liner ?? null,
        country: r.country ?? r.startup_country ?? null,
        region: r.region ?? r.startup_region ?? null,
        sector_id: r.sector_id ?? r.startup_sector_id ?? null,
        sector_name: r.sector_name ?? null,
        tags: r.tags ?? [],

        funding_goal_usd: fundingGoal,
        funding_goal_display: toKM(fundingGoal),

        stage_label: r.stage_label ?? r.cr_round_type ?? null,
        last_updated: typeof r.last_updated === "string"
            ? r.last_updated
            : (r.deal_updated_at instanceof Date
                ? r.deal_updated_at.toISOString()
                : String(r.deal_updated_at)),
        is_pre_product: typeof r.is_pre_product === "boolean"
            ? r.is_pre_product
            : (typeof r.startup_is_pre_product === "boolean" ? r.startup_is_pre_product : null),

        // force types here:
        annual_revenue_usd: r.annual_revenue_usd ?? r.revenue_range ?? null,
        is_currently_raising: r.is_currently_raising === true || r.is_currently_raising === "true"
            ? true
            : r.is_currently_raising === false || r.is_currently_raising === "false"
                ? false
                : null,
        ai_score: r.ai_score != null ? Number(r.ai_score) : null,
        is_my_deal: !!r.is_my_deal,
    };
}



export const investorDealService = {
   
    /** Get the inferred investment thesis (reverse-engineered from weights). */
    async getInvestmentThesis(userId: string): Promise<InvestmentThesisFE> {
        return api<InvestmentThesisFE>(
            `/investor-deals/${encodeURIComponent(userId)}/thesis`
        );
    },

    /** Apply a user-edited investment thesis (heavier deltas server-side). */
    async updateInvestmentThesis(
        userId: string,
        payload: InvestmentThesisFE
    ): Promise<{ ok: true }> {
        return api<{ ok: true }>(
            `/investor-deals/${encodeURIComponent(userId)}/thesis`,
            { method: 'PATCH', body: payload }
        );
    },

    /**
     * Get all deals visible to the investor (recommended first).
     */
    async getInvestorDeals(userId: string): Promise<InvestorDealListItem[]> {
        const rows = await api<any[]>(`/investor-deals/${encodeURIComponent(userId)}`);
        return rows.map(normalizeListItem);
    },

    /**
     * Add a deal to the investor’s pipeline.
     * Backend: also bumps feature weights and sets stage=in_review.
     */
    async addToMyDeals(
        userId: string,
        dealId: string,
        reason?: string
    ): Promise<InvestorDealListItem> {
        const row = await api<any>(
            `/investor-deals/${encodeURIComponent(userId)}/${encodeURIComponent(
                dealId
            )}/add`,
            { method: 'POST', body: reason ? { reason } : {} }
        );
        return normalizeListItem(row);
    },

    /**
 * Remove a deal from the investor’s pipeline.
 * Backend: deletes investor_deals row, stage history, logs event, and applies negative learning.
 */
    async removeFromMyDeals(userId: string, dealId: string): Promise<{ ok: true }> {
        return api<{ ok: true }>(
            `/investor-deals/${encodeURIComponent(userId)}/${encodeURIComponent(dealId)}/remove`,
            { method: 'DELETE' }
        );
    },

    /**
   * Skip a deal (swipe left)
   * Backend: logs skip event and decreases weights for that deal’s features.
   */
    async skipDeal(userId: string, dealId: string): Promise<{ ok: true }> {
        return api<{ ok: true }>(
            `/investor-deals/${encodeURIComponent(userId)}/${encodeURIComponent(
                dealId
            )}/skip`,
            { method: 'POST' }
        );
    },

    /**
  * Get 5 recommended swipe deals (not yet seen or in investor_deals).
  * Returns simple list (no pipeline stage).
  */
    async getSwipeDeals(userId: string): Promise<SwipeDealItem[]> {
        const res = await api<{ deals: any[]; message?: string }>(
            `/investor-deals/${encodeURIComponent(userId)}/swipe-deals`
        );

        if (!res?.deals?.length) {
            console.warn(res?.message || 'No swipe deals available');
            return [];
        }

        return res.deals.map(toSwipeDealItem);
    },

    /**
     * Update the investor’s pipeline stage for a specific investor_deal row.
     */
    async updateInvestorDealStage(
        userId: string,
        investorDealId: string,
        toStage: PipelineStageLabel | PipelineStageApi,
        reason?: string
    ): Promise<{ ok: true }> {
        const payload = { to_stage: toApiStage(toStage), reason: reason ?? null };
        return api<{ ok: true }>(
            `/investor-deals/${encodeURIComponent(
                userId
            )}/${encodeURIComponent(investorDealId)}/stage`,
            { method: 'PATCH', body: payload }
        );
    },

    /**
   * Submit a human (investor) score snapshot for a deal.
   * - You may send a subset of categories; `reason` is required per item.
   * - If `overall_score` is omitted, we compute a simple average of provided items.
   * - Returns the saved DealScore (with items).
   */
    async submitInvestorScore(
        dealId: string,
        payload: SubmitInvestorScorePayload
    ) {
        const body = {
            ...payload,
            overall_score:
                payload.overall_score != null
                    ? clampScore(payload.overall_score)
                    : computeOverall(payload.items),
            items: payload.items.map(it => ({
                category_key: it.category_key,
                category_label: it.category_label,
                score: clampScore(it.score),
                reason: it.reason,
            })),
        };

        // POST /deal/:dealId/scores/investor
        return api<DealScoreDtoFE>(
            `/deal/${encodeURIComponent(dealId)}/scores/investor`,
            { method: 'POST', body }
        );
    },

    /**
     * Approve analytics access for an investor deal.
     * (Called by Founder)
     */
    async approveAnalyticsAccess(
        userId: string,
        investorDealId: string
    ): Promise<{ ok: true }> {
        return api<{ ok: true }>(
            `/investor-deals/${encodeURIComponent(userId)}/${encodeURIComponent(investorDealId)}/approve-analytics`,
            { method: 'PATCH' }
        );
    },

    async saveInvestorNote(
        userId: string,
        investorDealId: string,
        note: string | null
    ): Promise<{ ok: true }> {
        return api<{ ok: true }>(
            `/investor-deals/${encodeURIComponent(userId)}/${encodeURIComponent(investorDealId)}/note`,
            { method: 'PATCH', body: { note } }
        );
    },
};
