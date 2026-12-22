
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
  traction:       'Traction',
  team:           'Team',
  business:       'Business Model',
  market:         'Market',
  unit_economics: 'Unit Economics',
  valuation:      'Exit / Valuation',
  defensibility:  'Defensibility',
  signals:        'Signals',
  governance:     'Governance',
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
