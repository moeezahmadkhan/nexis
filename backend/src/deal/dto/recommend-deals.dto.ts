// dto/recommend-deals.dto.ts
export class RecommendDealsDto {
  /** Max number of deals to return/upsert this run (1..200). */
  limit?: number;

  /** If true, clear existing rec flags before inserting (not used by cron). */
  reset?: boolean;

  /** Override min score threshold for this run (defaults to env/global). */
  min_score?: number;

  /**
   * If false, we will NOT "fill" below threshold.
   * Use true for onboarding to guarantee a starter feed.
   */
  allow_fallback?: boolean;

  /** Minimum items to return when allow_fallback=true (defaults to env). */
  min_fill?: number;

  /** Temporarily turn on/off detailed scoring debug logs for this run. */
  log_scoring?: boolean;
}
