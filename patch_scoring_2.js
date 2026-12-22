const fs = require('fs');

// 1. Update frontend/src/services/scoringService.ts
let scoringService = fs.readFileSync('frontend/src/services/scoringService.ts', 'utf8');
scoringService = scoringService.replace(/const table: Record<string, CategoryKey> = \{[^}]*\};/m, `const table: Record<string, CategoryKey> = {
    date: 'date',
    framework_ver: 'framework_ver',
    confidence: 'confidence',
    traction: 'traction',
    team: 'team',
    business: 'business',
    market: 'market',
    unit_economics: 'unit_economics',
    valuation: 'valuation',
    defensibility: 'defensibility',
    signals: 'signals',
    governance: 'governance',
    weighted_total: 'weighted_total',
    conf_mult: 'conf_mult',
    risk_penalty: 'risk_penalty',
    composite: 'composite',
  };`);
scoringService = scoringService.replace(/const emptyMyInvestorScore = \(\): MyInvestorScore => \(\{[\s\S]*?overall:/m, `const emptyMyInvestorScore = (): MyInvestorScore => ({
  byCategory: {
    date: { score: null, note: '' },
    framework_ver: { score: null, note: '' },
    confidence: { score: null, note: '' },
    business: { score: null, note: '' },
    market: { score: null, note: '' },
    unit_economics: { score: null, note: '' },
    defensibility: { score: null, note: '' },
    traction: { score: null, note: '' },
    valuation: { score: null, note: '' },
    signals: { score: null, note: '' },
    team: { score: null, note: '' },
    governance: { score: null, note: '' },
    weighted_total: { score: null, note: '' },
    conf_mult: { score: null, note: '' },
    risk_penalty: { score: null, note: '' },
    composite: { score: null, note: '' },
  },
  overall:`);
// Fix community scores (there are multiple hardcoded objects, let's just regex replace them safely)
scoringService = scoringService.replace(/avgByCategory: \{[^}]*\}/g, `avgByCategory: {
        date: 0, framework_ver: 0, confidence: 0,
        business: 0, market: 0, unit_economics: 0, defensibility: 0,
        traction: 0, valuation: 0, signals: 0, team: 0, governance: 0,
        weighted_total: 0, conf_mult: 0, risk_penalty: 0, composite: 0
      }`);

scoringService = scoringService.replace(/const sum: Record<CategoryKey, \{ total: number; count: number \}> = \{[^}]*\};/m, `const sum: Record<CategoryKey, { total: number; count: number }> = {
    date: { total: 0, count: 0 },
    framework_ver: { total: 0, count: 0 },
    confidence: { total: 0, count: 0 },
    business: { total: 0, count: 0 },
    market: { total: 0, count: 0 },
    unit_economics: { total: 0, count: 0 },
    defensibility: { total: 0, count: 0 },
    traction: { total: 0, count: 0 },
    valuation: { total: 0, count: 0 },
    signals: { total: 0, count: 0 },
    team: { total: 0, count: 0 },
    governance: { total: 0, count: 0 },
    weighted_total: { total: 0, count: 0 },
    conf_mult: { total: 0, count: 0 },
    risk_penalty: { total: 0, count: 0 },
    composite: { total: 0, count: 0 },
  };`);
scoringService = scoringService.replace(/const byCategory: InvestorScore\['byCategory'\] = \{[^}]*\};/m, `const byCategory: InvestorScore['byCategory'] = {
      date: { score: 0, reason: '' },
      framework_ver: { score: 0, reason: '' },
      confidence: { score: 0, reason: '' },
      business: { score: 0, reason: '' },
      market: { score: 0, reason: '' },
      unit_economics: { score: 0, reason: '' },
      defensibility: { score: 0, reason: '' },
      traction: { score: 0, reason: '' },
      valuation: { score: 0, reason: '' },
      signals: { score: 0, reason: '' },
      team: { score: 0, reason: '' },
      governance: { score: 0, reason: '' },
      weighted_total: { score: 0, reason: '' },
      conf_mult: { score: 0, reason: '' },
      risk_penalty: { score: 0, reason: '' },
      composite: { score: 0, reason: '' },
    };`);
scoringService = scoringService.replace(/const map: Record<CategoryKey, string> = \{[^}]*\};/m, `const map: Record<CategoryKey, string> = {
    date: 'date',
    framework_ver: 'framework_ver',
    confidence: 'confidence',
    business: 'business',
    market: 'market',
    unit_economics: 'unit_economics',
    defensibility: 'defensibility',
    traction: 'traction',
    valuation: 'valuation',
    signals: 'signals',
    team: 'team',
    governance: 'governance',
    weighted_total: 'weighted_total',
    conf_mult: 'conf_mult',
    risk_penalty: 'risk_penalty',
    composite: 'composite',
  };`);
fs.writeFileSync('frontend/src/services/scoringService.ts', scoringService);

// 2. Update PerformanceMetricsCard.tsx grid layout and guiding questions
let pmCard = fs.readFileSync('frontend/src/components/deal/PerformanceMetricsCard.tsx', 'utf8');
pmCard = pmCard.replace(/sm:grid-cols-9/g, 'sm:grid-cols-8'); // 16 items fit well in 8 cols
fs.writeFileSync('frontend/src/components/deal/PerformanceMetricsCard.tsx', pmCard);

// 3. Update DealScoreListDialog.tsx to include the new icons/subtitles
let dsDialog = fs.readFileSync('frontend/src/components/deal/DealScoreListDialog.tsx', 'utf8');
dsDialog = dsDialog.replace(/const CATEGORY_ICON: Record<CategoryKey, LucideIcon> = \{[^}]*\};/m, `const CATEGORY_ICON: Record<CategoryKey, LucideIcon> = {
  date: BarChart3,
  framework_ver: BarChart3,
  confidence: BarChart3,
  business: Briefcase,
  unit_economics: DollarSign,
  market: Globe,
  traction: TrendingUp,
  defensibility: Shield,
  team: Users,
  valuation: BarChart3,
  signals: Sparkles,
  governance: Shield,
  weighted_total: BarChart3,
  conf_mult: BarChart3,
  risk_penalty: BarChart3,
  composite: BarChart3,
};`);
dsDialog = dsDialog.replace(/const CATEGORY_SUBTITLE: Record<CategoryKey, string> = \{[^}]*\};/m, `const CATEGORY_SUBTITLE: Record<CategoryKey, string> = {
  date: "Import date",
  framework_ver: "AI Framework version",
  confidence: "AI confidence level",
  business: "Value prop, differentiation, product readiness",
  unit_economics: "LTV/CAC, margins, expansion potential",
  market: "SOM, market structure, competitive position",
  traction: "Hard, capital-efficient growth — the strongest predictor",
  defensibility: "Moats compounding over time",
  team: "Founder-market fit, pedigree, completeness",
  valuation: "Round pricing vs revenue and progress",
  signals: "Investor pedigree, momentum, logos",
  governance: "Corporate governance and board structure",
  weighted_total: "Weighted total score",
  conf_mult: "Confidence multiplier",
  risk_penalty: "Risk penalty factor",
  composite: "Composite final score",
};`);
fs.writeFileSync('frontend/src/components/deal/DealScoreListDialog.tsx', dsDialog);

