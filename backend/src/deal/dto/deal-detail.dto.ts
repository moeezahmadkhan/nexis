// deal-detail.dto.ts

// New matrix-based metric types
export interface MetricMoneyCellDto {
  value: number | null;
  value_usd: number | null;
}

export type MetricCellValueDto = number | null | MetricMoneyCellDto;

export interface MetricMatrixRowDto {
  year: number | null;
  is_projection: boolean | null;
  cells: Record<string, MetricCellValueDto>;
}

export interface MetricMatrixDto {
  columns: string[];
  rows: MetricMatrixRowDto[];
}

// Legacy interface kept for backward compatibility with any existing consumers
export interface MetricRowDto {
  metric: string;      // "ARR" | "MRR" | ...
  year: number;        // 4-digit
  amount: number;      // normalized numeric
  currency?: string;   // optional if you later include it
  stage_or_round?: string; // optional
}

export interface FundingRoundDto {
  id: string;
  round_type: string | null;
  fundraising_amount: string | null;
  fundraising_amount_usd: string | null; // decimal -> string
  instrument: string | null;             // "equity" | "convertible_financing"
  instrument_type: string | null;        // SAFE / Note / ...
  valuation_amount: string | null;
  valuation_amount_usd: string | null;   // equity-only
  valuation_basis: string | null;        // "pre_money" | "post_money"
  valuation_cap: string | null;
  valuation_cap_usd: string | null;      // convertible-only
  discount_percent: number | null;       // convertible-only
  created_at: string;
  updated_at: string;
}

export interface TeamDto {
  id: string;
  first_name: string;
  last_name: string;
  email: string;
  role: string;
  founder: boolean | null;
  linkedin_url: string | null;
  is_registered?: boolean;
  access_role?: 'editor' | 'viewer';
}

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
  pitch_deck_status?: string | null;
  created_at: string;
  updated_at: string;
  open_to_recommendations?: boolean;
  currency: string;
  fx_as_of_date: string | null;

  my_in_pipeline?: boolean;              // <- add
  my_pipeline_stage?: string | null;     // <- add
  my_pipeline_id?: string | null;        // <- (optional but handy)
  my_investor_note?: string | null;      // investor's personal note on this deal
  analytics_approved?: boolean;
  founder_is_fundraising?: boolean | null;
  founder_is_verified?: boolean | null;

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
    annual_revenue: string | null;
    annual_revenue_usd: string | null;
    our_dataroom_url: string | null;
    startup_dataroom_url: string | null;
    metrics: MetricMatrixDto | null;
    company_summary: StartupSummaryDto | null;
    founder_user_id: string | null;
  };
  team: TeamDto[];
  current_round: FundingRoundDto | null;
  funding_rounds: FundingRoundDto[];
}