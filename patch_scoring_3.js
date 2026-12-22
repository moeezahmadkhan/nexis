const fs = require('fs');

let pmCard = fs.readFileSync('frontend/src/components/deal/PerformanceMetricsCard.tsx', 'utf8');
pmCard = pmCard.replace(/const GUIDING_QUESTIONS: Record<CategoryKey, string> = \{[^}]*\};/m, `const GUIDING_QUESTIONS: Record<CategoryKey, string> = {
  date: "",
  framework_ver: "",
  confidence: "",
  business: "Is this product/service 10× better than alternatives? Is it a painkiller or a cure?",
  unit_economics: "Is the revenue model attractive — high price points, healthy margins, and expansion potential?",
  market: "Is the market large and growing? Are buyers willing to pay? What are sales cycles like?",
  traction: "What is their revenue? Are revenue and users growing quickly?",
  defensibility: "What advantage do they have — patents/IP, deep expertise, data moats, capital, or profits?",
  team: "Are the founders accomplished? Prior venture-backed builds/exits? Deep industry knowledge?",
  valuation: "Is valuation attractive vs. traction/progress/growth? Fair vs. comparable startups?",
  signals: "Any standout signals (e.g., VC backing, credible accelerators)?",
  governance: "Is there proper corporate governance and board structure in place?",
  weighted_total: "",
  conf_mult: "",
  risk_penalty: "",
  composite: "",
};`);
fs.writeFileSync('frontend/src/components/deal/PerformanceMetricsCard.tsx', pmCard);

let dsBreakdown = fs.readFileSync('frontend/src/components/DealScoreBreakdown.tsx', 'utf8');
dsBreakdown = dsBreakdown.replace(/const DEFAULT_WEIGHTS: Record<string, number> = \{[^}]*\};/m, `const DEFAULT_WEIGHTS: Record<string, number> = {
  date: 0,
  framework_ver: 0,
  confidence: 0,
  business: 0.14,
  market: 0.13,
  team: 0.13,
  traction: 0.15,
  unit_economics: 0.13,
  defensibility: 0.13,
  signals: 0.10,
  valuation: 0.09,
  governance: 0.10,
  weighted_total: 0,
  conf_mult: 0,
  risk_penalty: 0,
  composite: 0,
};`);
dsBreakdown = dsBreakdown.replace(/const GUIDING_QUESTIONS: Record<CategoryKey, string> = \{[^}]*\};/m, `const GUIDING_QUESTIONS: Record<CategoryKey, string> = {
  date: "",
  framework_ver: "",
  confidence: "",
  business: "Is this product/service 10× better than alternatives? Is it a painkiller or a cure?",
  unit_economics: "Is the revenue model attractive — high price points, healthy margins, and expansion potential?",
  market: "Is the market large and growing? Are buyers willing to pay? What are sales cycles like?",
  traction: "What is their revenue? Are revenue and users growing quickly?",
  defensibility: "What advantage do they have — patents/IP, deep expertise, data moats, capital, or profits?",
  team: "Are the founders accomplished? Prior venture-backed builds/exits? Deep industry knowledge?",
  valuation: "Is valuation attractive vs. traction/progress/growth? Fair vs. comparable startups?",
  signals: "Any standout signals (e.g., VC backing, credible accelerators)?",
  governance: "Is there proper corporate governance and board structure in place?",
  weighted_total: "",
  conf_mult: "",
  risk_penalty: "",
  composite: "",
};`);
fs.writeFileSync('frontend/src/components/DealScoreBreakdown.tsx', dsBreakdown);
