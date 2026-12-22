// src/services/scoringService.ts
import { dealService, DealScoreDtoFE, DealScoreItemDtoFE } from '@/services/dealService';
import { AiScore, MyInvestorScore, CommunityScore, CategoryKey } from '@/types/scoring';
import { CATEGORY_LABELS, CATEGORY_ORDER } from '@/types/scoring';
import { investorDealService } from './investorDealService';
import type { InvestorScore } from '@/types/scoring';

/** Map backend category keys -> your FE CategoryKey */
const mapCategoryKey = (k: string): CategoryKey | null => {
  const s = String(k).trim().toLowerCase();
  // backend examples seen: business, market, unit_economics, defensibility, valuation, signals, team, traction, ...
  const table: Record<string, CategoryKey> = {
    business: 'business',
    market: 'market',
    unit_economics: 'unit_economics',
    defensibility: 'defensibility',
    traction: 'traction',
    valuation: 'valuation',
    signals: 'signals',
    team: 'team',
    governance: 'governance',
  };
  return table[s] ?? null;
};


/** Convert a backend deal score payload -> AiScore (FE) */
const toAiScore = (src: DealScoreDtoFE): AiScore => {
  const byCategory = {} as AiScore['byCategory'];

  (src.items ?? []).forEach((item: DealScoreItemDtoFE) => {
    const feKey = mapCategoryKey(item.category_key);
    if (!feKey) return; // silently skip unknowns
    // backend items are 0–100; keep as-is
    byCategory[feKey] = {
      score: Math.round(item.score ?? 0),
      rationale: item.reason ?? '',
    };
  });

  // overall (keep 0–100); fallback: average item scores if missing
  const overall = src.overall_score;


  return {
    byCategory,
    overall,
    lastUpdated: src.updated_at ?? src.created_at,
  };
};

/** Helper to build an "empty" MyInvestorScore shell */
const emptyMyInvestorScore = (): MyInvestorScore => ({
  byCategory: {
    business: { score: null, note: '' },
    market: { score: null, note: '' },
    unit_economics: { score: null, note: '' },
    defensibility: { score: null, note: '' },
    traction: { score: null, note: '' },
    valuation: { score: null, note: '' },
    signals: { score: null, note: '' },
    team: { score: null, note: '' },
    governance: { score: null, note: '' },
  },
  overall: null,
  lastEdited: null,
});


/** Try to extract a user identifier from a human score (backend may vary) */
const getScoreUserId = (score: any): string | null => {
  return (
    score?.user_id ||
    score?.created_by_user_id ||
    score?.created_by ||
    null
  );
};

/** Safe 0–10 from 0–100 */
const toTenScale = (v: number | null | undefined) =>
  Math.round(((v ?? 0) / 100) * 10);

/** Public: REAL AI score for a deal (null if none) */
export const getAiScore = async (dealId: string): Promise<AiScore | null> => {
  const payload = await dealService.getAiDealScore(dealId).catch(() => null);
  if (!payload) return null;
  return toAiScore(payload);
};


export const getMyInvestorScore = async (
  dealId: string,
  currentUserId?: string // optional: if your AuthContext can pass it in later
): Promise<MyInvestorScore | null> => {
  const human = await dealService.getHumanDealScores(dealId).catch(() => []);
  if (!human?.length) return emptyMyInvestorScore();

  // Try to find "mine"
  let mine = null as DealScoreDtoFE | null;
  if (currentUserId) {
    mine = human.find(h => getScoreUserId(h) === currentUserId) ?? null;
  }

  // If not found, return an empty shell (don’t misattribute someone else’s score as “mine”)
  if (!mine) return emptyMyInvestorScore();

  // Map to MyInvestorScore (category 0–10, overall 0–100)
  const byCategory = emptyMyInvestorScore().byCategory;
  (mine.items ?? []).forEach((item: DealScoreItemDtoFE) => {
    const feKey = mapCategoryKey(item.category_key);
    if (!feKey) return;
    byCategory[feKey] = {
      score: toTenScale(item.score),
      note: item.reason ?? '',
    };
  });

  const overall =
    mine.overall_score ??
    (mine.items?.length
      ? Math.round(
        mine.items.reduce((s, it) => s + (it.score ?? 0), 0) /
        mine.items.length
      )
      : 0);

  return {
    byCategory,
    overall,
    lastEdited: mine.updated_at ?? mine.created_at ?? null,
  };
};

/**
 * Public: Community score (averages across all human scores).
 * - avgByCategory: average of per-category scores on a 0–100 scale
 * - overall: average of overall scores on a 0–100 scale
 * - sampleSize: # of human scores (latest per investor)
 * - individualScores: latest score per investor with per-category score + note
 */
export const getCommunityScore = async (dealId: string): Promise<CommunityScore | null> => {
  const rows: DealScoreDtoFE[] =
    (await dealService.getHumanDealScores(dealId).catch(() => [])) || [];

  if (!rows.length) {
    return {
      avgByCategory: {
        business: 0, market: 0, unit_economics: 0, defensibility: 0,
        traction: 0, valuation: 0, signals: 0, team: 0, governance: 0
      },
      overall: 0,
      sampleSize: 0,
      individualScores: [],               // ← return empty list instead of omitting
    };
  }

  // newest → oldest, keep only most-recent per investor
  const sorted = [...rows].sort(
    (a, b) => new Date(b.created_at ?? 0).getTime() - new Date(a.created_at ?? 0).getTime()
  );
  const latestByInvestor = new Map<string, DealScoreDtoFE>();
  for (const r of sorted) {
    const key = (r.created_by ?? "unknown").toString();
    if (!latestByInvestor.has(key)) latestByInvestor.set(key, r);
  }
  const latest = [...latestByInvestor.values()];
  const sampleSize = latest.length;

  // accumulators for averages (0–100)
  const sum: Record<CategoryKey, { total: number; count: number }> = {
    business: { total: 0, count: 0 },
    market: { total: 0, count: 0 },
    unit_economics: { total: 0, count: 0 },
    defensibility: { total: 0, count: 0 },
    traction: { total: 0, count: 0 },
    valuation: { total: 0, count: 0 },
    signals: { total: 0, count: 0 },
    team: { total: 0, count: 0 },
    governance: { total: 0, count: 0 },
  };

  let overallSum = 0;
  let overallCount = 0;

  // Build individualScores (latest per investor)
  const individualScores: InvestorScore[] = latest.map((row) => {
    // build a complete byCategory object with string reasons
    const byCategory: InvestorScore['byCategory'] = {
      business: { score: 0, reason: '' },
      market: { score: 0, reason: '' },
      unit_economics: { score: 0, reason: '' },
      defensibility: { score: 0, reason: '' },
      traction: { score: 0, reason: '' },
      valuation: { score: 0, reason: '' },
      signals: { score: 0, reason: '' },
      team: { score: 0, reason: '' },
      governance: { score: 0, reason: '' },
    };

    for (const it of row.items ?? []) {
      const feKey = mapCategoryKey(it.category_key);
      const val = Number(it.score);
      if (!feKey || !Number.isFinite(val)) continue;

      const score100 = Math.max(0, Math.min(100, Math.round(val)));
      byCategory[feKey] = { score: score100, reason: String(it.reason ?? '') };

      // accumulate for averages
      sum[feKey].total += score100;
      sum[feKey].count += 1;
    }

    // overall (prefer stored, else mean of items), clamp and round
    let ov = Number(row.overall_score);
    if (!Number.isFinite(ov)) {
      const scores = (row.items ?? [])
        .map(i => Number(i.score))
        .filter(Number.isFinite) as number[];
      ov = scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : NaN;
    }
    const overall = Number.isFinite(ov) ? Math.max(0, Math.min(100, Math.round(ov))) : 0;
    if (overall) {
      overallSum += overall;
      overallCount += 1;
    }

    return {
      investorId: String(row.created_by ?? 'unknown'),
      investorName: row.investorName ?? 'Anonymous investor',          // <- add name
      organizationName: row.organizationName ?? null,                  // <- add org
      overall,                                                        // <- add overall
      lastEdited: row.updated_at ?? row.created_at ?? new Date().toISOString(),
      byCategory,
    };
  });

  const avgByCategory = Object.fromEntries(
    (Object.keys(sum) as CategoryKey[]).map((k) => {
      const { total, count } = sum[k];
      return [k, count ? Math.round(total / count) : 0];
    })
  ) as CommunityScore["avgByCategory"];


  return {
    avgByCategory,
    overall: overallCount ? Math.round(overallSum / overallCount) : 0,
    sampleSize,
    individualScores,
  };
};


/** If you keep this helper around elsewhere */
export const calculateOverallScore = (categoryScores: Record<CategoryKey, number>): number => {
  const scores = Object.values(categoryScores);
  const avg = scores.reduce((sum, v) => sum + v, 0) / scores.length;
  return Math.round(avg * 10);
};


const feToBackendKey = (k: CategoryKey): string => {
  const map: Record<CategoryKey, string> = {
    business: 'business',
    market: 'market',
    unit_economics: 'unit_economics',
    defensibility: 'defensibility',
    traction: 'traction',
    valuation: 'valuation',
    signals: 'signals',
    team: 'team',
    governance: 'governance',
  };
  return map[k];
};

export const saveMyInvestorScore = async (
  dealId: string,
  data: { overall: number | null; items: Array<{ category_key: string; category_label: string; score: number; reason: string }> },
  currentUserId?: string
) => {
  if (!data.items.length) {
    throw new Error('Please score at least one category before saving.');
  }

  const dto = {
    ...(currentUserId ? { user_id: currentUserId } : {}),
    overall_score: data.overall ?? Math.round(data.items.reduce((s, it) => s + it.score, 0) / data.items.length),
    items: data.items,
  };

  const result = await investorDealService.submitInvestorScore(dealId, dto);
  return result;
};
