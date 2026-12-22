import { api } from './api';

export interface FounderSnapshot {
  totalViews: number;
  uniqueViewers: number;
  totalSaves: number;
  connectionRequests: number;
  dealHealthScore: number | null;
  dealStatus: 'live' | 'under_review' | 'needs_action';
}

export interface FunnelMetrics {
  viewed: number;
  saved: number;
  scored: number;
  connected: number;
  conversionRates: {
    viewToSave: number;
    saveToScore: number;
    scoreToConnect: number;
  };
}

export interface TrendDataPoint {
  date: string;
  views: number;
  saves: number;
  connections: number;
}

export interface InvestorSignal {
  investorId: string;
  investorName: string;
  fundName: string | null;
  stageFit: string | null;
  sectorFit: string | null;
  actions: {
    viewed: boolean;
    saved: boolean;
    scored: boolean;
    requestedConnection: boolean;
  };
  highIntent: boolean;
  topMatch: boolean;
}


export interface DataroomStatus {
  pitchDeckUploaded: boolean;
  dataroomExists: boolean;
  financialModelExists: boolean;
}

export interface ActionableInsight {
  type: 'critical' | 'warning' | 'info' | 'success';
  category: 'deck' | 'dataroom' | 'engagement' | 'investor_fit';
  title: string;
  description: string;
  action: string;
  priority: number;
}

export interface InsightsResponse {
  insights: ActionableInsight[];
  completenessScore: number;
  readinessLevel: 'not_ready' | 'basic' | 'good' | 'excellent';
}

export interface FounderDashboard {
  snapshot: FounderSnapshot;
  funnel: FunnelMetrics;
  trends: TrendDataPoint[];
  investorSignals: InvestorSignal[];
  dataroomStatus: DataroomStatus;
  insights: InsightsResponse;
}

export const founderAnalyticsService = {
  async getFounderDashboard(dealId?: string): Promise<FounderDashboard> {
    const query = dealId ? `?dealId=${dealId}` : '';
    return api(`/stats/founder/dashboard${query}`);
  },
};
