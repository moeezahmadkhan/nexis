import { PipelineStage } from '../../common/enum';

export class DealListItemDto {
  id!: string;
  startup_id!: string | null;
  startup_name!: string | null;
  one_liner!: string | null;
  country!: string | null;
  region!: string | null;
  is_pre_product!: boolean | null;
  sector_id!: string | null;
  sector_name!: string | null;
  tags!: string[] | null;

  diligence_stage!: string | null;        // Pipeline Stage
  funding_goal_usd!: string | null;       // current round amount
  stage!: string | null;                  // Round type (Seed, Series A…)
  last_updated!: string | null;
  created_at!: string | null;

  annual_revenue_usd?: string | null;     // "Pre-revenue", "$0–$100k", …
  is_currently_raising?: boolean | null;  // founder’s fundraising flag
  ai_score?: number | null;               // latest AI overall score
  founder_user_id?: string | null;        // for “Mine” marker
  uploaded_by_user_id?: string | null;    // who uploaded this deck
}

export class DealListItemWithMyFieldsDto extends DealListItemDto {
  /** requester-specific flags (computed on GET /deal/all) */
  my_is_owner!: boolean;                 // I am the founder/owner
  my_is_uploader!: boolean;              // I uploaded the pitch deck
  my_in_pipeline!: boolean;              // I added to "My Deals"
  my_pipeline_stage!: PipelineStage | null; // my personal pipeline stage (if in pipeline)
  my_pipeline_id!: string | null;        // investor_deals.id (if in pipeline)
}

export interface InvestorDealListItemDto {
  investor_deal_id: string;
  deal_id: string;
  is_recommended: boolean;
  stage: string | null;
  recommended_score: number | null;

  // startup / deal basics
  startup_id: string;
  startup_name: string | null;
  one_liner: string | null;
  country: string | null;
  region: string | null;
  sector_id: string | null;
  sector_name: string | null;
  funding_goal_usd: string | null;
  stage_label: string | null;     // normalized funding round label
  last_updated: string;           // ISO
  created_at?: string | null;
  is_pre_product: boolean | null;

  annual_revenue_usd: string | null;   // e.g. "Pre-revenue", "0 - $100k", "$300k - $1M"
  is_currently_raising: boolean | null;
  ai_score: number | null;

  is_my_deal: boolean; // true if this investor uploaded/owns/was part of the deal
}
