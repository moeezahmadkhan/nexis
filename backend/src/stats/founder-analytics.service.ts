import { Injectable, NotFoundException, ForbiddenException, BadRequestException } from '@nestjs/common';
import { UserRole, PipelineStage } from '../common/enum';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { Deal } from '../deal/entities/deal.entity';
import { DealEvent } from '../deal/entities/deal-event.entity';
import { InvestorDeal } from '../deal/entities/investor-deal-entity';
import { DealScore } from '../deal/entities/deal-score.entity';
import { User } from '../user/entities/user.entity';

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

@Injectable()
export class FounderAnalyticsService {
  constructor(@InjectDataSource() private readonly db: DataSource) {}

  async getFounderDashboard(userId: string, dealId?: string): Promise<FounderDashboard> {
    const dealRepo = this.db.getRepository(Deal);
    let deal: Deal | null;

    if (dealId) {
      // 1a. Fetch deal and user to check access
      deal = await dealRepo
        .createQueryBuilder('d')
        .leftJoinAndSelect('d.startup', 's')
        .leftJoinAndSelect('s.founder_user', 'founder')
        .leftJoinAndSelect('s.startup_contacts', 'contacts')
        .leftJoinAndSelect('d.pitch_deck', 'pd')
        .leftJoinAndSelect('d.current_round', 'cr')
        .leftJoinAndSelect('d.deal_scores', 'ds')
        .where('d.id = :dealId', { dealId })
        .getOne();

      if (!deal) {
        throw new NotFoundException('Deal not found');
      }

      const userRepo = this.db.getRepository(User);
      const user = await userRepo.findOne({ where: { id: userId } });

      if (!user) {
        throw new ForbiddenException('User not found');
      }

      // Authorization Check
      const isAdmin = user.roles.includes(UserRole.ADMIN);
      const isFounder = deal.startup.founder_user_id === userId;
      const isTeamMember = (deal.startup.startup_contacts || []).some(
        c => c.email?.toLowerCase().trim() === user.email.toLowerCase().trim()
      );
      let isSecuredInvestor = false;

      if (user.roles.includes(UserRole.INVESTOR)) {
        const invDealRepo = this.db.getRepository(InvestorDeal);
        const invDeal = await invDealRepo.findOne({
          where: { user_id: userId, deal_id: deal.id },
        });

        if (invDeal) {
          const securedStages = [
            PipelineStage.FUNDING,
            PipelineStage.INVESTMENT,
            PipelineStage.CLOSED,
          ];
          isSecuredInvestor = securedStages.includes(invDeal.stage);
          
          // [NEW] Manual approval gate
          if (isSecuredInvestor && !invDeal.analytics_approved) {
             isSecuredInvestor = false; 
          }
        }
      }

      if (!isAdmin && !isFounder && !isTeamMember && !isSecuredInvestor) {
        // If they were secured stage but rejected above, they'll fall here.
        if (user.roles.includes(UserRole.INVESTOR)) {
             const invDealRepo = this.db.getRepository(InvestorDeal);
             const invDeal = await invDealRepo.findOne({ where: { user_id: userId, deal_id: deal.id } });
             if (invDeal) {
                 const secured = [PipelineStage.FUNDING, PipelineStage.INVESTMENT, PipelineStage.CLOSED].includes(invDeal.stage);
                 if (secured && !invDeal.analytics_approved) {
                    throw new ForbiddenException('Analytics access is pending founder approval');
                 }
                 if (!secured) {
                    throw new ForbiddenException('Analytics access requires being in a secured pipeline stage (Funding/Investment or Closed)');
                 }
             }
        }
        throw new ForbiddenException('You do not have permission to view analytics for this deal');
      }

      // If an investor is viewing, the founder MUST be email-verified
      if (!isFounder && !isAdmin && !isTeamMember && isSecuredInvestor) {
        const founder = deal.startup.founder_user;
        if (!founder || !founder.is_email_verified) {
           throw new ForbiddenException('Analytics are pending founder email verification');
        }
      }
    } else {
      // 1b. Fallback to founder's own deal (only if user is actually a founder)
      deal = await dealRepo
        .createQueryBuilder('d')
        .leftJoinAndSelect('d.startup', 's')
        .leftJoinAndSelect('d.pitch_deck', 'pd')
        .leftJoinAndSelect('d.current_round', 'cr')
        .leftJoinAndSelect('d.deal_scores', 'ds')
        .where('s.founder_user_id = :userId', { userId })
        .getOne();

      if (!deal) {
        // If we got here with a dealId provided but it was handled as null/undefined...
        // or if they are NOT a founder and didn't provide dealId.
        if (dealId === undefined || dealId === null || dealId === '') {
             throw new BadRequestException('Missing dealId query parameter (required for non-founders)');
        }
        throw new NotFoundException('No deal found for this user');
      }
    }

    // 2. Aggregate metrics
    const [snapshot, funnel, trends, investorSignals, dataroomStatus] = await Promise.all([
      this.getSnapshot(deal.id),
      this.getFunnelMetrics(deal.id),
      this.getTrends(deal.id),
      this.getInvestorSignals(deal.id),
      this.getDataroomStatus(deal),
    ]);

    // 3. Generate actionable insights
    const insights = await this.generateInsights(deal, {
      snapshot,
      funnel,
      investorSignals,
      dataroomStatus,
    });

    return {
      snapshot,
      funnel,
      trends,
      investorSignals,
      dataroomStatus,
      insights,
    };
  }

  private async getSnapshot(dealId: string): Promise<FounderSnapshot> {
    const eventRepo = this.db.getRepository(DealEvent);
    const investorDealRepo = this.db.getRepository(InvestorDeal);
    const dealRepo = this.db.getRepository(Deal);

    // Total views
    const totalViews = await eventRepo.count({
      where: { deal_id: dealId, action: 'view' },
    });

    // Unique viewers
    const uniqueViewers = await eventRepo
      .createQueryBuilder('de')
      .select('COUNT(DISTINCT de.user_id)', 'count')
      .where('de.deal_id = :dealId', { dealId })
      .andWhere('de.action = :action', { action: 'view' })
      .getRawOne()
      .then(r => parseInt(r?.count || '0', 10));

    // Total saves
    const totalSaves = await investorDealRepo.count({
      where: { deal_id: dealId },
    });

    // Connection requests (placeholder - would need Connection entity)
    const connectionRequests = 0;

    // Deal health score (latest AI score)
    const deal = await dealRepo.findOne({
      where: { id: dealId },
      relations: ['deal_scores'],
    });

    const latestAIScore = deal?.deal_scores
      ?.filter(ds => ds.origin === 'ai' && ds.overall_score != null)
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())[0];

    const dealHealthScore = latestAIScore?.overall_score ?? null;

    // Deal status
    const dealStatus: 'live' | 'under_review' | 'needs_action' = deal?.open_to_recommendations
      ? 'live'
      : 'under_review';

    return {
      totalViews,
      uniqueViewers,
      totalSaves,
      connectionRequests,
      dealHealthScore,
      dealStatus,
    };
  }

  private async getFunnelMetrics(dealId: string): Promise<FunnelMetrics> {
    const eventRepo = this.db.getRepository(DealEvent);
    const investorDealRepo = this.db.getRepository(InvestorDeal);
    const scoreRepo = this.db.getRepository(DealScore);

    // Viewed (unique viewers)
    const viewed = await eventRepo
      .createQueryBuilder('de')
      .select('COUNT(DISTINCT de.user_id)', 'count')
      .where('de.deal_id = :dealId', { dealId })
      .andWhere('de.action = :action', { action: 'view' })
      .getRawOne()
      .then(r => parseInt(r?.count || '0', 10));

    // Saved (unique savers)
    const saved = await investorDealRepo
      .createQueryBuilder('id')
      .select('COUNT(DISTINCT id.user_id)', 'count')
      .where('id.deal_id = :dealId', { dealId })
      .getRawOne()
      .then(r => parseInt(r?.count || '0', 10));

    // Scored (investors who scored)
    const scored = await scoreRepo
      .createQueryBuilder('ds')
      .select('COUNT(DISTINCT ds.created_by)', 'count')
      .where('ds.deal_id = :dealId', { dealId })
      .andWhere('ds.origin = :origin', { origin: 'investor' })
      .andWhere('ds.created_by IS NOT NULL')
      .getRawOne()
      .then(r => parseInt(r?.count || '0', 10));

    // Connected (placeholder - would need Connection entity)
    const connected = 0;

    // Calculate conversion rates
    const viewToSave = viewed > 0 ? Math.round((saved / viewed) * 100) : 0;
    const saveToScore = saved > 0 ? Math.round((scored / saved) * 100) : 0;
    const scoreToConnect = scored > 0 ? Math.round((connected / scored) * 100) : 0;

    return {
      viewed,
      saved,
      scored,
      connected,
      conversionRates: {
        viewToSave,
        saveToScore,
        scoreToConnect,
      },
    };
  }

  private async getTrends(dealId: string, days: number = 30): Promise<TrendDataPoint[]> {
    const eventRepo = this.db.getRepository(DealEvent);
    const investorDealRepo = this.db.getRepository(InvestorDeal);

    // Get views by day
    const viewsByDay = await eventRepo
      .createQueryBuilder('de')
      .select("DATE(de.created_at)", 'date')
      .addSelect('COUNT(*)', 'count')
      .where('de.deal_id = :dealId', { dealId })
      .andWhere('de.action = :action', { action: 'view' })
      .andWhere(`de.created_at >= NOW() - INTERVAL '${days} days'`)
      .groupBy("DATE(de.created_at)")
      .orderBy("DATE(de.created_at)", 'ASC')
      .getRawMany();

    // Get saves by day
    const savesByDay = await investorDealRepo
      .createQueryBuilder('id')
      .select("DATE(id.created_at)", 'date')
      .addSelect('COUNT(*)', 'count')
      .where('id.deal_id = :dealId', { dealId })
      .andWhere(`id.created_at >= NOW() - INTERVAL '${days} days'`)
      .groupBy("DATE(id.created_at)")
      .orderBy("DATE(id.created_at)", 'ASC')
      .getRawMany();

    // Merge into trend points
    const dateMap = new Map<string, TrendDataPoint>();

    viewsByDay.forEach(row => {
      dateMap.set(row.date, {
        date: row.date,
        views: parseInt(row.count, 10),
        saves: 0,
        connections: 0,
      });
    });

    savesByDay.forEach(row => {
      const existing = dateMap.get(row.date);
      if (existing) {
        existing.saves = parseInt(row.count, 10);
      } else {
        dateMap.set(row.date, {
          date: row.date,
          views: 0,
          saves: parseInt(row.count, 10),
          connections: 0,
        });
      }
    });

    return Array.from(dateMap.values()).sort((a, b) => {
      const db = new Date(b.date).getTime();
      const da = new Date(a.date).getTime();
      return da - db; // ASC: wait, usually trends are ASC? Let's check 
    });
  }

  private async getInvestorSignals(dealId: string): Promise<InvestorSignal[]> {
    const eventRepo = this.db.getRepository(DealEvent);
    const investorDealRepo = this.db.getRepository(InvestorDeal);
    const scoreRepo = this.db.getRepository(DealScore);
    const userRepo = this.db.getRepository(User);

    // Get all investors who interacted (viewed, saved, or scored)
    const [viewedUserIds, savedUserIdsRows, scoredUserIdsRows] = await Promise.all([
      eventRepo
        .createQueryBuilder('de')
        .select('DISTINCT de.user_id', 'userId')
        .where('de.deal_id = :dealId', { dealId })
        .andWhere('de.action = :action', { action: 'view' })
        .getRawMany()
        .then(rows => rows.map(r => r.userId as string)),
      investorDealRepo
        .createQueryBuilder('id')
        .select('DISTINCT id.user_id', 'userId')
        .where('id.deal_id = :dealId', { dealId })
        .getRawMany()
        .then(rows => rows.map(r => r.userId as string)),
      scoreRepo
        .createQueryBuilder('ds')
        .select('DISTINCT ds.created_by', 'userId')
        .where('ds.deal_id = :dealId', { dealId })
        .andWhere('ds.origin = :origin', { origin: 'investor' })
        .getRawMany()
        .then(rows => rows.map(r => r.userId as string)),
    ]);

    const allInteractorIds = Array.from(new Set([
      ...viewedUserIds,
      ...savedUserIdsRows,
      ...scoredUserIdsRows,
    ])).filter(Boolean);

    if (allInteractorIds.length === 0) {
      return [];
    }

    // Capture precise sets for action mapping
    const savedSet = new Set(savedUserIdsRows);
    const scoredSet = new Set(scoredUserIdsRows);
    const viewedSet = new Set(viewedUserIds);

    // Fetch user details
    const users = await userRepo
      .createQueryBuilder('u')
      .where('u.id IN (:...userIds)', { userIds: allInteractorIds })
      .getMany();

    const signals: InvestorSignal[] = users.map(user => {
      const viewed = viewedSet.has(user.id);
      const saved = savedSet.has(user.id);
      const scored = scoredSet.has(user.id);

      return {
        investorId: user.id,
        investorName: `${user.first_name} ${user.last_name}`,
        fundName: user.organization_name || null,
        stageFit: null, // Would require matching logic
        sectorFit: null, // Would require matching logic
        actions: {
          viewed,
          saved,
          scored,
          requestedConnection: false,
        },
        highIntent: saved && scored,
        topMatch: false, // Would require matching logic
      };
    });

    return signals.sort((a, b) => {
      // Sort by high intent first
      if (a.highIntent && !b.highIntent) return -1;
      if (!a.highIntent && b.highIntent) return 1;
      return 0;
    });
  }


  private async getDataroomStatus(deal: Deal): Promise<DataroomStatus> {
    return {
      pitchDeckUploaded: !!deal.pitch_deck_id,
      dataroomExists: !!deal.startup?.startup_dataroom_url || !!deal.startup?.our_dataroom_url,
      financialModelExists: false, // Would need additional field/logic
    };
  }

  private async generateInsights(
    deal: Deal,
    context: {
      snapshot: FounderSnapshot;
      funnel: FunnelMetrics;
      investorSignals: InvestorSignal[];
      dataroomStatus: DataroomStatus;
    },
  ): Promise<InsightsResponse> {
    const insights: ActionableInsight[] = [];
    let completenessScore = 0;

    // 1. PITCH DECK ANALYSIS
    const hasPitchDeck = context.dataroomStatus.pitchDeckUploaded;
    const hasAIScore = context.snapshot.dealHealthScore !== null;
    
    if (!hasPitchDeck) {
      insights.push({
        type: 'critical',
        category: 'deck',
        title: 'Upload Your Pitch Deck',
        description: 'Investors need to see your pitch deck to evaluate your company.',
        action: 'Upload a pitch deck in PDF format to get started.',
        priority: 1,
      });
    } else {
      completenessScore += 40; // Deck exists

      if (!hasAIScore) {
        insights.push({
          type: 'warning',
          category: 'deck',
          title: 'Deck Processing in Progress',
          description: 'Your pitch deck is being analyzed. This usually takes a few minutes.',
          action: 'Check back soon to see your AI-powered deck score and recommendations.',
          priority: 2,
        });
      } else {
        completenessScore += 20; // AI scored
        
        if (context.snapshot.dealHealthScore !== null && context.snapshot.dealHealthScore < 50) {
          insights.push({
            type: 'warning',
            category: 'deck',
            title: 'Pitch Deck Needs Improvement',
            description: `Your deck scored ${context.snapshot.dealHealthScore}/100. Investors typically look for clear problem statements, market size data, and strong team credentials.`,
            action: 'Review your deck and ensure it covers: Problem, Solution, Market Size, Business Model, Traction, Team, and Financials.',
            priority: 1,
          });
        } else {
          completenessScore += 20; // Good score
        }
      }
    }

    // 2. DATAROOM READINESS
    const hasDataroom = context.dataroomStatus.dataroomExists;
    
    if (!hasDataroom && context.snapshot.totalSaves > 0) {
      insights.push({
        type: 'critical',
        category: 'dataroom',
        title: 'Add a Dataroom Link',
        description: `${context.snapshot.totalSaves} investor(s) saved your deal but can't access deeper materials.`,
        action: 'Set up a dataroom (via Docsend, Google Drive, or Dropbox) with financials, cap table, and legal docs.',
        priority: 1,
      });
    } else if (hasDataroom) {
      completenessScore += 20;
    }

    // 3. ENGAGEMENT PATTERN ANALYSIS
    const { funnel } = context;
    
    if (funnel.viewed > 10 && funnel.saved < 2) {
      const conversionRate = funnel.conversionRates.viewToSave;
      insights.push({
        type: 'warning',
        category: 'engagement',
        title: 'Low Interest Despite High Views',
        description: `You have ${funnel.viewed} views but only ${funnel.saved} saves (${conversionRate}% conversion). Investors may not see enough value in your first few slides.`,
        action: 'Revise your opening slides: Make the problem statement more compelling, highlight key traction metrics upfront, and clarify your unique value proposition.',
        priority: 1,
      });
    }

    if (funnel.saved > 3 && funnel.viewed === 0) {
      insights.push({
        type: 'info',
        category: 'engagement',
        title: 'Strong Investor Interest',
        description: `${funnel.saved} investors have saved your deal. This indicates strong initial interest.`,
        action: 'Follow up with these investors. Update your dataroom with latest traction and be ready for due diligence questions.',
        priority: 3,
      });
    }

    // 4. INVESTOR FIT ANALYSIS
    const highIntentInvestors = context.investorSignals.filter(s => s.highIntent);
    
    if (highIntentInvestors.length > 0) {
      insights.push({
        type: 'success',
        category: 'investor_fit',
        title: `${highIntentInvestors.length} High-Intent Investor(s) Identified`,
        description: 'These investors have both saved and scored your deal, indicating serious interest.',
        action: 'Reach out to these investors via the Connections page or prepare for potential meeting requests.',
        priority: 2,
      });
      completenessScore += 10;
    }

    const viewedButNotSaved = context.investorSignals.filter(
      s => s.actions.viewed && !s.actions.saved
    );
    
    if (viewedButNotSaved.length > 5) {
      insights.push({
        type: 'info',
        category: 'investor_fit',
        title: 'Many Viewers But Few Conversions',
        description: `${viewedButNotSaved.length} investors viewed but didn't save. They may be evaluating fit.`,
        action: 'Ensure your sector, stage, and ask amount are clearly stated. Consider adding specific use of funds.',
        priority: 3,
      });
    }

    // 5. GENERAL READINESS
    if (completenessScore >= 80) {
      insights.push({
        type: 'success',
        category: 'deck',
        title: 'Deal Profile is Strong',
        description: 'Your deal is ready for investor engagement. Keep your materials updated as your business evolves.',
        action: 'Monitor analytics regularly and respond promptly to investor interest.',
        priority: 4,
      });
    }

    // Calculate readiness level
    let readinessLevel: 'not_ready' | 'basic' | 'good' | 'excellent';
    if (completenessScore < 40) readinessLevel = 'not_ready';
    else if (completenessScore < 60) readinessLevel = 'basic';
    else if (completenessScore < 80) readinessLevel = 'good';
    else readinessLevel = 'excellent';

    // Sort insights by priority
    insights.sort((a, b) => a.priority - b.priority);

    return {
      insights,
      completenessScore,
      readinessLevel,
    };
  }
}
