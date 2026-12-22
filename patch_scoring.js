const fs = require('fs');

// 1. Update backend/src/stats/stats.service.ts
let backendService = fs.readFileSync('backend/src/stats/stats.service.ts', 'utf8');
backendService = backendService.replace(/const categories = \[\s*\{[^\]]*\s*\];/m, `const categories = [
    { key: 'date', label: 'Date', colSuffix: 'Date' },
    { key: 'framework_ver', label: 'Framework ver', colSuffix: 'Framework ver' },
    { key: 'confidence', label: 'Confidence', colSuffix: 'Confidence' },
    { key: 'traction', label: 'Traction', colSuffix: 'D1 Traction' },
    { key: 'team', label: 'Team', colSuffix: 'D2 Team' },
    { key: 'business', label: 'Business', colSuffix: 'D3 Business' },
    { key: 'market', label: 'Market', colSuffix: 'D4 Market' },
    { key: 'unit_economics', label: 'Unit Economics', colSuffix: 'D5 Unit Econ' },
    { key: 'valuation', label: 'Exit', colSuffix: 'D6 Exit' },
    { key: 'defensibility', label: 'Defensibility', colSuffix: 'D7 Defensibility' },
    { key: 'signals', label: 'Signals', colSuffix: 'D8 Signals' },
    { key: 'governance', label: 'Governance', colSuffix: 'D9 Governance' },
    { key: 'weighted_total', label: 'Weighted total', colSuffix: 'Weighted total' },
    { key: 'conf_mult', label: 'Conf mult', colSuffix: 'Conf mult' },
    { key: 'risk_penalty', label: 'Risk penalty', colSuffix: 'Risk penalty' },
    { key: 'composite', label: 'Composite', colSuffix: 'Composite' }
];`);
fs.writeFileSync('backend/src/stats/stats.service.ts', backendService);

// 2. Update frontend/src/types/scoring.ts
fs.writeFileSync('frontend/src/types/scoring.ts', `
export type CategoryKey =
  | 'date'
  | 'framework_ver'
  | 'confidence'
  | 'traction'
  | 'team'
  | 'business'
  | 'market'
  | 'unit_economics'
  | 'valuation'
  | 'defensibility'
  | 'signals'
  | 'governance'
  | 'weighted_total'
  | 'conf_mult'
  | 'risk_penalty'
  | 'composite';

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
  date: 'P1 Date',
  framework_ver: 'P1 Framework ver',
  confidence: 'P1 Confidence',
  traction: 'P1 D1 Traction',
  team: 'P1 D2 Team',
  business: 'P1 D3 Business',
  market: 'P1 D4 Market',
  unit_economics: 'P1 D5 Unit Econ', 
  valuation: 'P1 D6 Exit',         
  defensibility: 'P1 D7 Defensibility',
  signals: 'P1 D8 Signals',
  governance: 'P1 D9 Governance',
  weighted_total: 'P1 Weighted total',
  conf_mult: 'P1 Conf mult',
  risk_penalty: 'P1 Risk penalty',
  composite: 'P1 Composite',
};

export const CATEGORY_ORDER: CategoryKey[] = [
  'date',
  'framework_ver',
  'confidence',
  'traction',
  'team',
  'business',
  'market',
  'unit_economics',
  'valuation',
  'defensibility',
  'signals',
  'governance',
  'weighted_total',
  'conf_mult',
  'risk_penalty',
  'composite'
];
`);

