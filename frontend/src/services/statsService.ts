// src/services/statsService.ts
import { api } from './api';

export interface InvestorTypeDistribution {
  investor_type: string | null;
  count: string; // returned as string from SQL aggregate
}

export interface RegionDistribution {
  region: string | null;
  count: string;
}

export interface StageDistribution {
  stage: string | null;
  count: string;
}

export interface PlatformStats {
  timestamp: string;
  users: {
    total: number;
    founders: number;
    investors: number;
    connectors: number;
    investorTypeDistribution: InvestorTypeDistribution[];
  };
  startups: {
    total: number;
    byRegion: RegionDistribution[];
  };
  deals: {
    total: number;
    openToRecommendations: number;
    byStage: StageDistribution[];
  };
}

export interface ExportStatsResponse {
  ok: boolean;
  message: string;
  writtenTo?: string[];
}

export interface ExportAngelSchoolResponse extends ExportStatsResponse {
  updated?: number;
  appended?: number;
  count?: number;
}

/**
 * Simple stats service (admin-only endpoints)
 */
export const statsService = {
  /**
   * Get all aggregated platform stats
   * - Requires admin auth
   * - Returns counts + distributions
   */
  async getPlatformStats(): Promise<PlatformStats> {
    return api<PlatformStats>('/stats');
  },

  /**
   * Export the latest stats snapshot to Google Sheets (main + backup)
   * - Requires admin auth
   * - Uses Cloud Run ADC on backend
   */
  async exportToSheets(): Promise<ExportStatsResponse> {
    return api<ExportStatsResponse>('/stats/export', {
      method: 'POST',
    });
  },

  /**
   * Update the AngelSchool deal-tracker sheet in preserve mode.
   * - Matches existing rows by Startup name and updates only our columns
   * - Appends rows for startups not yet in the sheet
   * - Never overwrites AngelSchool-only columns or non-empty manual entries
   */
  async exportToAngelSchool(): Promise<ExportAngelSchoolResponse> {
    return api<ExportAngelSchoolResponse>('/stats/export-angelschool', {
      method: 'POST',
    });
  },

  /**
   * Import composite scores from the AI Scoring Database Google Sheet.
   */
  async importFromAIScoring(): Promise<any> {
    return api<any>('/stats/import-ai-scoring', {
      method: 'POST',
    });
  },
};
