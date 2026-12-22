const fs = require('fs');

// 1. Update frontend/src/types/scoring.ts
fs.writeFileSync('frontend/src/types/scoring.ts', `
export type CategoryKey =
  | 'traction'
  | 'team'
  | 'business'
  | 'market'
  | 'unit_economics'
  | 'valuation'
  | 'defensibility'
  | 'signals'
  | 'governance';

export type AiScore = {
  byCategory: Record<CategoryKey, { score: number; rationale: string }>;
  overall: number; // 0-100 (derived)
  lastUpdated: string;
};

export type MyInvestorScore = {
  byCategory: Record<CategoryKey, { score: number | null; note: string }>;
  overall: number | null; // derived when all non-null, else null
  lastEdited: string | null;
};

export type MyInvestorScoreItems = {
  id?: string;
  deal_id?: string;
  origin?: string;                 // e.g. "investor"
  overall_score: number | null;    // matches backend field
  items: {
    category_key: string;
    category_label?: string;
    score: number | null;
    reason?: string | null;
    answers?: any;
  }[];
  created_at?: string | null;
  updated_at?: string | null;
};

export type CommunityScore = {
  avgByCategory: Record<CategoryKey, number>; // 0-10 average
  overall: number; // 0-100
  sampleSize: number; // # investors who scored
  individualScores?: InvestorScore[];
};

export type InvestorScore = {
  investorId: string;
  investorName: string;
  organizationName?: string | null;
  byCategory: Record<CategoryKey, { score: number; reason: string }>;
  overall: number;
  lastEdited: string;
};

export const CATEGORY_LABELS: Record<CategoryKey, string> = {
  traction: 'P1 D1 Traction',
  team: 'P1 D2 Team',
  business: 'P1 D3 Business',
  market: 'P1 D4 Market',
  unit_economics: 'P1 D5 Unit Econ', 
  valuation: 'P1 D6 Exit',         
  defensibility: 'P1 D7 Defensibility',
  signals: 'P1 D8 Signals',
  governance: 'P1 D9 Governance',
};

export const CATEGORY_ORDER: CategoryKey[] = [
  'traction',
  'team',
  'business',
  'market',
  'unit_economics',
  'valuation',
  'defensibility',
  'signals',
  'governance'
];
`);

// 2. Update frontend/src/services/scoringService.ts
let scoringService = fs.readFileSync('frontend/src/services/scoringService.ts', 'utf8');
scoringService = scoringService.replace(/const table: Record<string, CategoryKey> = \{[^}]*\};/m, `const table: Record<string, CategoryKey> = {
    business: 'business',
    market: 'market',
    unit_economics: 'unit_economics',
    defensibility: 'defensibility',
    traction: 'traction',
    valuation: 'valuation',
    signals: 'signals',
    team: 'team',
    governance: 'governance',
  };`);
scoringService = scoringService.replace(/const emptyMyInvestorScore = \(\): MyInvestorScore => \(\{[\s\S]*?overall:/m, `const emptyMyInvestorScore = (): MyInvestorScore => ({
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
  overall:`);
scoringService = scoringService.replace(/avgByCategory: \{[^}]*\}/g, `avgByCategory: {
        business: 0, market: 0, unit_economics: 0, defensibility: 0,
        traction: 0, valuation: 0, signals: 0, team: 0, governance: 0
      }`);
scoringService = scoringService.replace(/const sum: Record<CategoryKey, \{ total: number; count: number \}> = \{[^}]*\};/m, `const sum: Record<CategoryKey, { total: number; count: number }> = {
    business: { total: 0, count: 0 },
    market: { total: 0, count: 0 },
    unit_economics: { total: 0, count: 0 },
    defensibility: { total: 0, count: 0 },
    traction: { total: 0, count: 0 },
    valuation: { total: 0, count: 0 },
    signals: { total: 0, count: 0 },
    team: { total: 0, count: 0 },
    governance: { total: 0, count: 0 },
  };`);
scoringService = scoringService.replace(/const byCategory: InvestorScore\['byCategory'\] = \{[^}]*\};/m, `const byCategory: InvestorScore['byCategory'] = {
      business: { score: 0, reason: '' },
      market: { score: 0, reason: '' },
      unit_economics: { score: 0, reason: '' },
      defensibility: { score: 0, reason: '' },
      traction: { score: 0, reason: '' },
      valuation: { score: 0, reason: '' },
      signals: { score: 0, reason: '' },
      team: { score: 0, reason: '' },
      governance: { score: 0, reason: '' },
    };`);
scoringService = scoringService.replace(/const map: Record<CategoryKey, string> = \{[^}]*\};/m, `const map: Record<CategoryKey, string> = {
    business: 'business',
    market: 'market',
    unit_economics: 'unit_economics',
    defensibility: 'defensibility',
    traction: 'traction',
    valuation: 'valuation',
    signals: 'signals',
    team: 'team',
    governance: 'governance',
  };`);
fs.writeFileSync('frontend/src/services/scoringService.ts', scoringService);

// 3. Update PerformanceMetricsCard.tsx
let pmCard = fs.readFileSync('frontend/src/components/deal/PerformanceMetricsCard.tsx', 'utf8');
pmCard = pmCard.replace(/sm:grid-cols-8/g, 'sm:grid-cols-9'); // 9 items fit well in 9 cols
pmCard = pmCard.replace(/const GUIDING_QUESTIONS: Record<CategoryKey, string> = \{[^}]*\};/m, `const GUIDING_QUESTIONS: Record<CategoryKey, string> = {
  business: "Is this product/service 10× better than alternatives? Is it a painkiller or a cure?",
  unit_economics: "Is the revenue model attractive — high price points, healthy margins, and expansion potential?",
  market: "Is the market large and growing? Are buyers willing to pay? What are sales cycles like?",
  traction: "What is their revenue? Are revenue and users growing quickly?",
  defensibility: "What advantage do they have — patents/IP, deep expertise, data moats, capital, or profits?",
  team: "Are the founders accomplished? Prior venture-backed builds/exits? Deep industry knowledge?",
  valuation: "Is valuation attractive vs. traction/progress/growth? Fair vs. comparable startups?",
  signals: "Any standout signals (e.g., VC backing, credible accelerators)?",
  governance: "Is there proper corporate governance and board structure in place?",
};`);
fs.writeFileSync('frontend/src/components/deal/PerformanceMetricsCard.tsx', pmCard);

// 4. Update DealScoreBreakdown.tsx
let dsBreakdown = fs.readFileSync('frontend/src/components/DealScoreBreakdown.tsx', 'utf8');
dsBreakdown = dsBreakdown.replace(/const DEFAULT_WEIGHTS: Record<string, number> = \{[^}]*\};/m, `const DEFAULT_WEIGHTS: Record<string, number> = {
  business: 0.14,
  market: 0.13,
  team: 0.13,
  traction: 0.15,
  unit_economics: 0.13,
  defensibility: 0.13,
  signals: 0.10,
  valuation: 0.09,
  governance: 0.10,
};`);
dsBreakdown = dsBreakdown.replace(/const GUIDING_QUESTIONS: Record<CategoryKey, string> = \{[^}]*\};/m, `const GUIDING_QUESTIONS: Record<CategoryKey, string> = {
  business: "Is this product/service 10× better than alternatives? Is it a painkiller or a cure?",
  unit_economics: "Is the revenue model attractive — high price points, healthy margins, and expansion potential?",
  market: "Is the market large and growing? Are buyers willing to pay? What are sales cycles like?",
  traction: "What is their revenue? Are revenue and users growing quickly?",
  defensibility: "What advantage do they have — patents/IP, deep expertise, data moats, capital, or profits?",
  team: "Are the founders accomplished? Prior venture-backed builds/exits? Deep industry knowledge?",
  valuation: "Is valuation attractive vs. traction/progress/growth? Fair vs. comparable startups?",
  signals: "Any standout signals (e.g., VC backing, credible accelerators)?",
  governance: "Is there proper corporate governance and board structure in place?",
};`);
fs.writeFileSync('frontend/src/components/DealScoreBreakdown.tsx', dsBreakdown);

// 5. Update DealScoreListDialog.tsx
let dsDialog = fs.readFileSync('frontend/src/components/deal/DealScoreListDialog.tsx', 'utf8');
dsDialog = dsDialog.replace(/const CATEGORY_ICON: Record<CategoryKey, LucideIcon> = \{[^}]*\};/m, `const CATEGORY_ICON: Record<CategoryKey, LucideIcon> = {
  business: Briefcase,
  unit_economics: DollarSign,
  market: Globe,
  traction: TrendingUp,
  defensibility: Shield,
  team: Users,
  valuation: BarChart3,
  signals: Sparkles,
  governance: Shield,
};`);
dsDialog = dsDialog.replace(/const CATEGORY_SUBTITLE: Record<CategoryKey, string> = \{[^}]*\};/m, `const CATEGORY_SUBTITLE: Record<CategoryKey, string> = {
  business: "Value prop, differentiation, product readiness",
  unit_economics: "LTV/CAC, margins, expansion potential",
  market: "SOM, market structure, competitive position",
  traction: "Hard, capital-efficient growth — the strongest predictor",
  defensibility: "Moats compounding over time",
  team: "Founder-market fit, pedigree, completeness",
  valuation: "Round pricing vs revenue and progress",
  signals: "Investor pedigree, momentum, logos",
  governance: "Corporate governance and board structure",
};`);
fs.writeFileSync('frontend/src/components/deal/DealScoreListDialog.tsx', dsDialog);

// 6. Update backend/src/stats/stats.service.ts
let backendService = fs.readFileSync('backend/src/stats/stats.service.ts', 'utf8');
backendService = backendService.replace(/const categories = \[\s*\{[^\]]*\s*\];/m, `const categories = [
    { key: 'traction', label: 'Traction', colSuffix: 'D1 Traction' },
    { key: 'team', label: 'Team', colSuffix: 'D2 Team' },
    { key: 'business', label: 'Business', colSuffix: 'D3 Business' },
    { key: 'market', label: 'Market', colSuffix: 'D4 Market' },
    { key: 'unit_economics', label: 'Unit Economics', colSuffix: 'D5 Unit Econ' },
    { key: 'valuation', label: 'Exit', colSuffix: 'D6 Exit' },
    { key: 'defensibility', label: 'Defensibility', colSuffix: 'D7 Defensibility' },
    { key: 'signals', label: 'Signals', colSuffix: 'D8 Signals' },
    { key: 'governance', label: 'Governance', colSuffix: 'D9 Governance' }
];`);
fs.writeFileSync('backend/src/stats/stats.service.ts', backendService);
