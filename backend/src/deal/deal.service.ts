import { Injectable, NotFoundException, BadRequestException, Logger, ForbiddenException } from '@nestjs/common';
import { InjectRepository, InjectDataSource } from '@nestjs/typeorm';
import { QueryDeepPartialEntity } from 'typeorm/query-builder/QueryPartialEntity.js';
import { Repository, DeepPartial, In, Brackets, DataSource } from 'typeorm';
import { FxService } from '../fx/fx.service';
import { isSupportedCurrency } from '../fx/supported-currencies';
import { Deal } from './entities/deal.entity';
import { DealListItemDto } from './dto/deal-list-item.dto';
import { DealScore } from './entities/deal-score.entity';
import { DealScoreItem } from './entities/deal-score-item.entity';
import { DealDetailDto, FundingRoundDto, TeamDto } from './dto/deal-detail.dto';
import { PipelineStage, PitchDeckStatus } from '../common/enum';
import { InvestorDeal } from './entities/investor-deal-entity';
import { UpdateDealDto } from './dto/update-deal.dto';
import { UpdateContactDto } from './dto/update-deal.dto';
import { Startup } from '../startup/entities/startup.entity';
import { StartupContact } from '../startup/entities/startup-contact.entity';
import { FundingRound } from './entities/funding-round.entity';
import { SubmitInvestorScoreDto } from './dto/investor-score.dto';
import { MailerService } from '../mailer/mailer.service';
import { User } from '../user/entities/user.entity';
import { UserRole } from '../common/enum';
import {
  FundingInstrument, ConvertibleInstrumentType, RoundType, ValuationBasis,
} from '../common/enum';
import { PitchDeck } from '../pitch-deck/entities/pitch-deck.entity';
import { ConnectionsService } from '../connections/connections.service';
import { ConnectionIntent } from '../connections/connection.enums';
import { DealEvent } from './entities/deal-event.entity';

type DealScoreStatus = 'pending' | 'processing' | 'completed' | 'failed';

@Injectable()
export class DealService {

  private readonly logger = new Logger(DealService.name);


  constructor(
    @InjectRepository(Deal) private readonly deals: Repository<Deal>,
    @InjectRepository(DealScore) private readonly dealScores: Repository<DealScore>,
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(DealScoreItem) private readonly dealScoreItems: Repository<DealScoreItem>,
    @InjectRepository(Startup) private readonly startups: Repository<Startup>,
    @InjectRepository(StartupContact) private readonly contacts: Repository<StartupContact>,
    @InjectRepository(FundingRound) private readonly rounds: Repository<FundingRound>,
    @InjectRepository(PitchDeck) private readonly pitchDecks: Repository<PitchDeck>,
    @InjectRepository(DealEvent) private readonly events: Repository<DealEvent>,
    @InjectRepository(InvestorDeal) private readonly investorDeals: Repository<InvestorDeal>,
    private readonly mailer: MailerService,
    private readonly connectionsService: ConnectionsService, // Single injection
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly fxService: FxService,
  ) { }

  async findAllBasic(userId: string) {
    const completedAiScore = this.deals.createQueryBuilder()
      .subQuery()
      .select('ds1.overall_score')
      .from(DealScore, 'ds1')
      .where(`ds1.deal_id = deal.id AND ds1.origin = 'ai' AND ds1.status = 'completed'`)
      .orderBy('ds1.created_at', 'DESC')
      .limit(1)
      .getQuery();

    const latestAiScore = this.deals.createQueryBuilder()
      .subQuery()
      .select('ds2.overall_score')
      .from(DealScore, 'ds2')
      .where(`ds2.deal_id = deal.id AND ds2.origin = 'ai'`)
      .orderBy('ds2.created_at', 'DESC')
      .limit(1)
      .getQuery();

    // LEFT JOIN investor_deals only for this requester
    const user = userId ? await this.users.findOne({ where: { id: userId } }) : null;
    const userEmail = user?.email?.toLowerCase().trim() || ''; // [NEW] fetch email
    const roles = user?.roles ?? [];
    const isPrivileged = roles.some(r =>
      [UserRole.ADMIN, UserRole.INVESTOR, UserRole.CONNECTOR].includes(r)
    );

    const qb = this.deals
      .createQueryBuilder('deal')
      .leftJoin('deal.startup', 'startup')
      .leftJoin('startup.sector', 'sector')
      .leftJoin('deal.current_round', 'cr')
      .leftJoin('deal.pitch_deck', 'pd')
      .leftJoin('pd.uploaded_by', 'uploader')
      .leftJoin('startup.founder_user', 'founder')
      // ✅ [NEW] Join referrers via Deal (primary)
      .leftJoin(
        'deal.deal_referrers',
        'dr',
        '(dr.founder_user_id = :userId OR LOWER(dr.founder_email) = :userEmail)',
        { userId, userEmail }
      )
      // ✅ [NEW] Join referrers via PitchDeck (fallback for legacy/broken links)
      .leftJoin(
        'pd.deal_referrers',
        'dr_deck',
        '(dr_deck.founder_user_id = :userId OR LOWER(dr_deck.founder_email) = :userEmail)',
        { userId, userEmail }
      )
      .leftJoin(
        InvestorDeal,
        'myinv',
        'myinv.deal_id = deal.id AND myinv.user_id = :userId',
        { userId }
      )
      .select([
        'deal.id AS deal_id',
        'deal.created_at AS deal_created_at',
        'deal.updated_at AS deal_updated_at',
        'deal.diligence_stage AS deal_diligence_stage',
        'pd.created_at AS pd_created_at',

        'startup.id AS startup_id',
        'startup.name AS startup_name',
        'startup.one_liner AS startup_one_liner',
        'startup.country AS startup_country',
        'startup.region AS startup_region',
        'startup.is_pre_product AS startup_is_ppr',
        'startup.tags AS startup_tags',
        'startup.sector_id AS startup_sector_id',
        'startup.annual_revenue_usd AS startup_annual_revenue_usd',

        'sector.name AS sector_name',

        'cr.fundraising_amount_usd AS cr_fundraising_amount_usd',
        'cr.round_type AS cr_round_type',

        // markers for my_* derivation
        'founder.id AS founder_user_id',
        'uploader.id AS uploaded_by_user_id',
        'dr.founder_user_id AS dr_founder_id',
        'dr_deck.founder_user_id AS dr_deck_founder_id', // [NEW]
        'dr.founder_email AS dr_founder_email',           // [NEW]
        'dr_deck.founder_email AS dr_deck_founder_email', // [NEW]

        // personal pipeline join
        'myinv.id AS my_pipeline_id',
        'myinv.stage AS my_pipeline_stage',
      ])
      .addSelect(`(${completedAiScore})`, 'ai_score_completed')
      .addSelect(`(${latestAiScore})`, 'ai_score_latest')
      // [FIX] Ensure is_team_member is selected so my_is_owner logic works
      .addSelect(`EXISTS (
        SELECT 1 FROM startup_contacts sc 
        WHERE sc.startup_id = deal.startup_id 
        AND LOWER(sc.email) = :userEmail 
      )`, 'is_team_member')
      .where(`
    (
      ${isPrivileged ? 'TRUE OR ' : ''}
      founder.id = :userId
      OR uploader.id = :userId
      OR dr.founder_user_id = :userId
      OR dr_deck.founder_user_id = :userId
      OR LOWER(dr.founder_email) = :userEmail
      OR LOWER(dr_deck.founder_email) = :userEmail
      OR (myinv.user_id = :userId AND CAST(myinv.stage AS text) != :dropped)
      OR EXISTS (
        SELECT 1 FROM startup_contacts sc
        WHERE sc.startup_id = deal.startup_id
        AND LOWER(sc.email) = :userEmail
      )
    )
`, { userId, userEmail, dropped: PipelineStage.DROPPED })
      .orderBy('deal.updated_at', 'DESC');


    const rows = await qb.getRawMany();

    return rows.map((r) => {
      const tags =
        Array.isArray(r.startup_tags)
          ? r.startup_tags
          : (typeof r.startup_tags === 'string'
            ? r.startup_tags.replace(/[{}]/g, '').split(',').filter(Boolean)
            : null);

      const aiScore = r.ai_score_completed ?? r.ai_score_latest ?? null;

      // [NEW] Owner if primary founder OR invited co-founder (via ID or Email)
      const my_is_owner = 
        (r.founder_user_id ?? null) === userId || 
        (r.dr_founder_id ?? null) === userId ||
        (r.dr_deck_founder_id ?? null) === userId ||
        (r.dr_founder_email ?? '').toLowerCase() === userEmail ||
        (r.dr_deck_founder_email ?? '').toLowerCase() === userEmail ||
        !!r.is_team_member;
      
      const my_is_uploader = (r.uploaded_by_user_id ?? null) === userId;
      const my_in_pipeline = !!r.my_pipeline_id;

      // Debug log for visibility tracking
      // if (r.deal_id === '<debug-id>') 
      console.log(`[DealList] ID=${r.deal_id} User=${userEmail} TM=${r.is_team_member} Owner=${my_is_owner} (F=${r.founder_user_id} DR=${r.dr_founder_email} DECK=${r.dr_deck_founder_email})`);

      return {
        id: r.deal_id,
        startup_id: r.startup_id,
        startup_name: r.startup_name ?? null,
        one_liner: r.startup_one_liner ?? null,
        country: r.startup_country ?? null,
        region: r.startup_region ?? null,
        is_pre_product: r.startup_is_ppr ?? null,
        sector_id: r.startup_sector_id ?? null,
        sector_name: r.sector_name ?? null,
        tags,

        // keep these for UI
        diligence_stage: r.deal_diligence_stage ?? null, // (deal-level stage; founders edit this)
        funding_goal_usd: r.cr_fundraising_amount_usd ?? null,
        stage: r.cr_round_type ?? null,
        last_updated: (r.deal_updated_at instanceof Date ? r.deal_updated_at.toISOString() : r.deal_updated_at),
        created_at: (r.pd_created_at || r.deal_created_at instanceof Date 
          ? (r.pd_created_at || r.deal_created_at).toISOString() 
          : (r.pd_created_at || r.deal_created_at)),

        // extras the UI already consumes
        annual_revenue_usd: r.startup_annual_revenue_usd ?? null,
        is_currently_raising: null, // (optional to compute as in your other method)
        ai_score: aiScore,

        // legacy markers (optional for “Mine” scope)
        founder_user_id: r.founder_user_id ?? null,
        uploaded_by_user_id: r.uploaded_by_user_id ?? null,

        // NEW per-requester flags
        my_is_owner,
        my_is_uploader,
        my_in_pipeline,
        my_pipeline_stage: (r.my_pipeline_stage ?? null) as PipelineStage | null,
        my_pipeline_id: (r.my_pipeline_id ?? null) as string | null,
      };
    });
  }

  /** Return the dataroom URL for a deal (prefers founder's folder, then our folder). */
  async getDealDataroomMeta(dealId: string): Promise<{ dealRoomUrl: string }> {
    // Load the deal and its startup to access both URLs
    const deal = await this.deals.findOne({
      where: { id: dealId },
      relations: ['startup'],
    });

    if (!deal) {
      throw new NotFoundException('Deal not found');
    }

    const startup = deal.startup;
    // Prefer founder-provided folder; fall back to our folder
    const dealRoomUrl =
      startup?.startup_dataroom_url ||
      startup?.our_dataroom_url ||
      null;

    if (!dealRoomUrl) {
      throw new BadRequestException('No dataroom URL configured for this deal');
    }

    return { dealRoomUrl };
  }

  async updateDealPipelineStageForFounder(
    dealId: string,
    userId: string,
    toStage: PipelineStage,
    note?: string,
  ) {
    // Load deal + founder relation
    const deal = await this.deals.findOne({
      where: { id: dealId },
      relations: ['startup', 'startup.founder_user'],
    });
    if (!deal) throw new NotFoundException('Deal not found');

    // Load user to check admin
    const user = await this.users.findOne({ where: { id: userId } });
    if (!user) throw new NotFoundException('User not found');

    const isAdmin = (user.roles ?? []).includes(UserRole.ADMIN);
    
    // Check if user is an editor
    const contactRepo = this.deals.manager.getRepository(StartupContact);
    const startupContacts = await contactRepo.find({
      where: { startup_id: deal.startup_id },
    });
    
    const actorEmail = user.email?.toLowerCase().trim() ?? '';
    const hasExplicitEditor = startupContacts.some((c) => c.access_role === 'editor');
    const actorContact = startupContacts.find(
      (c) => !!c.email && c.email.toLowerCase().trim() === actorEmail,
    );
    const actorIsLegacyFounderOwner =
      !hasExplicitEditor && deal.startup?.founder_user_id === userId;
    const actorIsEditor = actorContact?.access_role === 'editor' || actorIsLegacyFounderOwner;

    if (!isAdmin && !actorIsEditor) {
      throw new BadRequestException('Only the editor (or an admin) can update the deal pipeline stage.');
    }

    const fromStage = (deal.diligence_stage ?? null) as PipelineStage | null;
    const isDoneStage = ['closed', 'dropped', 'investment'].includes(String(toStage).toLowerCase());
    const newLabel = isDoneStage ? 'Done' : 'Modified';

    await this.deals.update(dealId, { diligence_stage: toStage, label: newLabel });

    // Optional: emit an audit log; or create a founder stage history table
    this.logger.log(
      `Founder pipeline stage updated deal=${dealId} from=${fromStage} to=${toStage} by=${userId} note="${note ?? ''}"`
    );

    return { status: 'ok' as const, from: fromStage, to: toStage };
  }



  /**
   * GET /deal/:id — detail view
   * Loads startup, founders, all rounds, and current_round.
   */
  async findOneDetail(id: string, userId?: string): Promise<DealDetailDto> {
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!uuidRegex.test(id)) {
      throw new NotFoundException('Invalid deal ID format');
    }

    const qb = this.deals
      .createQueryBuilder('deal')
      .leftJoinAndSelect('deal.startup', 'startup')
      .leftJoinAndSelect('startup.sector', 'sector')
      .leftJoinAndSelect('startup.sub_sector', 'sub_sector')
      .leftJoinAndSelect('startup.startup_contacts', 'contacts')
      .leftJoinAndSelect('deal.funding_rounds', 'fr')
      .leftJoinAndSelect('deal.current_round', 'cr')
      .leftJoinAndSelect('deal.pitch_deck', 'pd')
      .leftJoin('pd.uploaded_by', 'uploader')
      .addSelect(['uploader.id'])
      .leftJoin('startup.founder_user', 'founder_user')
      .addSelect(['founder_user.id', 'founder_user.is_fundraising_next_round', 'founder_user.is_email_verified'])
      .where('deal.id = :id', { id })
      .orderBy('fr.created_at', 'DESC');


    // Personal pipeline join (optional)
    if (userId) {
      qb.leftJoin(
        InvestorDeal,
        'myinv',
        'myinv.deal_id = deal.id AND myinv.user_id = :userId AND myinv.stage != :dropped',
        { userId, dropped: PipelineStage.DROPPED }
      )
        .addSelect('myinv.id', 'my_pipeline_id')
        .addSelect('myinv.stage', 'my_pipeline_stage')
        .addSelect('myinv.analytics_approved', 'my_analytics_approved')
        .addSelect('myinv.investor_note', 'my_investor_note');
    }

    // ⬇️ get raw + entity
    const { raw, entities } = await qb.getRawAndEntities();
    const deal = entities[0];
    if (!deal) throw new NotFoundException('Deal not found');

    // Read personalized flags from the raw row (if present)
    const r = raw[0] ?? {};
    const my_pipeline_id = (r.my_pipeline_id ?? null) as string | null;
    const my_pipeline_stage = (r.my_pipeline_stage ?? null) as string | null;
    const my_in_pipeline = !!my_pipeline_id;
    const my_investor_note = (r.my_investor_note ?? null) as string | null;


    // Resolve the deal's USD/unit rate once so that *_usd values are always
    // consistent with raw × FX. Stored *_usd can drift when the form writes
    // them directly without recomputing from raw — this read-side recompute
    // makes display authoritative regardless of write-path order.
    let dealUsdPerUnit: number | null = 1;
    if (deal.currency && deal.currency !== 'USD') {
      try {
        const asOf = deal.fx_as_of_date ? new Date(deal.fx_as_of_date) : new Date();
        const lookup = await this.fxService.getRate(deal.currency, asOf);
        dealUsdPerUnit = lookup.usd_per_unit;
      } catch (err: any) {
        this.logger.warn(`FX lookup failed for deal ${deal.id} (${deal.currency}): ${err?.message ?? err}`);
        dealUsdPerUnit = null;
      }
    }

    const recomputeUsd = (raw: any, storedUsd: any) => {
      if (deal.currency === 'USD' || dealUsdPerUnit == null) return storedUsd ?? null;
      if (raw == null) return storedUsd ?? null;
      const n = Number(raw);
      if (!Number.isFinite(n)) return storedUsd ?? null;
      return n * dealUsdPerUnit;
    };

    const toRound = (r: any) => ({
      id: r.id,
      round_type: r.round_type ?? null,
      fundraising_amount: r.fundraising_amount?.toString() ?? null,
      fundraising_amount_usd: recomputeUsd(r.fundraising_amount, r.fundraising_amount_usd),
      instrument: r.instrument ?? null,
      instrument_type: r.instrument_type ?? null,
      valuation_amount: r.valuation_amount?.toString() ?? null,
      valuation_amount_usd: recomputeUsd(r.valuation_amount, r.valuation_amount_usd),
      valuation_basis: r.valuation_basis ?? null,
      valuation_cap: r.valuation_cap?.toString() ?? null,
      valuation_cap_usd: recomputeUsd(r.valuation_cap, r.valuation_cap_usd),
      discount_percent: r.discount_percent ?? null,
      created_at: r.created_at?.toISOString?.() ?? String(r.created_at),
      updated_at: r.updated_at?.toISOString?.() ?? String(r.updated_at),
    });

    const founderUser = (deal.startup as any)?.founder_user as User | undefined;
    const founderUserEmail = founderUser?.email?.toLowerCase().trim() || '';
    const founderUserName = {
      first_name: founderUser?.first_name ?? null,
      last_name: founderUser?.last_name ?? null,
    };

    const teamEmails = [
      ...(deal.startup?.startup_contacts ?? []).map(c => c.email?.toLowerCase().trim()),
      founderUserEmail || null,
    ]
      .filter(Boolean) as string[];

    const registeredUsers = teamEmails.length > 0
      ? await this.users.find({
        where: { email: In(teamEmails) },
        select: ['email']
      })
      : [];
    const registeredEmails = new Set(registeredUsers.map(u => u.email.toLowerCase().trim()));

    const contacts = (deal.startup?.startup_contacts ?? []) as any[];
    const hasExplicitEditor = contacts.some((c) => c.access_role === 'editor');

    const team = contacts.map((c: any) => ({
      id: c.id,
      first_name: c.first_name,
      last_name: c.last_name,
      email: c.email,
      role: c.role,
      linkedin_url: c.linkedin_url ?? null,
      founder: c.founder ?? null,
      is_registered: !!(c.email && registeredEmails.has(c.email.toLowerCase().trim())),
      access_role:
        c.access_role ??
        (!hasExplicitEditor && founderUserEmail && c.email?.toLowerCase().trim() === founderUserEmail ? 'editor' : 'viewer'),
    }));

    // Ensure startup.founder_user always appears in team/founders UI, even if missing from startup_contacts.
    if (founderUser && founderUserEmail) {
      const alreadyPresent = team.some(
        (member) => !!member.email && member.email.toLowerCase().trim() === founderUserEmail,
      );
      if (!alreadyPresent) {
        team.unshift({
          id: `founder-user-${founderUser.id}`,
          first_name: founderUserName.first_name,
          last_name: founderUserName.last_name,
          email: founderUser.email,
          role: 'Founder',
          linkedin_url: null,
          founder: true,
          is_registered: true,
          access_role: hasExplicitEditor ? 'viewer' : 'editor',
        });
      }
    }

    // --- STRICT SILO FOR FOUNDERS ---
    // If user is (only) a founder and NOT the owner, the deal should be INVISIBLE (NotFound).
    if (userId) {
      const user = await this.users.findOne({ where: { id: userId } });
      const roles = user?.roles ?? [];
      const isAdmin = roles.includes(UserRole.ADMIN);
      const isInvestor = roles.includes(UserRole.INVESTOR);
      const isConnector = roles.includes(UserRole.CONNECTOR);
      const isPrivileged = isAdmin || isInvestor || isConnector;

      const isTeamMember = team.some(
        c => c.email?.toLowerCase().trim() === user?.email?.toLowerCase().trim()
      );

      const isFounderOwner =
        deal.startup?.founder_user_id === userId ||
        (deal.pitch_deck as any)?.uploaded_by?.id === userId ||
        isTeamMember;

      if (!isPrivileged && !isFounderOwner) {
        throw new NotFoundException('Deal not found');
      }
    }

    const deckUrl = deal.pitch_deck?.file_url || '';

    const founder_is_fundraising = Boolean(
      (deal.startup as any)?.founder_user?.is_fundraising_next_round ?? false
    );
    const founder_is_verified = Boolean(
      (deal.startup as any)?.founder_user?.is_email_verified ?? false
    );


    return {
      id: deal.id,
      diligence_stage: deal.diligence_stage ?? null,
      pitch_deck_file_url: deckUrl,
      pitch_deck_id: deal.pitch_deck?.id ?? null,
      pitch_deck_status: deal.pitch_deck?.status ?? null,
      created_at: deal.created_at.toISOString(),
      updated_at: deal.updated_at.toISOString(),
      open_to_recommendations: deal.open_to_recommendations,

      my_in_pipeline,
      my_pipeline_stage,
      my_pipeline_id,
      my_investor_note,
      analytics_approved: !!r.my_analytics_approved,
      founder_is_fundraising,
      founder_is_verified,
      currency: deal.currency ?? 'USD',
      fx_as_of_date: deal.fx_as_of_date ?? null,
      startup: {
        id: deal.startup?.id ?? '',
        name: deal.startup?.name ?? null,
        website: deal.startup?.website ?? null,
        country: deal.startup?.country ?? null,
        region: deal.startup?.region ?? null,
        one_liner: deal.startup?.one_liner ?? null,
        sector: deal.startup?.sector
          ? {
            id: deal.startup.sector.id,
            name: deal.startup.sector.name,
            denormalized_name: deal.startup.sector.denormalized_name,
          }
          : null,
        sub_sector: deal.startup?.sub_sector
          ? {
            id: deal.startup.sub_sector.id,
            name: deal.startup.sub_sector.name,
            denormalized_name: deal.startup.sub_sector.denormalized_name,
          }
          : null,
        tags: deal.startup?.tags ?? null,
        linkedin_url: deal.startup?.linkedin_url ?? null,
        is_pre_product: deal.startup?.is_pre_product ?? null,
        our_dataroom_url: deal.startup?.our_dataroom_url ?? null,
        startup_dataroom_url: deal.startup?.startup_dataroom_url ?? null,
        number_employees: deal.startup?.number_employees ?? null,
        annual_revenue: deal.startup?.annual_revenue ?? null,
        annual_revenue_usd: (deal.startup?.annual_revenue_usd as any) ?? null,
        metrics: (deal.startup?.metrics as any) ?? null,
        company_summary: (deal.startup?.company_summary as any) ?? null,
        founder_user_id: (deal.startup?.founder_user_id as any) ?? null,
      },

      team,
      current_round: deal.current_round ? toRound(deal.current_round) : null,
      funding_rounds: (deal.funding_rounds ?? []).map(toRound),
    };
  }

  /**
   * Deal IDs that count as "founder's deals" for the upload block (same logic as pitch-deck founderHasAnyDeal).
   * Used so the Deals list always includes these, even when join/where nuances would otherwise hide them.
   */
  private async getFounderDealIds(userId: string, userEmail: string): Promise<string[]> {
    const qb = this.deals
      .createQueryBuilder('d')
      .select('d.id', 'id')
      .leftJoin('d.startup', 's')
      .leftJoin('d.deal_referrers', 'dr')
      .where(
        new Brackets((sub) => {
          sub
            .where('s.founder_user_id = :userId', { userId })
            .orWhere('dr.founder_user_id = :userId', { userId })
            .orWhere('LOWER(dr.founder_email) = :userEmail', { userEmail })
            .orWhere(
              `EXISTS (SELECT 1 FROM startup_contacts sc WHERE sc.startup_id = s.id AND sc.founder = TRUE AND LOWER(sc.email) = :userEmail)`,
              { userEmail },
            );
        }),
      );
    const rows = await qb.getRawMany<{ id: string }>();
    return rows.map((r) => r.id).filter(Boolean);
  }

  async findAllBasicByUser(userId: string): Promise<DealListItemDto[]> {
    const completedAiScore = this.deals.createQueryBuilder()
      .subQuery()
      .select('ds1.overall_score')
      .from(DealScore, 'ds1')
      .where(`ds1.deal_id = deal.id AND ds1.origin = 'ai' AND ds1.status = 'completed'`)
      .orderBy('ds1.created_at', 'DESC')
      .limit(1)
      .getQuery();

    const latestAiScore = this.deals.createQueryBuilder()
      .subQuery()
      .select('ds2.overall_score')
      .from(DealScore, 'ds2')
      .where(`ds2.deal_id = deal.id AND ds2.origin = 'ai'`)
      .orderBy('ds2.created_at', 'DESC')
      .limit(1)
      .getQuery();

    const currentUser = await this.users.findOne({ where: { id: userId } });
    const userEmail = currentUser?.email?.toLowerCase().trim() || '';
    const isPrivileged = currentUser?.roles?.includes(UserRole.INVESTOR) || currentUser?.roles?.includes(UserRole.CONNECTOR);

    // Include every deal that the upload block considers "founder's" so list is never empty when upload is blocked
    const founderDealIds = await this.getFounderDealIds(userId, userEmail || '');

    // Use leftJoin for pitch_deck and uploader so deals where the user is founder (via startup/referrer)
    // still appear even when the deal has no pitch_deck or pitch_deck has no uploader (avoids "Deals empty"
    // while upload is blocked by "only one founder deal").
    const qb = this.deals
      .createQueryBuilder('deal')
      .leftJoin('deal.pitch_deck', 'pd')
      .leftJoin('pd.uploaded_by', 'uploader')
      .leftJoin('deal.startup', 'startup')
      .leftJoin('startup.sector', 'sector')
      .leftJoin('deal.current_round', 'cr')
      .leftJoin('startup.founder_user', 'founder')

      // ✅ add the missing join so "myinv" exists in FROM
      .leftJoin(
        InvestorDeal,
        'myinv',
        'myinv.deal_id = deal.id AND myinv.user_id = :userId AND CAST(myinv.stage AS text) != :dropped',
        { userId, dropped: PipelineStage.DROPPED }
      )
      // ✅ [NEW] Join referrers via Deal (primary)
      .leftJoin(
        'deal.deal_referrers',
        'dr',
        '(dr.founder_user_id = :userId OR LOWER(dr.founder_email) = :userEmail)',
        { userId, userEmail }
      )
      // ✅ [NEW] Join referrers via PitchDeck (fallback)
      .leftJoin(
        'pd.deal_referrers',
        'dr_deck',
        '(dr_deck.founder_user_id = :userId OR LOWER(dr_deck.founder_email) = :userEmail)',
        { userId, userEmail }
      )

      .select([
        'deal.id AS deal_id',
        'deal.created_at AS deal_created_at',
        'deal.updated_at AS deal_updated_at',
        'deal.diligence_stage AS deal_diligence_stage',
        'pd.created_at AS pd_created_at',
        'startup.id AS startup_id',
        'startup.name AS startup_name',
        'startup.one_liner AS startup_one_liner',
        'startup.country AS startup_country',
        'startup.region AS startup_region',
        'startup.is_pre_product AS startup_is_ppr',
        'startup.tags AS startup_tags',
        'startup.sector_id AS startup_sector_id',
        'startup.annual_revenue_usd AS startup_annual_revenue_usd',
        'sector.name AS sector_name',
        'cr.fundraising_amount_usd AS cr_fundraising_amount_usd',
        'cr.round_type AS cr_round_type',
        'founder.id AS founder_user_id',
        'uploader.id AS uploaded_by_user_id',
        'founder.is_fundraising_next_round AS founder_fundraising_flag',
        "(founder.profile_metadata ->> 'currently_fundraising') AS founder_fundraising_json",
        'dr.founder_user_id AS dr_founder_id',
        'dr_deck.founder_user_id AS dr_deck_founder_id', // [NEW]
        'dr.founder_email AS dr_founder_email',           // [NEW]
        'dr_deck.founder_email AS dr_deck_founder_email', // [NEW]
      ])
      .addSelect(`(${completedAiScore})`, 'ai_score_completed')
      .addSelect(`(${latestAiScore})`, 'ai_score_latest')
      .addSelect(`EXISTS (
        SELECT 1 FROM startup_contacts sc 
        WHERE sc.startup_id = deal.startup_id 
        AND LOWER(sc.email) = :userEmail 
      )`, 'is_team_member')

      // ❗ use a single where with the OR logic you intend; include founderDealIds so list matches upload block
      .where(
        new Brackets((sub) => {
          sub.where(
            `(
              ${isPrivileged ? 'TRUE OR ' : ''}
              founder.id = :userId
              OR uploader.id = :userId
              OR dr.founder_user_id = :userId
              OR dr_deck.founder_user_id = :userId
              OR LOWER(dr.founder_email) = :userEmail
              OR LOWER(dr_deck.founder_email) = :userEmail
              OR (myinv.user_id = :userId AND CAST(myinv.stage AS text) != :dropped)
              OR EXISTS (
                SELECT 1 FROM startup_contacts sc 
                WHERE sc.startup_id = deal.startup_id 
                AND LOWER(sc.email) = :userEmail 
              )
            )`,
            { userId, userEmail, dropped: PipelineStage.DROPPED },
          );
          if (founderDealIds.length > 0) {
            sub.orWhere('deal.id IN (:...founderDealIds)', { founderDealIds });
          }
        }),
      )

      .orderBy('deal.updated_at', 'DESC');

    const rows = await qb.getRawMany();

    // ...rest of your mapper stays the same
    return rows.map((r): DealListItemDto => {
      const tags =
        Array.isArray(r.startup_tags)
          ? r.startup_tags
          : (typeof r.startup_tags === 'string'
            ? r.startup_tags.replace(/[{}]/g, '').split(',').filter(Boolean)
            : null);

      const jsonFlag = (r.founder_fundraising_json ?? '').toString().toLowerCase();
      const jsonBool = jsonFlag === 'true' ? true : jsonFlag === 'false' ? false : null;

      const isCurrentlyRaising =
        (r.founder_fundraising_flag === true || r.founder_fundraising_flag === false)
          ? !!r.founder_fundraising_flag
          : jsonBool;

      const aiScore = r.ai_score_completed ?? r.ai_score_latest ?? null;

      const my_is_owner = 
        (r.founder_user_id ?? null) === userId || 
        (r.dr_founder_id ?? null) === userId ||
        (r.dr_deck_founder_id ?? null) === userId ||
        (r.dr_founder_email ?? '').toLowerCase() === userEmail ||
        (r.dr_deck_founder_email ?? '').toLowerCase() === userEmail ||
        !!r.is_team_member;

      if(userEmail) { // reduce noise
          console.log(`[DealListUser] ID=${r.deal_id} User=${userEmail} TM=${r.is_team_member} Owner=${my_is_owner} isTeamRaw=${r.is_team_member}`);
      }

      return {
        id: r.deal_id,
        startup_id: r.startup_id,
        startup_name: r.startup_name ?? null,
        one_liner: r.startup_one_liner ?? null,
        country: r.startup_country ?? null,
        region: r.startup_region ?? null,
        is_pre_product: r.startup_is_ppr ?? null,
        sector_id: r.startup_sector_id ?? null,
        sector_name: r.sector_name ?? null,
        tags,
        diligence_stage: r.deal_diligence_stage ?? null,
        funding_goal_usd: r.cr_fundraising_amount_usd ?? null,
        stage: r.cr_round_type ?? null,
        last_updated: (r.deal_updated_at instanceof Date ? r.deal_updated_at.toISOString() : r.deal_updated_at),
        created_at: (r.pd_created_at || r.deal_created_at instanceof Date 
          ? (r.pd_created_at || r.deal_created_at).toISOString() 
          : (r.pd_created_at || r.deal_created_at)),
        annual_revenue_usd: r.startup_annual_revenue_usd ?? null,
        is_currently_raising: isCurrentlyRaising,
        ai_score: aiScore,
        founder_user_id: r.founder_user_id ?? null,
        uploaded_by_user_id: r.uploaded_by_user_id ?? null,
      };
    });
  }



  private toInvestorScoreDto(score: DealScore) {
    return {
      id: score.id,
      deal_id: score.deal_id,
      origin: score.origin,
      status: score.status,
      created_by: score.created_by ?? String(score.created_by),
      overall_score: score.overall_score ?? null,
      created_at: score.created_at?.toISOString?.() ?? String(score.created_at),
      updated_at: score.updated_at?.toISOString?.() ?? String(score.updated_at),
      items: (score.items || []).map(it => ({
        category_key: it.category_key,
        category_label: it.category_label,
        score: it.score,
        reason: it.reason ?? null,
        answers: it.answers ?? null,
      })),
      // identity fields (nullable)
      investorName: null,
      organizationName: null,
    };
  }


  private toScoreDto(score: DealScore, companySummary?: Record<string, string> | null) {
    return {
      id: score.id,
      deal_id: score.deal_id,
      origin: score.origin,
      status: score.status,
      overall_score: score.overall_score ?? null,
      created_at: score.created_at?.toISOString?.() ?? String(score.created_at),
      updated_at: score.updated_at?.toISOString?.() ?? String(score.updated_at),
      items: (score.items || []).map(it => {
        // Use stored reason if it exists and isn't a placeholder;
        // otherwise fall back to the matching key in company_summary.
        const storedReason = it.reason?.trim() ?? '';
        const summaryFallback = companySummary?.[it.category_key]?.trim() ?? null;
        const reason =
          storedReason && storedReason !== 'Imported from Google Sheet'
            ? storedReason
            : (summaryFallback ?? null);
        return {
          category_key: it.category_key,
          category_label: it.category_label,
          score: it.score,
          reason,
          answers: it.answers ?? null,
        };
      }),
    };
  }

  /** Latest AI score; prefers 'completed', else latest any-status. */
  async getAiDealScore(dealId: string) {
    // Load the deal with startup.company_summary so we can use it as
    // a rationale fallback when items have no reason stored.
    const deal = await this.deals.findOne({
      where: { id: dealId },
      relations: ['startup'],
    });
    const companySummary = (deal?.startup?.company_summary as Record<string, string> | null) ?? null;

    // First try the latest completed AI score
    let score = await this.dealScores.findOne({
      where: { deal: { id: dealId } as any, origin: 'ai', status: 'completed' as any },
      relations: ['items'],
      order: { created_at: 'DESC' },
    });

    // Fallback to latest AI score regardless of status
    if (!score) {
      score = await this.dealScores.findOne({
        where: { deal: { id: dealId } as any, origin: 'ai' },
        relations: ['items'],
        order: { created_at: 'DESC' },
      });
    }

    if (!score) throw new NotFoundException('AI score not found for this deal');
    return this.toScoreDto(score, companySummary);
  }

  /** All human (non-AI) scores; includes items & answers. */
  async getHumanDealScores(dealId: string) {
    const scores = await this.dealScores.find({
      where: { deal: { id: dealId } as any },
      relations: ['items'],
      order: { created_at: 'DESC' },
    });

    const humanScores = scores.filter(s => s.origin !== 'ai');

    // Fetch users in batch to avoid N+1
    const userIds = [...new Set(humanScores.map(s => s.created_by))];
    const users = await this.users.findByIds(userIds);
    const userMap = new Map(users.map(u => [u.id, u]));

    return humanScores.map(s => {
      const dto = this.toInvestorScoreDto(s);
      const user = userMap.get(s.created_by as string);
      if (user) {
        (dto as any).investorName = `${user.first_name} ${user.last_name}`.trim();
        (dto as any).organizationName = user.organization_name ?? null;
      }
      return dto;
    });
  }

  async getDealScoreStatus(dealId: string): Promise<'none' | 'pending' | 'processing' | 'completed' | 'failed'> {
    const latest = await this.dealScores.findOne({
      where: { deal: { id: dealId } as any, origin: 'ai' },
      order: { created_at: 'DESC' },
    });
    return (latest?.status ?? 'none') as any;
  }

  async getInvestorScoreForUser(dealId: string, userId: string) {
    // latest investor score by this user, with items
    const score = await this.dealScores.findOne({
      where: { deal_id: dealId, origin: 'investor', created_by: userId },
      order: { created_at: 'DESC' },
      relations: ['items'],
    });

    if (!score) return null;

    return {
      id: score.id,
      deal_id: score.deal_id,
      origin: score.origin,
      overall_score: score.overall_score,
      created_at: score.created_at,
      updated_at: score.updated_at,
      items: score.items.map(i => ({
        category_key: i.category_key,     // 'business' | 'market' | ... (your CategoryKey)
        category_label: i.category_label,
        score: i.score,                   // 0..100
        reason: i.reason ?? null,
        answers: i.answers ?? null,
      })),
    };
  }


  private asNum(v: any): number | null {
    if (v === '' || v === null || v === undefined) return null;
    const n = Number(String(v).replace(/,/g, ''));
    return Number.isFinite(n) ? n : null;
  }

  private coerceEnum<E extends Record<string, any>>(raw: any, EnumObj: E) {
    if (raw === '' || raw === null || raw === undefined) return undefined;
    if (typeof raw !== 'string') return raw;
    const norm = (s: string) => s.replace(/[^a-z0-9]/gi, '').toLowerCase();
    const t = norm(raw);
    for (const [k, v] of Object.entries(EnumObj)) {
      if (norm(k) === t || norm(String(v)) === t) return v;
    }
    return raw;
  }


  /** Sanitize MetricMatrix payload to DB shape. Preserves MoneyCell shapes; allows plain numbers/null. */
  private sanitizeMetricMatrix(raw: any): Startup['metrics'] | null {
    if (!raw || typeof raw !== 'object') return null;
    const { columns, rows } = raw;
    if (!Array.isArray(columns) || !Array.isArray(rows)) return null;

    const cols: string[] = [];
    const seen = new Set<string>();
    for (const c of columns) {
      const s = String(c ?? '').trim();
      if (!s || seen.has(s)) continue;
      seen.add(s);
      cols.push(s);
    }
    if (!cols.length) return null;

    const normRows = rows.map((r: any) => {
      const cells: Record<string, any> = {};
      for (const c of cols) {
        const v = r?.cells?.[c];
        if (v === '' || v === null || v === undefined) {
          cells[c] = null;
          continue;
        }
        // MoneyCell — preserve shape; sanitize inner numbers
        if (typeof v === 'object' && 'value' in v) {
          const value = v.value === null || v.value === undefined ? null : this.asNum(v.value);
          const value_usd = v.value_usd === null || v.value_usd === undefined ? null : this.asNum(v.value_usd);
          cells[c] = { value, value_usd };
          continue;
        }
        // Plain number — keep as number; consumer will reshape money cols if needed
        cells[c] = this.asNum(v);
      }
      const year =
        typeof r?.year === 'number' ? r.year :
          /^\d{4}$/.test(String(r?.year ?? '')) ? Number(r.year) : null;

      const isProj =
        r?.is_projection === true || r?.is_projection === false ? r.is_projection : null;

      return { year, is_projection: isProj, cells };
    });

    return { columns: cols, rows: normRows };
  }

  private readonly MONEY_COLS = ['Revenue', 'ARR', 'LTV', 'CAC'] as const;

  /**
   * Reshape any plain-number money cells in a sanitized matrix into MoneyCell
   * shape `{ value, value_usd }` using the given FX rate (1 for USD deals).
   */
  private reshapeMoneyCells(matrix: Startup['metrics'], usdPerUnit: number): Startup['metrics'] {
    if (!matrix) return matrix;
    for (const row of matrix.rows ?? []) {
      if (!row?.cells) continue;
      for (const col of this.MONEY_COLS) {
        const cell = row.cells[col];
        if (cell === null || cell === undefined) continue;
        // Already a MoneyCell — leave it alone
        if (typeof cell === 'object' && 'value' in cell) continue;
        // Plain number → promote to MoneyCell
        const n = typeof cell === 'number' ? cell : this.asNum(cell);
        row.cells[col] = {
          value: n,
          value_usd: n != null ? n * usdPerUnit : null,
        };
      }
    }
    return matrix;
  }

  private undef<T>(v: T | null | undefined): T | undefined {
    return v == null ? undefined : v;
  }

  async updateDealFlexible(id: string, dto: UpdateDealDto, actingUserId?: string): Promise<void> {
    this.logger.error(`ENTER updateDealFlexible: id=${id}, dto=${JSON.stringify(dto)}`);
    const deal = await this.deals.findOne({ where: { id }, relations: ['startup', 'startup.founder_user'] });
    if (!deal) {
      this.logger.error(`updateDealFlexible: Deal ${id} NOT FOUND`);
      throw new NotFoundException('Deal not found');
    }
    this.logger.error(`updateDealFlexible: Found deal ${deal.id}, current open_to_recommendations=${deal.open_to_recommendations}`);

    // Pre-fetch FX rate for money-cell reshape if metrics are being updated.
    // Lookup happens outside the transaction to avoid holding a DB connection
    // open during a network request.
    let metricsUsdPerUnit = 1;
    if (
      (dto.startup && 'metrics' in dto.startup && dto.startup.metrics) ||
      (Array.isArray(dto.funding_rounds) && dto.funding_rounds.length > 0)
    ) {
      const currency = deal.currency ?? 'USD';
      if (currency !== 'USD') {
        const fxDate = deal.fx_as_of_date ? new Date(deal.fx_as_of_date) : new Date();
        try {
          const lookup = await this.fxService.getRate(currency, fxDate);
          metricsUsdPerUnit = lookup.usd_per_unit;
        } catch (e: any) {
          this.logger.error(`updateDealFlexible: FX lookup failed for ${currency}, defaulting to 1: ${e?.message}`);
        }
      }
    }

    await this.deals.manager.transaction(async (mgr) => {
      const dealRepo = mgr.getRepository(Deal);
      const startupRepo = mgr.getRepository(Startup);
      const contactRepo = mgr.getRepository(StartupContact);
      const roundRepo = mgr.getRepository(FundingRound);
      const userRepo = mgr.getRepository(User);

      const startupContacts = await contactRepo.find({
        where: { startup_id: deal.startup_id },
      });

      const actor = actingUserId
        ? await userRepo.findOne({ where: { id: actingUserId } })
        : null;
      const actorEmail = actor?.email?.toLowerCase().trim() ?? '';
      const founderOwnerEmail = deal.startup?.founder_user?.email?.toLowerCase().trim() ?? '';
      const isAdmin = (actor?.roles ?? []).includes(UserRole.ADMIN);
      const actorContact = startupContacts.find(
        (c) => !!c.email && c.email.toLowerCase().trim() === actorEmail,
      );
      const hasExplicitEditor = startupContacts.some((c) => c.access_role === 'editor');
      const actorIsLegacyFounderOwner =
        !hasExplicitEditor &&
        !!actingUserId &&
        deal.startup?.founder_user_id === actingUserId;
      const actorIsEditor = actorContact?.access_role === 'editor' || actorIsLegacyFounderOwner;

      if (actingUserId && !isAdmin && !actorIsEditor) {
        throw new ForbiddenException('Only the current editor can modify this deal.');
      }

      // (1) deal-level fields
      let newLabel = 'Modified';
      if ('diligence_stage' in dto) {
        const toStage = dto.diligence_stage;
        const isDoneStage = ['closed', 'dropped', 'investment'].includes(String(toStage ?? '').toLowerCase());
        if (isDoneStage) {
          newLabel = 'Done';
        }
      }
      await dealRepo.update(deal.id, { label: newLabel });

      if ('diligence_stage' in dto) {
        await dealRepo.update(deal.id, { diligence_stage: this.undef(dto.diligence_stage) });
      }

      // Link a freshly-uploaded pitch deck to this deal
      if ('pitch_deck_id' in dto && dto.pitch_deck_id) {
        const deckRepo = mgr.getRepository(PitchDeck);
        const deck = await deckRepo.findOne({
          where: { id: dto.pitch_deck_id },
          relations: ['uploaded_by'],
        });
        if (!deck) throw new NotFoundException(`Pitch deck ${dto.pitch_deck_id} not found`);
        // Only allow linking if actor uploaded it, is the deal's founder, or is admin
        const actorIsUploader = !!actingUserId && deck.uploaded_by?.id === actingUserId;
        if (!isAdmin && !actorIsUploader && !actorIsEditor) {
          throw new ForbiddenException('You cannot link this pitch deck to the deal');
        }
        await dealRepo.update(deal.id, { pitch_deck_id: dto.pitch_deck_id });
      }
      
      // [NEW] Trigger Email 2: Deal Live
      // If open_to_recommendations is toggled ON, or stage becomes 'in_review' (which implies live for us)
      // We need to check if we already sent this? For now, we assume this transition is the trigger.
      if (dto.open_to_recommendations === true && !deal.open_to_recommendations) {
         // It's going live!
         this.logger.error(`updateDealFlexible: TRIGGERING LIVE EMAIL for deal ${deal.id}`);
         await dealRepo.update(deal.id, { open_to_recommendations: true });
         
         const fullDeal = await dealRepo.findOne({ where: { id: deal.id }, relations: ['startup', 'startup.founder_user'] });
         if (fullDeal?.startup?.founder_user?.email) {
            const fName = fullDeal.startup.founder_user.first_name || 'Founder';
            const sName = fullDeal.startup.name || 'your startup';
            this.logger.error(`updateDealFlexible: Sending email to ${fullDeal.startup.founder_user.email}`);
            await this.mailer.sendDealLive(fullDeal.startup.founder_user.email, fName, sName, deal.id)
               .catch(e => this.logger.error(`Failed to send Deal Live email: ${e.message}`));
         } else {
            this.logger.error(`updateDealFlexible: NO FOUNDER EMAIL FOUND for deal ${deal.id}`);
         }
      } else if (dto.open_to_recommendations === false) {
         this.logger.error(`updateDealFlexible: SETTING open_to_recommendations=false for deal ${deal.id}`);
         await dealRepo.update(deal.id, { open_to_recommendations: false });
      } else {
         this.logger.error(`updateDealFlexible: NO TOGGLE ACTION NEEDED for deal ${deal.id} (dto.val=${dto.open_to_recommendations}, current.val=${deal.open_to_recommendations})`);
      }

      // (2) startup fields
      if (dto.startup) {
        const s = dto.startup;
        const su: QueryDeepPartialEntity<Startup> = {};

        if ('name' in s) su.name = this.undef(s.name);
        if ('website' in s) su.website = this.undef(s.website);
        if ('country' in s) su.country = this.undef(s.country);
        if ('region' in s) su.region = this.undef(s.region);
        if ('one_liner' in s) su.one_liner = this.undef(s.one_liner);
        if ('sector_id' in s) su.sector_id = this.undef(s.sector_id);
        if ('sub_sector_id' in s) su.sub_sector_id = this.undef(s.sub_sector_id);
        if ('linkedin_url' in s) su.linkedin_url = this.undef(s.linkedin_url);
        if ('is_pre_product' in s) su.is_pre_product = this.undef(s.is_pre_product);
        if ('number_employees' in s) su.number_employees = this.undef(s.number_employees);
        if ('startup_dataroom_url' in s) su.startup_dataroom_url = this.undef(s.startup_dataroom_url);
        if ('our_dataroom_url' in s) su.our_dataroom_url = this.undef(s.our_dataroom_url);
        if ('annual_revenue_usd' in s) su.annual_revenue_usd = this.undef(s.annual_revenue_usd);
        if ('tags' in s) su.tags = this.undef(s.tags as any);
        if ('company_summary' in s) su.company_summary = this.undef(s.company_summary as any);

        if ('metrics' in s) {
          const sanitized = this.sanitizeMetricMatrix(s.metrics);
          su.metrics = sanitized
            ? this.reshapeMoneyCells(sanitized, metricsUsdPerUnit)
            : undefined;
        }

        if (Object.keys(su).length) {
          await startupRepo.update(deal.startup_id, su);
        }



      }

      const normalizeName = (name?: string | null): string | null => {
        if (!name) return null;
        const s = String(name).trim().toLowerCase();
        if (!s) return null;
        return s.charAt(0).toUpperCase() + s.slice(1);
      };


      if (dto.team) {
        const requestedEditorIds = (dto.team ?? [])
          .filter((c) => c.access_role === 'editor')
          .map((c) => c.id)
          .filter(Boolean) as string[];
        if (requestedEditorIds.length > 1) {
          throw new BadRequestException('Only one editor can exist at a time.');
        }

        const incomingContacts: UpdateContactDto[] | undefined =
          dto.team && Array.isArray(dto.team) && dto.team.length ? dto.team : undefined


        if (incomingContacts) {
          const startupName = deal.startup?.name || 'their startup';
          const invitingFounderName = deal.startup?.founder_user?.first_name || 'Founder';

          for (const c of incomingContacts) {
            // (A) delete
            if (c._delete && c.id) {
              await contactRepo.delete({ id: c.id, startup_id: deal.startup_id });
              continue;
            }

            // (B) identify if it's an update or create (with deduplication)
            let existing: StartupContact | null = null;
            if (c.id) {
              existing = await contactRepo.findOne({ where: { id: c.id, startup_id: deal.startup_id } });
            }
            if (!existing && c.email) {
              existing = await contactRepo.findOne({ 
                where: { email: c.email.toLowerCase().trim(), startup_id: deal.startup_id } 
              });
            }

            if (existing) {
              // Update
              await contactRepo.update(existing.id, {
                first_name: this.undef(normalizeName(c.first_name)),
                last_name: this.undef(normalizeName(c.last_name)),
                email: this.undef(c.email),
                role: this.undef(c.role),
                founder: this.undef(c.founder),
                linkedin_url: this.undef(c.linkedin_url),
                access_role: c.access_role ? c.access_role : undefined,
              } as QueryDeepPartialEntity<StartupContact>);

              const willBeFounder = c.founder ?? existing.founder;
              const currentEmail = (c.email ?? existing.email)?.toLowerCase().trim();

              if (willBeFounder && currentEmail) {
                const user = await mgr.getRepository(User).findOne({ where: { email: currentEmail } });
                
                // Re-invite if: newly a founder, OR email changed, OR it's an explicit re-invite (c.id missing but email found), OR forced via send_invite
                const isNewInvite = !existing.founder || (c.email && c.email !== existing.email) || (!c.id) || (c.send_invite === true);
                
                if (!user && isNewInvite) {
                  const fName = c.first_name || existing.first_name || 'Founder';
                  console.log(`[DealService] Sending co-founder invite to ${currentEmail}`);
                  await this.mailer.sendCoFounderInvite({
                    toEmail: currentEmail,
                    founderName: invitingFounderName,
                    coFounderName: fName,
                    startupName: startupName,
                  }).catch(e => this.logger.error(`Failed to send co-founder invite: ${e.message}`));
                } else if (user) {
                  // If send_invite is true, we force sending the "You've been added" email
                  if (c.send_invite === true || isNewInvite) {
                     console.log(`[DealService] User already exists for ${currentEmail}. Sending 'Member Added' notification.`);
                     const fName = c.first_name || existing.first_name || user.first_name || 'Founder';
                     await this.mailer.sendCoFounderAddedEmail({
                        toEmail: currentEmail,
                        founderName: invitingFounderName,
                        coFounderName: fName,
                        startupName: startupName,
                     }).catch(e => this.logger.error(`Failed to send co-founder added email: ${e.message}`));
                  }
                } else if (!isNewInvite) {
                  console.log(`[DealService] Skipping co-founder invite to ${currentEmail} - not a new invite.`);
                }
              }
            } else {
              // Create
              if (c.id) throw new BadRequestException(`Contact ${c.id} not found`);

              const createPayload: DeepPartial<StartupContact> = {
                startup_id: deal.startup_id,
                first_name: normalizeName(c.first_name ?? undefined) ?? undefined,
                last_name: normalizeName(c.last_name ?? undefined) ?? undefined,
                email: c.email ?? undefined,
                role: c.role ?? undefined,
                founder: c.founder ?? undefined,
                linkedin_url: c.linkedin_url ?? undefined,
                access_role: c.access_role === 'editor' ? 'editor' : 'viewer',
              };

              const created = contactRepo.create(createPayload);
              const saved = await contactRepo.save(created);

              if (saved.founder && saved.email) {
                const user = await mgr.getRepository(User).findOne({ where: { email: saved.email.toLowerCase().trim() } });
                if (!user) {
                  const fName = saved.first_name || 'Founder';
                  console.log(`[DealService] Sending co-founder invite to ${saved.email} (new contact)`);
                  await this.mailer.sendCoFounderInvite({
                    toEmail: saved.email,
                    founderName: invitingFounderName,
                    coFounderName: fName,
                    startupName: startupName,
                  }).catch(e => this.logger.error(`Failed to send co-founder invite: ${e.message}`));
                } else {
                  console.log(`[DealService] User already exists for ${saved.email}. Sending 'Member Added' notification (new contact).`);
                  const fName = saved.first_name || user.first_name || 'Founder';
                  await this.mailer.sendCoFounderAddedEmail({
                    toEmail: saved.email,
                    founderName: invitingFounderName,
                    coFounderName: fName,
                    startupName: startupName,
                  }).catch(e => this.logger.error(`Failed to send co-founder added email: ${e.message}`));
                }
              }
            }
          }
        }

        if (requestedEditorIds.length === 1) {
          const editorId = requestedEditorIds[0];
          await contactRepo
            .createQueryBuilder()
            .update(StartupContact)
            .set({ access_role: 'viewer' })
            .where('startup_id = :startupId', { startupId: deal.startup_id })
            .andWhere('id <> :editorId', { editorId })
            .execute();
          await contactRepo.update({ id: editorId, startup_id: deal.startup_id }, { access_role: 'editor' });
        } else {
          const allContacts = await contactRepo.find({ where: { startup_id: deal.startup_id } });
          const hasEditor = allContacts.some((c) => c.access_role === 'editor');
          if (!hasEditor) {
            let fallback: StartupContact | undefined;
            // Prefer the startup founder owner as editor when no explicit editor exists.
            if (founderOwnerEmail) {
              fallback = allContacts.find((c) => c.email?.toLowerCase().trim() === founderOwnerEmail);
              if (!fallback && deal.startup?.founder_user) {
                fallback = await contactRepo.save(
                  contactRepo.create({
                    startup_id: deal.startup_id,
                    first_name: deal.startup.founder_user.first_name ?? null,
                    last_name: deal.startup.founder_user.last_name ?? null,
                    email: deal.startup.founder_user.email,
                    founder: true,
                    role: 'Founder',
                    access_role: 'viewer',
                  }),
                );
              }
            }
            if (!fallback && actorEmail) {
              fallback = allContacts.find((c) => c.email?.toLowerCase().trim() === actorEmail);
            }
            fallback = fallback ?? allContacts.find((c) => c.founder) ?? allContacts[0];
            if (fallback) {
              await contactRepo.update({ startup_id: deal.startup_id }, { access_role: 'viewer' });
              await contactRepo.update({ id: fallback.id, startup_id: deal.startup_id }, { access_role: 'editor' });
            }
          }
        }
      }

      // (3) funding rounds
      let setCurrentToId: string | null | undefined = undefined;

      if (Array.isArray(dto.funding_rounds) && dto.funding_rounds.length) {
        for (const fr of dto.funding_rounds) {
          if (fr._delete && fr.id) {
            if (deal.current_round_id === fr.id) {
              throw new BadRequestException('Clear current_round_id before deleting the current round');
            }
            await roundRepo.delete({ id: fr.id, deal_id: deal.id });
            continue;
          }

          const roundType = this.coerceEnum(fr.round_type, RoundType);
          const instrument = this.coerceEnum(fr.instrument, FundingInstrument);
          const convType = this.coerceEnum(fr.instrument_type, ConvertibleInstrumentType);
          const basis = this.coerceEnum(fr.valuation_basis, ValuationBasis);

          // and use roundType/instrument/convType/basis instead of fr.round_type, etc.
          const setF = (key: keyof typeof fr, parsed: any) => {
            if (!(key in fr)) return undefined;
            if (fr[key] === null) return null;
            return parsed === null ? null : parsed;
          };

          const backCalc = (valUsdStr: string | number | null | undefined) => {
            const n = this.asNum(valUsdStr);
            if (n === null) return null;
            if (deal.currency === 'USD' || !metricsUsdPerUnit) return n;
            return n / metricsUsdPerUnit;
          };

          const base: QueryDeepPartialEntity<FundingRound> = {
            round_type: setF('round_type', roundType),
            instrument: setF('instrument', instrument),

            instrument_type:
              instrument === FundingInstrument.CONVERTIBLE_FINANCING
                ? setF('instrument_type', convType)
                : (instrument ? null : undefined),

            valuation_cap_usd:
              instrument === FundingInstrument.CONVERTIBLE_FINANCING
                ? setF('valuation_cap_usd', this.asNum(fr.valuation_cap_usd))
                : (instrument ? null : undefined),
                
            valuation_cap:
              instrument === FundingInstrument.CONVERTIBLE_FINANCING
                ? setF('valuation_cap_usd', backCalc(fr.valuation_cap_usd))
                : (instrument ? null : undefined),

            discount_percent:
              instrument === FundingInstrument.CONVERTIBLE_FINANCING
                ? setF('discount_percent', this.asNum(fr.discount_percent))
                : (instrument ? null : undefined),

            valuation_amount_usd:
              instrument === FundingInstrument.EQUITY
                ? setF('valuation_amount_usd', this.asNum(fr.valuation_amount_usd))
                : (instrument ? null : undefined),
                
            valuation_amount:
              instrument === FundingInstrument.EQUITY
                ? setF('valuation_amount_usd', backCalc(fr.valuation_amount_usd))
                : (instrument ? null : undefined),

            valuation_basis:
              instrument === FundingInstrument.EQUITY
                ? setF('valuation_basis', basis)
                : (instrument ? null : undefined),

            fundraising_amount_usd: setF('fundraising_amount_usd', this.asNum(fr.fundraising_amount_usd)),
            fundraising_amount: setF('fundraising_amount_usd', backCalc(fr.fundraising_amount_usd)),
          };

          let savedId = fr.id;

          if (fr.id) {
            const existing = await roundRepo.findOne({ where: { id: fr.id, deal_id: deal.id } });
            if (!existing) throw new BadRequestException('Funding round not found or not part of this deal');

            await roundRepo.update(fr.id, base);
          } else {
            const createPayload: DeepPartial<FundingRound> = { deal_id: deal.id, ...(base as any) };
            const created = roundRepo.create(createPayload);
            const saved = await roundRepo.save(created);
            savedId = saved.id;
          }

          if (fr.set_current) setCurrentToId = savedId!;
        }
      }

      // (4) pointer override
      if ('current_round_id' in dto) {
        setCurrentToId = dto.current_round_id === null ? null : dto.current_round_id;
      }

      if (setCurrentToId !== undefined) {
        if (setCurrentToId === null) {
          await dealRepo.update(deal.id, { current_round_id: undefined }); // clear
        } else {
          const belongs = await roundRepo.findOne({ where: { id: setCurrentToId, deal_id: deal.id } });
          if (!belongs) throw new BadRequestException('current_round_id does not belong to this deal');
          await dealRepo.update(deal.id, { current_round_id: setCurrentToId });
        }
      }
    });

    // Trigger AI score boost recalculation after deal/startup data changes
    await this.updateAiScoreBoost(id).catch(err => {
      this.logger.error(`Failed to update AI score boost for deal ${id}: ${err.message}`);
    });
  }


  // ---------------- Investor-submitted scoring ----------------

  /**
   * Create a new human (investor) score snapshot for a deal.
   * - requires at least one item
   * - each item must include {category_key, category_label, score, reason}
   * - status is 'completed' immediately for human submissions
   */
  async submitInvestorScore(dealId: string, dto: SubmitInvestorScoreDto) {
    const t0 = Date.now();
    this.logger.log(`submitInvestorScore:start deal=${dealId} user=${dto.user_id}`);

    // validate deal
    const deal = await this.deals.findOne({ where: { id: dealId } });
    if (!deal) {
      this.logger.warn(`submitInvestorScore:deal_not_found deal=${dealId}`);
      throw new NotFoundException('Deal not found');
    }

    this.logger.debug('DTO received in submitInvestorScore:', dto);

    // validate items
    if (!Array.isArray(dto.items) || dto.items.length === 0) {
      this.logger.warn(`submitInvestorScore:no_items deal=${dealId} user=${dto.user_id}`);
      throw new BadRequestException('At least one category score is required');
    }
    for (const it of dto.items) {
      if (!it?.category_key || !it?.category_label) {
        throw new BadRequestException('Each item requires category_key and category_label');
      }
      const s = Number(it.score);
      if (!Number.isFinite(s) || s < 0 || s > 100) {
        throw new BadRequestException('Score must be between 0 and 100');
      }
      if (!it.reason || !String(it.reason).trim()) {
        throw new BadRequestException('Reason is required for investor scores');
      }
    }

    // compute overall if missing
    const overall =
      dto.overall_score != null && Number.isFinite(dto.overall_score)
        ? Math.round(Number(dto.overall_score))
        : Math.round(
          dto.items.reduce((a, b) => a + Number(b.score || 0), 0) /
          dto.items.length,
        );

    const createdOrUpdated = await this.dealScores.manager.transaction(
      async (mgr) => {
        const dsRepo = mgr.getRepository(DealScore);
        const dsiRepo = mgr.getRepository(DealScoreItem);

        // 1. Check if investor already has a score for this deal
        let existing = await dsRepo.findOne({
          where: { deal_id: dealId, created_by: dto.user_id, origin: 'investor' },
          relations: ['items'],
        });

        if (existing) {
          // update overall + timestamp
          existing.overall_score = overall;
          existing.updated_at = new Date();
          await dsRepo.save(existing);

          // Update or insert each item
          for (const it of dto.items) {
            let existingItem = existing.items.find(
              (ei) => ei.category_key === it.category_key,
            );
            if (existingItem) {
              existingItem.score = Number(it.score);
              existingItem.reason = String(it.reason);
              existingItem.category_label = String(it.category_label);
              await dsiRepo.save(existingItem);
            } else {
              const newItem = dsiRepo.create({
                deal_score_id: existing.id,
                category_key: String(it.category_key),
                category_label: String(it.category_label),
                score: Number(it.score),
                reason: String(it.reason),
                answers: null,
              });
              await dsiRepo.save(newItem);
            }
          }

          return existing;
        } else {
          // create a new DealScore
          const scoreRow = dsRepo.create({
            deal_id: dealId,
            origin: 'investor',
            status: 'completed',
            created_by: dto.user_id,
            overall_score: overall,
          });
          const savedScore = await dsRepo.save(scoreRow);

          const items: DeepPartial<DealScoreItem>[] = dto.items.map((it) => ({
            deal_score_id: savedScore.id,
            category_key: String(it.category_key),
            category_label: String(it.category_label),
            score: Number(it.score),
            reason: String(it.reason),
            answers: null,
          }));

          await dsiRepo.save(items.map((x) => dsiRepo.create(x)));

          return savedScore;
        }
      },
    );

    const ms = Date.now() - t0;
    this.logger.log(
      `submitInvestorScore:done deal=${dealId} user=${dto.user_id} score_id=${createdOrUpdated.id} timeMs=${ms}`,
    );

    return this.getDealScoreById(createdOrUpdated.id);
  }


  /** Helper: load a DealScore (with items) by ID and format it. */
  async getDealScoreById(scoreId: string) {
    const score = await this.dealScores.findOne({
      where: { id: scoreId },
      relations: ['deal', 'creator', 'deal', 'items'],
      order: { items: { created_at: 'ASC' } as any },
    });
    if (!score) throw new NotFoundException('DealScore not found');

    return {
      id: score.id,
      deal_id: score.deal_id,
      origin: score.origin,
      status: score.status,
      overall_score: score.overall_score ?? null,
      created_by: score.created_by ?? null,
      created_at: score.created_at?.toISOString?.() ?? String(score.created_at),
      updated_at: score.updated_at?.toISOString?.() ?? String(score.updated_at),
      items: (score.items || []).map((it) => ({
        category_key: it.category_key,
        category_label: it.category_label,
        score: it.score,
        reason: it.reason ?? null,
        answers: it.answers ?? null,
      })),
    };
  }


  private async loadDealCore(dealId: string) {
    const deal = await this.deals.findOne({
      where: { id: dealId },
      relations: [
        'startup',
        'startup.founder_user', // <-- founder lives here
      ],
    });
    if (!deal) throw new NotFoundException('Deal not found');

    const startup = deal.startup;
    const startupName = startup?.name ?? 'Startup';

    // Prefer the founder-provided folder for access requests; fall back to our folder; else null
    const driveUrlPreferred =
      startup?.startup_dataroom_url ??
      startup?.our_dataroom_url ??
      null;

    // Founder is on startup.founder_user
    const founder = startup?.founder_user ?? null; // User | null

    return { deal, startup, founder, startupName, driveUrlPreferred };
  }

  /** Convert enum-ish snake strings to friendly labels. */
  private toTitleLabel(s?: string | null) {
    if (!s) return null;
    return s
      .replace(/_/g, ' ')
      .replace(/\bvc\b/gi, 'VC')
      .replace(/\bhnwi\b/gi, 'HNWI')
      .replace(/\basa\b/gi, 'ASA')
      .replace(/\bkiss\b/gi, 'KISS')
      .replace(/\bsafe\b/gi, 'SAFE')
      .replace(/\b([a-z])/g, (m) => m.toUpperCase());
  }

  /** Primary role label from roles[] (simple heuristic). */
  private getPrimaryRoleLabel(user: User): string {
    const roles = user.roles ?? [];
    if (roles.includes(UserRole.INVESTOR)) return 'Investor';
    if (roles.includes(UserRole.CONNECTOR)) return 'Connector';
    if (roles.includes(UserRole.STARTUP)) return 'Founder';
    if (roles.includes(UserRole.ADMIN)) return 'Admin';
    return 'User';
  }

  /** First investor type from role_types.investor[], prettified. */
  private getInvestorTypeLabel(user: User): string | null {
    const rt = (user.role_types ?? {}) as Record<string, string[]>;
    const inv = rt[UserRole.INVESTOR] ?? rt['investor'] ?? [];
    const first = Array.isArray(inv) && inv.length ? inv[0] : null; // e.g., "vc_fund"
    return this.toTitleLabel(first);
  }

  // Fetch current user with role+investorType using your actual schema
  private async loadUserCore(userId: string) {
    const user = await this.users.findOne({ where: { id: userId } });
    if (!user) throw new NotFoundException('User not found');

    const requesterName =
      [user.first_name, user.last_name].filter(Boolean).join(' ')
      || user.organization_name
      || user.email;

    const requesterRole = this.getPrimaryRoleLabel(user);
    const investorType = this.getInvestorTypeLabel(user);

    return { user, requesterName, requesterRole, investorType };
  }

  /** Request Access → emails the founder of this deal’s startup. */
  async requestDataroomAccess(dealId: string, requesterUserId: string, note?: string) {
    const { founder, startupName, driveUrlPreferred } = await this.loadDealCore(dealId);
    if (!founder?.email) throw new NotFoundException('Founder email unavailable for this deal');

    const { user, requesterName, requesterRole, investorType } = await this.loadUserCore(requesterUserId);

    await this.mailer.sendDataroomAccessRequestToFounder({
      founderEmail: founder.email,
      founderFirstName: founder.first_name ?? '',
      founderLastName: founder.last_name ?? '',
      requesterName,
      requesterEmail: user.email,
      requesterRole,
      investorType, // may be null if not investor
      startupName,
      dealId,
      // Prefer founder’s folder; fallback was selected in loadDealCore
      driveUrl: driveUrlPreferred ?? undefined,
      dashboardUrl: `${process.env.FRONTEND_URL}/deal/${encodeURIComponent(dealId)}`,
    });

    // Optional: persist audit row
    // await this.accessRequestRepo.save({ deal_id: dealId, requester_user_id: requesterUserId, note });

    return { status: 'ok' as const };
  }

  /** Invite someone to view this deal → emails the invitee. */
  /** Invite someone to view this deal → emails the invitee. */
  async inviteViewerToDeal(dealId: string, inviterUserId: string, toEmail: string, note?: string) {
    const { startupName } = await this.loadDealCore(dealId);

    const inviter = await this.users.findOne({ where: { id: inviterUserId } });
    if (!inviter) throw new NotFoundException('Inviter not found');

    // Use FIRST name when available (per your spec)
    const inviterName =
      inviter.first_name?.trim() ||
      inviter.organization_name?.trim() ||
      inviter.email;

    // Map top-level roles to the copy values you want: founder | investor | connector
    const roles = new Set(inviter.roles ?? []);
    let inviterRole: 'Founder' | 'Investor' | 'Connector' = 'Connector'; // sensible default

    if (roles.has(UserRole.STARTUP)) {
      inviterRole = 'Founder';
    } else if (roles.has(UserRole.INVESTOR)) {
      inviterRole = 'Investor';
    } else if (roles.has(UserRole.CONNECTOR)) {
      inviterRole = 'Connector';
    }

    // Guard: prevent inviting a user who already has a founder (startup) role
    const inviteeCheck = await this.users.findOne({ where: { email: toEmail.toLowerCase().trim() } });
    if (inviteeCheck && inviteeCheck.roles?.includes(UserRole.STARTUP)) {
      throw new BadRequestException('This person is registered as a founder and cannot be invited as an investor.');
    }

    await this.mailer.sendDealInviteEmail({
      toEmail,
      inviterName,
      inviterRole,          // NEW
      startupName,
      dealId,
      note,
      signupUrl: `${process.env.FRONTEND_URL}/deal/${encodeURIComponent(dealId)}`,
    });

    // [NEW] If the invitee exists as a user, auto-create a connection request
    try {
      const invitee = inviteeCheck;
      if (invitee && invitee.id !== inviterUserId) {
         // Create the request (Founder -> Investor)
         await this.connectionsService.createRequest(
           inviterUserId, 
           dealId, 
           note || "Invited via Deal Invite",
           ConnectionIntent.INVITE_TO_DEAL, // Specific intent
           invitee.id
         ).catch(err => {
            // Ignore duplicate errors, etc.
            this.logger.warn(`[DealService] Auto-connection request skipped: ${err.message}`);
         });
         this.logger.log(`[DealService] Created auto-connection request for existing user ${invitee.email}`);
      }
    } catch (e) {
      this.logger.warn(`[DealService] Failed to enhance invite with connection request`, e);
      // swallow error so we don't fail the email send
    }

    return { status: 'ok' as const };
  }

  async remove(id: string, userId: string) {
    console.log(`[DealService] remove called for deal ${id} by user ${userId}`);
    const deal = await this.deals.findOne({
      where: { id },
      relations: ['startup', 'startup.founder_user', 'pitch_deck', 'pitch_deck.uploaded_by'],
    });

    if (!deal) {
      console.log(`[DealService] deal ${id} not found`);
      throw new NotFoundException('Deal not found');
    }

    const user = await this.users.findOne({ where: { id: userId } });
    const isAdmin = user?.roles?.includes(UserRole.ADMIN);
    const isFounder = deal.startup?.founder_user?.id === userId;
    const isUploader = deal.pitch_deck?.uploaded_by?.id === userId;

    console.log(`[DealService] User roles - isAdmin: ${isAdmin}, isFounder: ${isFounder}, isUploader: ${isUploader}`);

    if (!isAdmin && !isFounder && !isUploader) {
      console.log(`[DealService] Permission denied for user ${userId} on deal ${id}`);
      throw new ForbiddenException('You do not have permission to delete this deal');
    }

    if (deal.pitch_deck?.status === PitchDeckStatus.VERIFIED) {
      console.log(`[DealService] Cannot delete verified deal ${id}`);
      throw new ForbiddenException('Cannot delete a verified deal');
    }

    const startupId = deal.startup_id;
    const deckId = deal.pitch_deck_id;

    console.log(`[DealService] Starting deletion transaction for deal ${id}, startup ${startupId}, deck ${deckId}`);
    try {
      await this.deals.manager.transaction(async (mgr) => {
        await mgr.getRepository(Deal).delete(id);
        if (startupId) await mgr.getRepository(Startup).delete(startupId);
        if (deckId) await mgr.getRepository(PitchDeck).softDelete(deckId);
      });
      console.log(`[DealService] Deletion successful for deal ${id}`);
    } catch (err) {
      console.error(`[DealService] Deletion failed for deal ${id}:`, err);
      throw err;
    }

    return { deleted: true };
  }

  /** Log a 'view' event for a deal, skipping if the user is the owner or a team member. */
  async logDealView(dealId: string, userId?: string) {
    if (!userId) return;

    // Load deal + startup contacts to check if user is a team member
    const deal = await this.deals.findOne({
      where: { id: dealId },
      relations: ['startup', 'startup.startup_contacts'],
    });

    if (!deal) return;

    const user = await this.users.findOne({ where: { id: userId } });
    if (!user) return;

    const isTeamMember = deal.startup?.startup_contacts?.some(
      c => c.email?.toLowerCase().trim() === user.email?.toLowerCase().trim()
    );

    const isOwner = deal.startup?.founder_user_id === userId;

    if (isOwner || isTeamMember) {
      this.logger.debug(`Skipping view log for owner/team member: deal=${dealId} user=${userId}`);
      return;
    }

    await this.events.save(
      this.events.create({
        user_id: userId,
        deal_id: dealId,
        action: 'view',
      }),
    );

    this.logger.log(`Deal view logged: deal=${dealId} user=${userId}`);
  }

  /**
   * Calculates a completeness percentage (0-100) based on Traction and Terms.
   * Mirrors frontend logic in DealCompleteness.tsx
   */
  calculateCompleteness(deal: Deal): number {
    const metrics = deal.startup?.metrics;
    const currentRound = deal.current_round;
    const NOW_YEAR = new Date().getFullYear();

    const isFilled = (val: any) => !!(val?.toString()?.trim()?.length > 0);

    const getMetricCompleteness = (labels: string[]): number => {
      if (!metrics?.rows) return 0;
      let maxWeight = 0;
      metrics.rows.forEach((r: any) => {
        const hasValue = labels.some(label => {
          const val = r.cells && r.cells[label];
          return (typeof val === 'number' && !isNaN(val)) || (isFilled(val) && val !== "-");
        });

        if (hasValue) {
          const year = Number(r.year);
          if (year === NOW_YEAR) maxWeight = Math.max(maxWeight, 1.0);
          else if (year === NOW_YEAR - 1) maxWeight = Math.max(maxWeight, 0.8);
          else if (year < NOW_YEAR - 1) maxWeight = Math.max(maxWeight, 0.4);
        }
      });
      return maxWeight;
    };

    // Traction fields (Total Weight: 60)
    const tractionFields = [
      { labels: ['ARR'], weight: 1 },
      { labels: ['Growth %', 'Revenue Growth'], weight: 1 },
      { labels: ['Gross Margin %', 'Gross Margin'], weight: 1 },
      { labels: ['LTV', 'LTV (USD $)'], weight: 1 },
      { labels: ['CAC', 'CAC (USD $)'], weight: 1 },
      { labels: ['NRR %', 'NRR'], weight: 1 },
    ];

    let tractionScore = 0;
    tractionFields.forEach(f => {
      tractionScore += getMetricCompleteness(f.labels);
    });
    const tractionPercent = (tractionScore / tractionFields.length) * 60;

    // Terms fields (Total Weight: 40)
    const termsFields = [
      { isComplete: !!currentRound?.fundraising_amount_usd },
      { isComplete: isFilled(currentRound?.instrument) || isFilled(currentRound?.instrument_type) },
      { isComplete: !!currentRound?.valuation_amount_usd || !!currentRound?.valuation_cap_usd },
    ];

    let termsScore = 0;
    termsFields.forEach(f => {
      if (f.isComplete) termsScore += 1;
    });
    const termsPercent = (termsScore / termsFields.length) * 40;

    return Math.round(tractionPercent + termsPercent);
  }

  /**
   * Updates the latest AI score boost based on current deal completeness.
   */
  async updateAiScoreBoost(dealId: string) {
    const deal = await this.deals.findOne({
      where: { id: dealId },
      relations: ['startup', 'current_round'],
    });

    if (!deal) return;

    const latestAiScore = await this.dealScores.findOne({
      where: { deal_id: dealId, origin: 'ai', status: 'completed' },
      order: { created_at: 'DESC' },
    });

    if (!latestAiScore) return;

    const completeness = this.calculateCompleteness(deal);
    
    // If base_score is not set, we use the current overall_score as base_score (migration path)
    const baseScore = latestAiScore.base_score ?? latestAiScore.overall_score ?? 0;
    
    // Boost: up to 10 points based on completeness (100% completeness = +10 pts)
    const boost = Math.round(completeness * 0.1);
    const newOverallScore = Math.min(100, baseScore + boost);

    await this.dealScores.update(latestAiScore.id, {
      base_score: baseScore,
      completeness_score: completeness,
      overall_score: newOverallScore,
    });

    this.logger.log(`Updated AI Score boost for deal ${dealId}: base=${baseScore}, completeness=${completeness}, boost=${boost}, total=${newOverallScore}`);
  }

  /**
   * Returns all investor notes for a deal, only callable by the deal's founder/team.
   */
  async getInvestorNotesForDeal(
    dealId: string,
    requesterId: string,
  ): Promise<{ investor_name: string; note: string }[]> {
    // Verify deal exists
    const deal = await this.deals.findOne({
      where: { id: dealId },
      relations: ['startup', 'startup.startup_contacts'],
    });
    if (!deal) throw new NotFoundException('Deal not found');

    // Verify requester is a founder/team member of this deal
    const requester = await this.users.findOne({ where: { id: requesterId } });
    const isAdmin = requester?.roles?.includes(UserRole.ADMIN);
    const isOwner = deal.startup?.founder_user_id === requesterId;
    const isTeamMember = deal.startup?.startup_contacts?.some(
      c => c.email?.toLowerCase().trim() === requester?.email?.toLowerCase().trim(),
    );

    if (!isAdmin && !isOwner && !isTeamMember) {
      throw new ForbiddenException('Access denied');
    }

    const rows = await this.investorDeals
      .createQueryBuilder('id')
      .innerJoin('id.user', 'u')
      .select([
        'id.investor_note AS note',
        `CONCAT(u.first_name, ' ', u.last_name) AS investor_name`,
      ])
      .where('id.deal_id = :dealId', { dealId })
      .andWhere('id.investor_note IS NOT NULL')
      .andWhere("id.investor_note != ''")
      .getRawMany();

    return rows.map(r => ({
      investor_name: (r.investor_name ?? 'Investor').trim(),
      note: r.note as string,
    }));
  }

  async changeCurrency(dealId: string, newCurrency: string, actingUserId?: string): Promise<void> {
    if (!isSupportedCurrency(newCurrency)) {
      throw new BadRequestException(`Unsupported currency: ${newCurrency}`);
    }

    // ACL check: load deal with contacts/founder to mirror updateDealFlexible permission posture.
    const dealForAuth = await this.deals.findOne({
      where: { id: dealId },
      relations: ['startup', 'startup.founder_user'],
    });
    if (!dealForAuth) throw new NotFoundException('Deal not found');

    if (actingUserId) {
      const actor = await this.users.findOne({ where: { id: actingUserId } });
      const isAdmin = (actor?.roles ?? []).includes(UserRole.ADMIN);
      if (!isAdmin) {
        const startupContacts = await this.contacts.find({ where: { startup_id: dealForAuth.startup_id } });
        const actorEmail = actor?.email?.toLowerCase().trim() ?? '';
        const actorContact = startupContacts.find(
          (c) => !!c.email && c.email.toLowerCase().trim() === actorEmail,
        );
        const hasExplicitEditor = startupContacts.some((c) => c.access_role === 'editor');
        const actorIsLegacyFounderOwner =
          !hasExplicitEditor && dealForAuth.startup?.founder_user_id === actingUserId;
        const actorIsEditor = actorContact?.access_role === 'editor' || actorIsLegacyFounderOwner;
        if (!actorIsEditor) {
          throw new ForbiddenException('Only the current editor can change the deal currency.');
        }
      }
    }

    let usdPerUnit = 1;
    let fxAsOfDate: string | null = null;
    if (newCurrency !== 'USD') {
      const lookup = await this.fxService.getRate(newCurrency, new Date());
      usdPerUnit = lookup.usd_per_unit;
      fxAsOfDate = lookup.as_of_date;
    }

    await this.dataSource.transaction(async (manager) => {
      const deal = await manager.findOne(Deal, {
        where: { id: dealId },
        relations: ['startup', 'funding_rounds'],
      });
      if (!deal) throw new NotFoundException('Deal not found');

      deal.currency = newCurrency;
      deal.fx_as_of_date = fxAsOfDate;
      await manager.save(deal);

      for (const r of deal.funding_rounds ?? []) {
        r.fundraising_amount_usd = r.fundraising_amount != null
          ? Number(r.fundraising_amount) * usdPerUnit
          : (null as any);
        r.valuation_amount_usd = r.valuation_amount != null
          ? Number(r.valuation_amount) * usdPerUnit
          : (null as any);
        r.valuation_cap_usd = r.valuation_cap != null
          ? Number(r.valuation_cap) * usdPerUnit
          : (null as any);
        await manager.save(r);
      }

      if (deal.startup) {
        // annual_revenue is text; only recompute usd if numeric
        const raw = deal.startup.annual_revenue;
        if (raw && Number.isFinite(Number(raw))) {
          deal.startup.annual_revenue_usd = String(Number(raw) * usdPerUnit);
        }
        const m: any = deal.startup.metrics;
        if (m && Array.isArray(m.rows)) {
          const MONEY_COLS = ['Revenue', 'ARR', 'LTV', 'CAC'];
          for (const row of m.rows) {
            if (!row?.cells) continue;
            for (const col of MONEY_COLS) {
              const cell = row.cells[col];
              if (cell && typeof cell === 'object' && 'value' in cell) {
                cell.value_usd = cell.value != null ? cell.value * usdPerUnit : null;
              }
            }
          }
        }
        await manager.save(deal.startup);
      }
    });
  }
}