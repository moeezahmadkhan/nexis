import { Injectable, Logger, NotFoundException, ForbiddenException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Deal } from './entities/deal.entity';
import { InvestorDealStageHistory } from './entities/investor-deal-stage-history.entity';
import { RecommendDealsDto } from './dto/recommend-deals.dto';
import { User } from '../user/entities/user.entity';
import { InvestorDeal } from './entities/investor-deal-entity';
import { PipelineStage, UserRole } from '../common/enum';
import { InvestorDealListItemDto } from './dto/deal-list-item.dto';
import { InvestorFeatureWeight } from './entities/investor-feature-weight.entity';
import { DealEvent } from './entities/deal-event.entity';
import { InvestmentThesisDto, ApplyThesisDto } from './dto/investment-thesis.dto';
import { StartupContact } from '../startup/entities/startup-contact.entity';

import { MailerService } from '../mailer/mailer.service';

@Injectable()
export class InvestorDealService {
    private readonly logger = new Logger(InvestorDealService.name);

    constructor(
        @InjectRepository(Deal) private readonly deals: Repository<Deal>,
        @InjectRepository(InvestorDeal) private readonly investorDeals: Repository<InvestorDeal>,
        @InjectRepository(InvestorDealStageHistory) private readonly stageHistory: Repository<InvestorDealStageHistory>,
        @InjectRepository(User) private readonly users: Repository<User>,
        @InjectRepository(InvestorFeatureWeight)
        private readonly weightsRepo: Repository<InvestorFeatureWeight>,
        @InjectRepository(DealEvent)
        private readonly eventsRepo: Repository<DealEvent>,
        @InjectRepository(StartupContact)
        private readonly contactRepo: Repository<StartupContact>,
        private readonly mailer: MailerService, 
    ) { }

    private static readonly LEARN_RATE_ADD = 0.15;
    private static readonly LEARN_RATE_SKIP = -0.1;
    private static readonly WEIGHT_CAP = 5.0;
    private static readonly INIT_PROFILE_FACTOR = 2.0; // seed weights are 2× normal "add"
    private static readonly USER_THESIS_FACTOR = 2.0; // direct user edits: 2× add / 2× skip

    /** Minimum score for a deal to be considered recommended. */
    private static readonly MIN_SCORE_TO_RECOMMEND = Number(process.env.MIN_SCORE_TO_RECOMMEND ?? 20);
    /** Emit detailed per-deal scoring events if set to "1". */
    private static readonly LOG_SCORING_EVENTS = process.env.LOG_SCORING_EVENTS === '1';

    // ---------- Logging ----------
    private jlog(
        level: 'log' | 'debug' | 'warn' | 'error',
        event: string,
        payload: Record<string, any> = {},
    ) {
        const line = JSON.stringify({ event, ...payload });
        (this.logger as any)[level](line);
    }
    // ---------- Static orders ----------
    private static readonly STAGE_ORDER = [
        'idea_mvp',
        'pre_seed',
        'seed',
        'series_a',
        'series_b',
        'series_c',
        'series_d',
        'series_e',
    ] as const;

    private static readonly ARR_RANGE_ORDER = [
        'Pre-revenue',
        '0 - $100k',
        '$100k - $300k',
        '$300k - $1M',
        '$1M - $3M',
        '$3M - $10M',
        '$10M - $25M',
        '$25M - $50M',
        '$50M - $100M',
        '$100M+',
    ] as const;

    private weightDeltaAdd(mult = 1) {
        return InvestorDealService.LEARN_RATE_ADD * mult;
    }
    private weightDeltaSkip(mult = 1) {
        return InvestorDealService.LEARN_RATE_SKIP * mult;
    }

    private normFeature(key: string, value: unknown): string | null {
        if (value == null) return null;
        const raw = String(value).trim();
        if (!raw) return null;

        // helper: lower + underscores→spaces + collapse whitespace
        const canon = (s: string) =>
            s.toLowerCase().replace(/_/g, ' ').replace(/\s+/g, ' ').trim();

        switch (key) {
            case 'sector':
                return raw;
            case 'region':
                return raw;
            case 'tag':
                return canon(raw);

            case 'country':
                return raw.toUpperCase();

            case 'stage':
                return this.normStage(raw); // already canonicalizes

            case 'pre_product':
            case 'pre_revenue':
                if (typeof value === 'boolean') return value ? '1' : '0';
                if (/^(true|1)$/i.test(raw)) return '1';
                if (/^(false|0)$/i.test(raw)) return '0';
                return null;

            case 'arr':
                // keep label as-is but trimmed
                return raw;

            default:
                return raw;
        }
    }


    private capWeight(x: number) {
        return Math.max(-InvestorDealService.WEIGHT_CAP, Math.min(InvestorDealService.WEIGHT_CAP, x));
    }

    /** One place to normalize, upsert/insert, bump counts, and LOG before/after. */
    private async adjustWeight(
        userId: string,
        feature_key: string,
        raw_feature_value: unknown,
        delta: number,
        meta?: {
            reason?: string;           // e.g., 'add_deal', 'skip_deal', 'seed_from_profile', 'apply_user_thesis'
            source?: string;           // e.g., 'user_action', 'profile', 'system'
            context?: Record<string, any>; // extra payload (deal_id, etc.)
        }
    ) {
        const feature_value = this.normFeature(feature_key, raw_feature_value);
        if (!feature_value) {
            this.jlog('warn', 'weight.update.skipped.normalization_failed', {
                userId, feature_key, raw_feature_value, delta, ...(meta ?? {}),
            });
            return;
        }

        const existing = await this.weightsRepo.findOne({ where: { user_id: userId, feature_key, feature_value } });

        if (existing) {
            const before = existing.weight;
            const beforePos = existing.positive_count ?? 0;
            const beforeNeg = existing.negative_count ?? 0;

            existing.weight = this.capWeight(existing.weight + delta);
            if (delta > 0) existing.positive_count = beforePos + 1;
            else if (delta < 0) existing.negative_count = beforeNeg + 1;

            await this.weightsRepo.save(existing);

            this.jlog('log', 'weight.update', {
                userId, feature_key, feature_value,
                delta,
                before_weight: before,
                after_weight: existing.weight,
                before_positive_count: beforePos,
                after_positive_count: existing.positive_count,
                before_negative_count: beforeNeg,
                after_negative_count: existing.negative_count,
                updated: true,
                created: false,
                ...(meta ?? {}),
            });
        } else {
            const row = this.weightsRepo.create({
                user_id: userId,
                feature_key,
                feature_value,
                weight: this.capWeight(delta),
                positive_count: delta > 0 ? 1 : 0,
                negative_count: delta < 0 ? 1 : 0,
            });
            await this.weightsRepo.save(row);

            this.jlog('log', 'weight.update', {
                userId, feature_key, feature_value,
                delta,
                before_weight: 0,
                after_weight: row.weight,
                before_positive_count: 0,
                after_positive_count: row.positive_count,
                before_negative_count: 0,
                after_negative_count: row.negative_count,
                updated: false,
                created: true,
                ...(meta ?? {}),
            });
        }
    }

    /** Batch helper (keeps logging per-item) */
    private async adjustWeights(
        userId: string,
        list: Array<[string, unknown]>,
        delta: number,
        meta?: { reason?: string; source?: string; context?: Record<string, any> }
    ) {
        for (const [k, v] of list) {
            await this.adjustWeight(userId, k, v, delta, meta);
        }
    }

    // ---------- Normalizers / indexers ----------
    private normStage(raw?: string | null): string | null {
        if (!raw) return null;
        const s = String(raw).toLowerCase().replace(/[-\s]+/g, '_').trim();
        if (s.includes('pre') && s.includes('seed')) return 'pre_seed';
        if (s === 'seed') return 'seed';
        const m = s.match(/series_?([a-e])/);
        if (m) return `series_${m[1]}`;
        return s;
    }

    private stageIndex(raw?: string | null): number | null {
        const key = this.normStage(raw);
        const idx = InvestorDealService.STAGE_ORDER.indexOf(key as any);
        return idx >= 0 ? idx : null;
    }

    /** case-insensitive, ignores trailing "ARR" */
    private revenueIndex(raw?: string | null): number | null {
        if (!raw) return null;
        const clean = (s: string) =>
            s.toLowerCase().replace(/\s+/g, ' ').replace(/\s*arr\s*$/, '').trim();
        const needle = clean(String(raw));
        const idx = InvestorDealService.ARR_RANGE_ORDER.findIndex(
            (o) => clean(o) === needle,
        );
        return idx >= 0 ? idx : null;
    }



    private toTagArray(raw: any): string[] | null {
        if (Array.isArray(raw)) return raw;
        if (typeof raw === 'string') {
            return raw
                .replace(/[{}]/g, '')
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean);
        }
        return null;
    }

    // ---------- Public API ----------

    private async loadInvestorProfileFromDb(userId: string): Promise<any | null> {
        const user = await this.users
            .createQueryBuilder('u')
            .select(['u.id', 'u.profile_metadata'])
            .where('u.id = :userId', { userId })
            .getOne();

        const meta = (user as any)?.profile_metadata ?? null;
        return meta?.investor ?? null;
    }

    private async seedWeightsFromProfileIfEmpty(userId: string) {
        const existingCount = await this.weightsRepo.count({ where: { user_id: userId } });
        if (existingCount > 0) return false; // nothing to do

        const inv = await this.loadInvestorProfileFromDb(userId);
        if (!inv) return false;

        const mult = InvestorDealService.INIT_PROFILE_FACTOR;
        const addDelta = this.weightDeltaAdd(mult);   // e.g., 0.30 if base is 0.15
        const subDelta = this.weightDeltaSkip(mult);  // e.g., -0.20 if base is -0.10

        const sectorNames: string[] = Array.isArray(inv.sectors?.names)
            ? inv.sectors.names
            : Array.isArray(inv.sectors)
                ? inv.sectors
                : [];

        for (const s of sectorNames) {
            await this.adjustWeight(userId, "sector", s, addDelta, {
                reason: "seed_from_profile",
                source: "profile",
            });
        }

        // regions & countries
        for (const r of inv.regions ?? inv.geographies ?? []) {
            await this.adjustWeight(userId, 'region', r, addDelta, { reason: 'seed_from_profile', source: 'profile' });

        }
        for (const c of inv.countries ?? []) {
            await this.adjustWeight(userId, 'country', c, addDelta, { reason: 'seed_from_profile', source: 'profile' });

        }

        // stages
        for (const st of inv.stages ?? []) {
            await this.adjustWeight(userId, 'stage', st, addDelta, { reason: 'seed_from_profile', source: 'profile' });

        }

        // revenue range minimum
        // revenue range minimum
        const minRev = inv.minimum_revenue ?? null;
        const invIdx = this.revenueIndex(minRev);
        if (invIdx != null) {
            for (let i = 0; i < InvestorDealService.ARR_RANGE_ORDER.length; i++) {
                const bucket = InvestorDealService.ARR_RANGE_ORDER[i];
                if (i >= invIdx) {
                    // selected & higher → positive (half strength)
                    await this.adjustWeight(userId, 'arr', bucket, addDelta / 2, { reason: 'seed_from_profile', source: 'profile' });
                } else {
                    // below min → negative (half strength)
                    await this.adjustWeight(userId, 'arr', bucket, (this.weightDeltaSkip(InvestorDealService.INIT_PROFILE_FACTOR)) / 2, { reason: 'seed_from_profile', source: 'profile' });

                }
            }
        }

        // booleans
        if (inv.pre_product === false || inv.pre_product === true) {
            await this.adjustWeight(userId, 'pre_product', inv.pre_product, addDelta, { reason: 'seed_from_profile', source: 'profile' });

        }
        if (inv.pre_revenue === false || inv.pre_revenue === true) {
            await this.adjustWeight(userId, 'pre_revenue', inv.pre_revenue, addDelta, { reason: 'seed_from_profile', source: 'profile' });

        }

        // tags from additional criteria
        if (inv.additional_criteria) {
            const tokens = String(inv.additional_criteria)
                .toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
            for (const t of tokens) await this.adjustWeight(userId, 'tag', t, addDelta / 2, { reason: 'seed_from_profile', source: 'profile' });

        }

        this.jlog('log', 'seed.weights.from_profile', {
            userId, sectors: sectorNames?.length ?? 0,
            regions: (inv.regions ?? inv.geographies ?? []).length ?? 0,
            countries: (inv.countries ?? []).length ?? 0,
            stages: (inv.stages ?? []).length ?? 0,
            min_revenue: minRev ?? null,
        });

        return true;
    }

    /**
  * Remove a deal from an investor's pipeline and clean up related rows.
  * - Idempotent: returns silently if the row doesn't exist.
  * - If updateWeights=true, applies the same negative delta as "skip".
  */
    async removeFromMyDeals(
        investorDealId: string,
        opts?: { updateWeights?: boolean }
    ): Promise<void> {
        const updateWeights = opts?.updateWeights ?? true;

        this.logger.log(`removeFromMyDeals:start investorDealId=${investorDealId}`);

        // Load the investor_deal row
        const invDeal = await this.investorDeals.findOne({ where: { id: investorDealId } });
        if (!invDeal) {
            this.logger.warn(`removeFromMyDeals:not_found investorDealId=${investorDealId}`);
            return; // idempotent
        }

        // Already dropped? nothing to do (but still log the event for analytics if you want)
        if (invDeal.stage === PipelineStage.DROPPED) {
            this.logger.debug(`removeFromMyDeals:already_dropped investorDealId=${investorDealId}`);
            await this.eventsRepo.save(
                this.eventsRepo.create({ user_id: invDeal.user_id, deal_id: invDeal.deal_id, action: 'remove' }),
            );
            return;
        }

        // Fetch Deal (for weight updates)
        const deal = await this.deals.findOne({ where: { id: invDeal.deal_id } });

        await this.investorDeals.manager.transaction(async (trx) => {
            const investorDealsRepo = trx.getRepository(InvestorDeal);
            const historyRepo = trx.getRepository(InvestorDealStageHistory);
            const eventsRepo = trx.getRepository(DealEvent);

            // 1) Move stage → DROPPED (keep the row)
            await investorDealsRepo.update(invDeal.id, {
                stage: PipelineStage.DROPPED,
                stage_set_at: new Date(),
            });

            // 2) Record stage history
            await historyRepo.save(
                historyRepo.create({
                    user_id: invDeal.user_id,
                    deal_id: invDeal.deal_id,
                    from_stage: invDeal.stage ?? null,
                    to_stage: PipelineStage.DROPPED,
                    reason: 'removed_by_investor',
                }),
            );

            // 3) Immutable event
            await eventsRepo.save(
                eventsRepo.create({
                    user_id: invDeal.user_id,
                    deal_id: invDeal.deal_id,
                    action: 'remove',
                }),
            );
        });

        // 4) Negative learning (treat as skip)
        if (updateWeights && deal) {
            try {
                await this.updateInvestorFeatureWeights(invDeal.user_id, deal, 'skip');
                this.logger.debug(
                    `removeFromMyDeals:weights updated user=${invDeal.user_id} deal=${deal.id}`,
                );
            } catch (e) {
                this.logger.warn(
                    `removeFromMyDeals:weights update failed user=${invDeal.user_id} deal=${invDeal.deal_id} err=${String(e)}`,
                );
            }
        }

        this.logger.log(
            `removeFromMyDeals:done user=${invDeal.user_id} investorDealId=${investorDealId} dealId=${invDeal.deal_id}`,
        );
    }


    /** Updates weights when investor adds or skips a startup (now fully normalized + logged). */
    async updateInvestorFeatureWeights(
        userId: string,
        deal: Deal,
        action: 'add' | 'skip'
    ) {
        const delta = action === 'add'
            ? InvestorDealService.LEARN_RATE_ADD
            : InvestorDealService.LEARN_RATE_SKIP;

        const row = await this.deals
            .createQueryBuilder('deal')
            .leftJoinAndSelect('deal.startup', 'startup')
            .leftJoinAndSelect('startup.sector', 'sector')
            .leftJoinAndSelect('deal.current_round', 'cr')         // <-- add this
            .where('deal.id = :id', { id: deal.id })
            .getOne();

        if (!row?.startup) return;
        const s = row.startup as any;

        const features: Array<[string, unknown]> = [];

        // Use sector.name (more human-friendly) but normFeature fixes both anyway
        if (row.startup?.sector?.name ?? row.startup?.sector?.denormalized_name) {
            features.push(['sector', row.startup.sector.name ?? row.startup.sector.denormalized_name]);
        }

        if (s.region) features.push(['region', s.region]);
        if (s.country) features.push(['country', s.country]);
        if (s.annual_revenue_usd) features.push(['arr', s.annual_revenue_usd]);

        //  stage from current_round
        const stageNorm = this.normStage(row?.current_round?.round_type ?? null);
        console.log('stageNorm=', stageNorm);
        if (stageNorm) { features.push(['stage', stageNorm]); }

        if (s.is_pre_product != null) features.push(['pre_product', !!s.is_pre_product]);
        if (s.metrics && (s.metrics as any)?.is_pre_revenue != null) {
            features.push(['pre_revenue', !!(s.metrics as any).is_pre_revenue]);
        }

        const tagArr = Array.isArray(s.tags) ? s.tags : this.toTagArray(s.tags) ?? [];
        for (const tag of tagArr) features.push(['tag', tag]);

        console.log('features=', features);
        await this.adjustWeights(userId, features, delta, {
            reason: action === 'add' ? 'add_deal' : 'skip_deal',
            source: 'user_action',
            context: { deal_id: deal.id },
        });

        await this.eventsRepo.save(
            this.eventsRepo.create({ user_id: userId, deal_id: deal.id, action })
        );

        this.jlog('log', 'weights.batch.update', {
            userId,
            deal_id: deal.id,
            action,
            features_count: features.length,
            delta,
        });

        // [NEW] Trigger Email 4: Investor Interest (action='add')
        if (action === 'add') {
             // Need founder + investor details for the investor-interest email and
             // the subsequent \"build connection\" flow.
             const full = await this.deals.findOne({ 
                 where: { id: deal.id },
                 relations: ['startup', 'startup.founder_user'] 
             });
             const investor = await this.users.findOne({ where: { id: userId } });

             if (full?.startup?.founder_user?.email && investor) {
                 const founderUser = full.startup.founder_user;
                 const startupName = full.startup.name || 'your startup';
                 const founderName = founderUser.first_name || 'Founder';
                 const investorName = `${investor.first_name || ''} ${investor.last_name || ''}`.trim() || 'An Investor';

                 // 'saved' or 'high_score'? 'add' usually means Swipe Right / Interest.
                 // We'll map 'add' -> 'saved' for the email template (generic usage).
                 await this.mailer
                   .sendInvestorInterest(
                     founderUser.email,
                     founderName,
                     investorName,
                     'saved',
                     {
                       dealId: full.id,
                       founderUserId: founderUser.id,
                       investorUserId: investor.id,
                       startupName,
                     },
                   )
                   .catch(e => this.logger.error(`Failed to send interest email: ${e.message}`));
             }
        }
    }

    async getSwipeDeals(userId: string, limit = 5) {
        await this.seedWeightsFromProfileIfEmpty(userId);

        // 1) Exclude deals the investor has already seen or owns
        const seen = await this.eventsRepo
            .createQueryBuilder('e')
            .select('DISTINCT e.deal_id', 'deal_id')
            .where('e.user_id = :userId', { userId })
            .getRawMany();
        const excludeIds = seen.map((r) => r.deal_id);

        // 2) Load investor weights
        const weights = await this.weightsRepo.find({ where: { user_id: userId } });
        const wMap = new Map<string, number>();
        for (const w of weights) wMap.set(`${w.feature_key}:${w.feature_value}`, w.weight);

        // 3) Latest AI score subquery (unchanged)
        const latestAiScore = this.deals
            .createQueryBuilder()
            .subQuery()
            .select('ds.overall_score')
            .from('deal_scores', 'ds')
            .where(`ds.deal_id = deal.id AND ds.origin = 'ai' AND ds.status = 'completed'`)
            .orderBy('ds.created_at', 'DESC')
            .limit(1)
            .getQuery();

        // 4) Query: **join deals.current_round_id -> funding_rounds** (no created_at ordering)
        const qb = this.deals
            .createQueryBuilder('deal')
            .leftJoin('deal.startup', 'startup')
            .leftJoin('startup.sector', 'sector')
            .leftJoin('deal.pitch_deck', 'pd')
            .leftJoin('deal.current_round', 'cr') // <— THIS is the authoritative stage
            .where('deal.open_to_recommendations = TRUE')
            .andWhere(excludeIds.length ? 'deal.id NOT IN (:...excludeIds)' : 'TRUE', { excludeIds })
            .select([
                'deal.id AS deal_id',
                'deal.startup_id AS startup_id',

                'startup.name AS startup_name',
                'startup.one_liner AS one_liner',
                'startup.country AS country',
                'startup.region AS region',
                'startup.tags AS tags',
                'startup.is_pre_product AS is_pre_product',
                'startup.annual_revenue_usd AS annual_revenue_usd',

                'LOWER(sector.denormalized_name) AS sector_key',
                'sector.name AS sector_name',


                'pd.id AS pitch_deck_id',
                'pd.file_url AS pitch_deck_file_url',

                // stage taken from **current round**
                'cr.round_type AS stage_label',
            ])
            .addSelect(`(${latestAiScore})`, 'ai_score')
            .orderBy('deal.created_at', 'DESC')
            .take(200);

        const rawDeals = await qb.getRawMany();

        // 5) Score with investor weights (unchanged, but use sector_key not name)
        const scored = rawDeals.map((r) => {
            const feats: Array<[string, string]> = [];

            if (r.sector_key) feats.push(['sector', String(r.sector_key)]);
            if (r.sector_name) feats.push(['sector_name', String(r.sector_name)]);

            if (r.region) feats.push(['region', String(r.region).toLowerCase()]);
            if (r.country) feats.push(['country', String(r.country).toUpperCase()]);
            if (r.annual_revenue_usd) feats.push(['arr', r.annual_revenue_usd]);

            if (r.is_pre_product != null) feats.push(['pre_product', r.is_pre_product ? '1' : '0']);

            const st = this.normStage(r.stage_label ?? null); // from current round
            if (st) feats.push(['stage', st]);

            const tagArr = Array.isArray(r.tags)
                ? r.tags
                : typeof r.tags === 'string'
                    ? r.tags.replace(/[{}]/g, '').split(',').map((s: string) => s.trim()).filter(Boolean)
                    : [];
            for (const t of tagArr) feats.push(['tag', String(t).toLowerCase()]);

            const score = feats.reduce((acc, [k, v]) => acc + (wMap.get(`${k}:${v}`) ?? 0), 0);
            return { ...r, _tags: tagArr, score };
        });

        // 6) Sort & select
        scored.sort((a, b) => b.score - a.score);
        const topThree = scored.slice(0, 3);
        const randomTwo = scored.slice(3).sort(() => 0.5 - Math.random()).slice(0, 2);
        const selected = [...topThree, ...randomTwo].slice(0, limit);

        // 7) Shape response
        return selected.map((r) => {
            const arr = (r.annual_revenue_usd ?? '').toString().trim().toLowerCase();
            const isRevenueGenerating = !!arr && arr !== 'pre-revenue' && arr !== 'pre revenue' && arr !== 'pre_revenue';

            return {
                id: r.deal_id,
                startup_id: r.startup_id,

                startup_name: r.startup_name ?? null,
                one_liner: r.one_liner ?? null,
                pitch_deck_id: r.pinch_deck_id ?? r.pitc_deck_id ?? r.pd_id ?? r.pitch_deck_id ?? null,
                pitch_deck_file_url: r.pitch_deck_file_url ?? null,

                // if you expose sector to UI, you can also return sector_key here
                sector_key: r.sector_key ?? null,
                sector_name: r.sector_name ?? null,

                country: r.country ?? null,
                region: r.region ?? null,

                stage_label: r.stage_label ?? null, // from deals.current_round
                annual_revenue_usd: r.annual_revenue_usd ?? null,

                is_pre_product: r.is_pre_product ?? null,
                pre_post_product_label:
                    r.is_pre_product === true ? 'Pre-product' :
                        r.is_pre_product === false ? 'Post-product' : null,

                is_revenue_generating: isRevenueGenerating,
                tags: r._tags ?? [],
                ai_score: r.ai_score != null ? Number(r.ai_score) : null,
            };
        });
    }

    async getInferredThesis(userId: string): Promise<InvestmentThesisDto & { raw?: any }> {
        const weights = await this.weightsRepo.find({ where: { user_id: userId } });
        if (!weights.length) {
            // try seed once so brand-new users still get something reasonable
            await this.seedWeightsFromProfileIfEmpty(userId);
            const re = await this.weightsRepo.find({ where: { user_id: userId } });
            if (!re.length) return {};
        }

        // group by feature_key
        const byKey = new Map<string, { value: string; weight: number }[]>();
        for (const w of await this.weightsRepo.find({ where: { user_id: userId } })) {
            const arr = byKey.get(w.feature_key) ?? [];
            arr.push({ value: String(w.feature_value), weight: w.weight });
            byKey.set(w.feature_key, arr);
        }
        for (const [k, arr] of byKey) arr.sort((a, b) => b.weight - a.weight);

        const top = (k: string, n = 3, mapFn?: (v: string) => string) =>
            (byKey.get(k) ?? [])
                .filter(x => x.weight > 0)
                .slice(0, n)
                .map(x => (mapFn ? mapFn(x.value) : x.value));

        // stages/sectors/regions/countries
        const stages = top('stage', 3, v => v);
        const sectors = top('sector', 6, v => v); // allow a few sectors
        const regions = top('region', 3, v => v);
        const countries = top('country', 6, v => v);

        // revenue minimum = highest bucket with positive total where all higher buckets are also positive
        let minimum_revenue: string | null = null;
        const arrWeights = new Map((byKey.get('arr') ?? []).map(x => [x.value, x.weight]));
        for (let i = 0; i < InvestorDealService.ARR_RANGE_ORDER.length; i++) {
            const bucket = InvestorDealService.ARR_RANGE_ORDER[i];
            const w = arrWeights.get(bucket) ?? 0;
            if (w > 0) { minimum_revenue = bucket; break; }
        }

        // booleans from weights
        const pre_product = (byKey.get('pre_product') ?? []).reduce((acc, x) => {
            if (x.value === '1' && x.weight > 0) return true;
            if (x.value === '0' && x.weight > 0) return false;
            return acc;
        }, null as boolean | null);

        const pre_revenue = (byKey.get('pre_revenue') ?? []).reduce((acc, x) => {
            if (x.value === '1' && x.weight > 0) return true;
            if (x.value === '0' && x.weight > 0) return false;
            return acc;
        }, null as boolean | null);

        return {
            stages: stages.length ? stages : undefined,
            sectors: sectors.length ? sectors : undefined,
            regions: regions.length ? regions : undefined,
            countries: countries.length ? countries : undefined,
            minimum_revenue: minimum_revenue ?? undefined,
            pre_product,
            pre_revenue,
            additional_criteria: undefined, // not directly derivable; keep unset
            raw: { // optional debug / UI detail
                top: Object.fromEntries([...byKey.entries()].map(([k, v]) => [k, v.slice(0, 10)])),
            },
        };
    }

    async getDealById(dealId: string): Promise<Deal> {
        const deal = await this.deals
            .createQueryBuilder('deal')
            .leftJoinAndSelect('deal.startup', 'startup')
            .leftJoinAndSelect('startup.sector', 'sector')
            .leftJoinAndSelect('deal.current_round', 'current_round')
            .where('deal.id = :dealId', { dealId })
            .getOne();

        if (!deal) throw new NotFoundException('Deal not found');
        return deal;
    }


    /** Build/refresh recommendations for a single investor (append/update only). */
    async recommendDealsForInvestor(userId: string, dto: RecommendDealsDto) {
        const startedAt = Date.now();
        this.logger.log(`recommendDealsForInvestor:start user=${userId}`);

        // weights unchanged...
        const SCORE_SECTOR = 30;
        const SCORE_GEO = 30;
        const SCORE_STAGE_EXACT = 10;
        const SCORE_REVENUE_MIN = 20;
        const BONUS_PRE_REVENUE_IF_ALLOWED = 5;
        const PENALTY_PRE_PRODUCT_IF_DISALLOWED = -10;

        // defaults (envs still work)
        const DEFAULT_MIN_SCORE = InvestorDealService.MIN_SCORE_TO_RECOMMEND;
        const DEFAULT_MIN_FILL = Number(process.env.RECO_MIN_FILL ?? 10);
        const DEFAULT_ALLOW_FB = (process.env.ALLOW_RECO_FALLBACK ?? 'true').toLowerCase() === 'true';
        const MAX_CANDIDATES = Number(process.env.RECO_MAX_CANDIDATES ?? 5000);

        try {
            const profile = await this.loadInvestorProfileFromDb(userId) ?? {};

            // normalize profile (unchanged) ...
            const stagesNorm = (profile.stages || []).map((s: string) => this.normStage(s)).filter((s): s is string => !!s);
            const sectorsNorm = (profile.sectors || []).map((s: string) => String(s).toLowerCase());
            const countries = (profile.geographies || []).map((c: string) => String(c).toUpperCase());
            const limit = Math.max(1, Math.min(dto.limit ?? 50, 200));

            //  per-run switches
            const minScore = dto.min_score ?? DEFAULT_MIN_SCORE;          // cron will set 50
            const allowFallback = dto.allow_fallback ?? DEFAULT_ALLOW_FB;      // cron will set false
            const minFill = dto.min_fill ?? DEFAULT_MIN_FILL;            // cron can leave unset; we’ll ignore if allowFallback=false
            const logScoring = dto.log_scoring ?? InvestorDealService.LOG_SCORING_EVENTS;

            this.jlog('log', 'recommend.start', {
                userId,
                limit,
                threshold: minScore,
                min_fill: minFill,
                allow_fallback: allowFallback,
                weights: {
                    sector: SCORE_SECTOR,
                    geo: SCORE_GEO,
                    stage_exact: SCORE_STAGE_EXACT,
                    revenue_min: SCORE_REVENUE_MIN,
                    bonus_pre_revenue_if_allowed: BONUS_PRE_REVENUE_IF_ALLOWED,
                    penalty_pre_product_if_disallowed: PENALTY_PRE_PRODUCT_IF_DISALLOWED,
                },
                profile: {
                    stages: stagesNorm,
                    sectors: sectorsNorm,
                    geographies: countries,
                    minimum_revenue: profile.minimum_revenue ?? null,
                    pre_product: profile.pre_product ?? null,
                    pre_revenue: profile.pre_revenue ?? null,
                    additional_criteria: profile.additional_criteria ?? null,
                },
            });

            // ...candidate query unchanged (NO hard filters; we score everything)
            const rows = await this.deals
                .createQueryBuilder('deal')
                .leftJoin('deal.startup', 'startup')
                .leftJoin('startup.sector', 'sector')
                .leftJoin('deal.current_round', 'cr')
                .where('(deal.open_to_recommendations = TRUE OR deal.open_to_recommendations IS NULL)')
                .select([
                    'deal.id AS deal_id',
                    'deal.updated_at AS deal_updated_at',
                    'startup.id AS startup_id',
                    'startup.name AS startup_name',
                    'startup.one_liner AS startup_one_liner',
                    'startup.country AS startup_country',
                    'startup.region AS startup_region',
                    'startup.is_pre_product AS startup_is_ppr',
                    'startup.tags AS startup_tags',
                    'startup.sector_id AS startup_sector_id',
                    'LOWER(sector.denormalized_name) AS sector_key',
                    'cr.round_type AS cr_round_type',
                    'cr.fundraising_amount_usd AS cr_fundraising_amount_usd',
                    'startup.annual_revenue_usd AS startup_revenue_range',
                ])
                .orderBy('deal.updated_at', 'DESC')
                .take(MAX_CANDIDATES)
                .getRawMany();

            this.jlog('log', 'recommend.candidates', { userId, scanned: rows.length, max_scanned: MAX_CANDIDATES });

            // ---- scoring (unchanged except: use local logScoring flag in `trace`)
            const STOP = new Set(['a', 'an', 'and', 'are', 'as', 'at', 'be', 'but', 'by', 'for', 'from', 'i', 'im', "i'm", 'if', 'in', 'into', 'is', 'it', 'its', 'of', 'on', 'or', 'our', 'so', 'that', 'the', 'their', 'them', 'then', 'there', 'these', 'this', 'those', 'to', 'too', 'we', 'with', 'you', 'your', 'also', 'interested', 'solutions']);
            const critTokens: string[] = String(profile.additional_criteria ?? '')
                .toLowerCase().split(/[^a-z0-9]+/).filter(w => w && w.length >= 3 && !STOP.has(w));

            const scored = rows.map((r) => {
                const tags = this.toTagArray(r.startup_tags) ?? [];
                const startupCountry = r.startup_country ? String(r.startup_country).toUpperCase() : null;
                const startupSectorKey = r.sector_key ? String(r.sector_key).toLowerCase() : null;
                const startupStage = this.normStage(r.cr_round_type ?? null);
                const startupRevenue = r.startup_revenue_range ?? null;


                const trace = (ev: string, points: number, detail: Record<string, any>) => {
                    if (!logScoring) return;
                    this.jlog('debug', 'recommend.score.event', { userId, deal_id: r.deal_id, event: ev, points, detail });
                };

                const reasons: Record<string, any> = {
                    inputs: {
                        investor: {
                            stages: stagesNorm,
                            sectors: sectorsNorm,
                            geographies: countries,
                            minimum_revenue: profile.minimum_revenue ?? null,
                            pre_product: profile.pre_product ?? null,
                            pre_revenue: profile.pre_revenue ?? null,
                            additional_tokens: critTokens,
                        },
                        startup: {
                            sector_key: startupSectorKey,
                            round_type: startupStage,
                            country: startupCountry,
                            is_pre_product: !!r.startup_is_ppr,
                            revenue_range: startupRevenue,
                            tags,
                        },
                    },
                };

                let score = 0;
                const breakdown: Array<{ key: string; points: number; detail?: any }> = [];

                // sector
                const sectorSet = new Set(sectorsNorm);
                const sectorHit =
                    (startupSectorKey && sectorSet.has(startupSectorKey)) ||
                    tags.some(t => sectorSet.has(String(t).toLowerCase()));
                const s_sector = sectorHit ? SCORE_SECTOR : 0;
                if (s_sector) trace('sector.match', s_sector, { sector_key: startupSectorKey });
                breakdown.push({ key: 'sector', points: s_sector, detail: sectorHit ? (startupSectorKey || 'tag') : 'no match' });
                score += s_sector;

                // geo
                const s_geo = (startupCountry && countries.includes(startupCountry)) ? SCORE_GEO : 0;
                if (s_geo) trace('geo.match', s_geo, { startup_country: startupCountry });
                breakdown.push({ key: 'geo', points: s_geo, detail: s_geo ? startupCountry : 'no match' });
                score += s_geo;

                // stage exact
                const s_stage = (startupStage && stagesNorm.includes(startupStage)) ? SCORE_STAGE_EXACT : 0;
                if (s_stage) trace('stage.exact', s_stage, { startup_stage: startupStage });
                breakdown.push({ key: 'stage', points: s_stage, detail: s_stage ? startupStage : 'no match' });
                score += s_stage;

                // revenue + bonus
                const invIdx = this.revenueIndex(profile.minimum_revenue ?? null);
                const stIdx = this.revenueIndex(startupRevenue ?? null);
                let s_revenue = 0;
                if (invIdx != null && stIdx != null && stIdx >= invIdx) s_revenue += SCORE_REVENUE_MIN;
                const isPreRevenue = (this.revenueIndex(startupRevenue ?? null) === 0);
                if (profile.pre_revenue === true && isPreRevenue) s_revenue += BONUS_PRE_REVENUE_IF_ALLOWED;
                if (s_revenue) trace('revenue.check', s_revenue, { startup_range: startupRevenue, investor_min: profile.minimum_revenue });
                breakdown.push({ key: 'revenue', points: s_revenue, detail: { startup_range: startupRevenue, investor_min: profile.minimum_revenue } });
                score += s_revenue;

                // pre-product penalty
                if (profile.pre_product === false && (r.startup_is_ppr)) {
                    score += PENALTY_PRE_PRODUCT_IF_DISALLOWED;
                    breakdown.push({ key: 'pre_product_penalty', points: PENALTY_PRE_PRODUCT_IF_DISALLOWED, detail: { is_pre_product: !!r.startup_is_ppr } });
                    trace('pre_product.penalty', PENALTY_PRE_PRODUCT_IF_DISALLOWED, { is_pre_product: !!r.startup_is_ppr });
                }

                // pre-revenue penalty
                if (profile.pre_revenue === false && isPreRevenue) {
                    score += PENALTY_PRE_PRODUCT_IF_DISALLOWED;
                    breakdown.push({ key: 'pre_revenue_penalty', points: PENALTY_PRE_PRODUCT_IF_DISALLOWED, detail: { is_pre_revenue: isPreRevenue } });
                    trace('pre_revenue.penalty', PENALTY_PRE_PRODUCT_IF_DISALLOWED, { is_pre_revenue: isPreRevenue });
                }

                // additional tokens
                const tagsLc = tags.map(t => String(t).toLowerCase());
                const hitToken = critTokens.find(tok => tagsLc.some(tag => tag.includes(tok)));
                if (hitToken) {
                    breakdown.push({ key: 'extra', points: 5, detail: hitToken });
                    trace('additional.criteria', 5, { token: hitToken });
                    score += 5;
                }

                reasons.trace = breakdown;
                reasons.total = score;

                if (logScoring) {
                    this.jlog('debug', 'recommend.score.final', {
                        userId,
                        deal_id: r.deal_id,
                        total: score,
                        breakdown,
                    });
                }
                return { row: r, score, reasons };
            });

            // ---- selection ( honor allowFallback + per-run threshold)
            scored.sort((a, b) => b.score - a.score);

            const passing = scored.filter(s => s.score >= minScore);
            let selected = passing.slice(0, limit);

            this.jlog('log', 'recommend.selection.pre', {
                userId,
                total_scored: scored.length,
                passing_count: passing.length,
                limit,
                threshold: minScore,
                allow_fallback: allowFallback,
                min_fill: minFill,
            });

            // Only fill if explicitly allowed (e.g., onboarding). Cron sets allow_fallback=false.
            if (allowFallback) {
                const wantMin = Math.min(limit, minFill);
                if (selected.length < wantMin) {
                    const need = wantMin - selected.length;
                    const remainder = scored.filter(s => !selected.includes(s));
                    const nonNeg = remainder.filter(s => s.score >= 0);
                    const pool = nonNeg.length ? nonNeg : remainder; // only dip below 0 if you absolutely must
                    const add = pool.slice(0, need);

                    add.forEach(a => {
                        a.reasons.fallback = { used: true, why: 'below_threshold_fill', threshold: minScore, min_fill: wantMin };
                    });

                    selected = selected.concat(add);
                    this.jlog('warn', 'recommend.selection.fill_min', { userId, added: add.length, final_selected: selected.length, min_fill: wantMin });
                }
            }

            selected = selected.slice(0, limit);

            this.jlog('log', 'recommend.selection.final', {
                userId,
                selected_count: selected.length,
                top_count: passing.slice(0, limit).length,
                fallback_count: selected.filter(s => s.reasons.fallback?.used).length,
                threshold: minScore,
                used_fallback: selected.some(s => s.reasons.fallback?.used === true),
            });

            // ---- upsert recommendations with score + reason
            const now = new Date();
            let updated = 0, created = 0;

            for (const s of selected) {
                const { row, score, reasons } = s;
                const existing = await this.investorDeals.findOne({ where: { user_id: userId, deal_id: row.deal_id } });

                if (existing) {
                    await this.investorDeals.update(existing.id, {
                        is_recommended: true,
                        recommended_score: Number(score),
                        recommended_reason: reasons,
                        updated_at: now
                    });
                    updated++;
                    this.jlog('debug', 'recommend.upsert.update', { userId, deal_id: row.deal_id, score });
                } else {
                    const createdRow = this.investorDeals.create({
                        user_id: userId,
                        deal_id: row.deal_id,
                        is_recommended: true,
                        recommended_score: Number(score),
                        recommended_reason: reasons,
                        stage: PipelineStage.NEW,
                        stage_set_at: now
                    });
                    await this.investorDeals.save(createdRow);
                    created++;
                    this.jlog('debug', 'recommend.upsert.create', { userId, deal_id: row.deal_id, score });
                }
            }

            this.jlog('log', 'recommend.upsert.summary', { userId, created, updated });

            const ids = selected.map(t => t.row.deal_id);
            let list: InvestorDealListItemDto[] = [];
            if (ids.length) {
                list = await this.listInvestorDeals(userId, ids);
            }
            const ms = Date.now() - startedAt;
            this.logger.log(`recommendDealsForInvestor:done user=${userId} list=${list.length} timeMs=${ms}`);
            return list;
        } catch (err: any) {
            this.logger.error(`recommendDealsForInvestor:error user=${userId} msg=${err?.message}`, err?.stack);
            throw err;
        }
    }

    async listInvestorDeals(
        userId: string,
        dealIds?: string[],
    ): Promise<InvestorDealListItemDto[]> {
        const startedAt = Date.now();
        this.logger.log(`listInvestorDeals:start user=${userId} restricted=${dealIds?.length ?? 0}`);

        try {
            // AI score subqueries
            const completedAiScore = this.investorDeals.createQueryBuilder()
                .subQuery()
                .select('ds1.overall_score')
                .from('deal_scores', 'ds1')
                .where(`ds1.deal_id = deal.id AND ds1.origin = 'ai' AND ds1.status = 'completed'`)
                .orderBy('ds1.created_at', 'DESC')
                .limit(1)
                .getQuery();

            const latestAiScore = this.investorDeals.createQueryBuilder()
                .subQuery()
                .select('ds2.overall_score')
                .from('deal_scores', 'ds2')
                .where(`ds2.deal_id = deal.id AND ds2.origin = 'ai'`)
                .orderBy('ds2.created_at', 'DESC')
                .limit(1)
                .getQuery();

            const qb = this.investorDeals
                .createQueryBuilder('idv')
                .innerJoin('idv.deal', 'deal')
                .leftJoin('deal.startup', 'startup')
                .leftJoin('startup.sector', 'sector')
                .leftJoin('deal.current_round', 'cr')

                // who uploaded / founder (for fundraising & ownership)
                .leftJoin('deal.pitch_deck', 'pd')
                .leftJoin('pd.uploaded_by', 'uploader')
                .leftJoin('startup.founder_user', 'founder')

                // ownership via deal_referrers (investor invited/uploaded)
                .leftJoin('deal.deal_referrers', 'dr', 'dr.investor_user_id = :userId', { userId })

                .where('idv.user_id = :userId', { userId });

            if (dealIds?.length) qb.andWhere('idv.deal_id IN (:...dealIds)', { dealIds });

            qb.select([
                // investor_deals
                'idv.id AS investor_deal_id',
                'idv.deal_id AS deal_id',
                'idv.is_recommended AS is_recommended',
                'idv.stage AS stage',
                'idv.recommended_score AS recommended_score',

                // startup/deal
                'deal.created_at AS deal_created_at',
                'deal.updated_at AS deal_updated_at',
                'pd.created_at AS pd_created_at',
                'startup.id AS startup_id',
                'startup.name AS startup_name',
                'startup.one_liner AS startup_one_liner',
                'startup.country AS startup_country',
                'startup.region AS startup_region',
                'startup.sector_id AS startup_sector_id',
                'startup.is_pre_product AS startup_is_pre_product',
                'startup.annual_revenue_usd AS startup_annual_revenue_usd',

                'sector.name AS sector_name',
                'cr.fundraising_amount_usd AS cr_fundraising_amount_usd',
                'cr.round_type AS cr_round_type',

                // fundraising flag (column + JSON fallback)
                'founder.is_fundraising_next_round AS founder_fundraising_flag',
                "(founder.profile_metadata ->> 'currently_fundraising') AS founder_fundraising_json",

                // ownership signals
                'uploader.id AS uploaded_by_user_id',
                'dr.id AS ref_row_id',
            ])
                // AI score
                .addSelect(`(${completedAiScore})`, 'ai_score_completed')
                .addSelect(`(${latestAiScore})`, 'ai_score_latest')

                .orderBy('idv.is_recommended', 'DESC')
                .addOrderBy('deal.updated_at', 'DESC');

            const rows = await qb.getRawMany();

            const list: InvestorDealListItemDto[] = rows.map((r: any) => {
                const jsonFlag = (r.founder_fundraising_json ?? '').toString().toLowerCase();
                const jsonBool = jsonFlag === 'true' ? true : (jsonFlag === 'false' ? false : null);
                const isCurrentlyRaising =
                    (r.founder_fundraising_flag === true || r.founder_fundraising_flag === false)
                        ? !!r.founder_fundraising_flag
                        : jsonBool;

                const aiScore = r.ai_score_completed ?? r.ai_score_latest ?? null;

                // clear, explicit ownership marker:
                //  - investor invited/uploaded (deal_referrers row)
                //  - OR they uploaded the deck (uploader match)
                const isMyDeal = !!r.ref_row_id || r.uploaded_by_user_id === userId;

                return {
                    investor_deal_id: r.investor_deal_id,
                    deal_id: r.deal_id,
                    is_recommended: !!r.is_recommended,
                    stage: r.stage,
                    recommended_score: r.recommended_score != null ? Number(r.recommended_score) : null,

                    startup_id: r.startup_id,
                    startup_name: r.startup_name ?? null,
                    one_liner: r.startup_one_liner ?? null,
                    country: r.startup_country ?? null,
                    region: r.startup_region ?? null,
                    sector_id: r.startup_sector_id ?? null,
                    sector_name: r.sector_name ?? null,
                    funding_goal_usd: r.cr_fundraising_amount_usd ?? null,
                    stage_label: r.cr_round_type ?? null,
                    last_updated: r.deal_updated_at instanceof Date
                        ? r.deal_updated_at.toISOString()
                        : String(r.deal_updated_at),
                    created_at: (r.pd_created_at || r.deal_created_at instanceof Date 
                      ? (r.pd_created_at || r.deal_created_at).toISOString() 
                      : (r.pd_created_at || r.deal_created_at)),
                    is_pre_product: r.startup_is_pre_product == null ? null : !!r.startup_is_pre_product,

                    // NEW
                    annual_revenue_usd: r.startup_annual_revenue_usd ?? null,
                    is_currently_raising: isCurrentlyRaising,
                    ai_score: aiScore == null ? null : Number(aiScore),

                    // ownership flag
                    is_my_deal: isMyDeal,
                };
            });

            this.logger.log(`listInvestorDeals:done user=${userId} count=${list.length} timeMs=${Date.now() - startedAt}`);
            return list;
        } catch (err: any) {
            this.logger.error(`listInvestorDeals:error user=${userId} msg=${err?.message}`, err?.stack);
            throw err;
        }
    }


    /** Update pipeline stage for a specific investor_deal and write history. */
    async updateStage(
        userId: string,
        investorDealId: string,
        to_stage: PipelineStage,
        reason?: string | null,
    ) {
        const startedAt = Date.now();
        this.logger.log(
            `updateStage:start user=${userId} investorDealId=${investorDealId} to=${to_stage} reason=${reason ?? ''}`,
        );

        try {
            const row = await this.investorDeals.findOne({
                where: { id: investorDealId, user_id: userId },
            });
            if (!row) {
                this.logger.warn(
                    `updateStage:not_found user=${userId} investorDealId=${investorDealId}`,
                );
                throw new NotFoundException('InvestorDeal not found');
            }

            const from = row.stage ?? null;
            if (from === to_stage) {
                if (reason) {
                    await this.stageHistory.save(
                        this.stageHistory.create({
                            user_id: userId,
                            deal_id: row.deal_id,
                            from_stage: from,
                            to_stage,
                            reason,
                        }),
                    );
                    this.logger.log(
                        `updateStage:no_change history_note_saved user=${userId} investorDealId=${investorDealId}`,
                    );
                }
                this.logger.log(
                    `updateStage:done(no_change) user=${userId} investorDealId=${investorDealId} timeMs=${Date.now() - startedAt}`,
                );
                return { ok: true };
            }

            await this.investorDeals.update(row.id, {
                stage: to_stage,
                stage_set_at: new Date(),
            });

            // [NEW] Trigger Email for manual analytics approval
            const SECURED_STAGES: PipelineStage[] = [PipelineStage.FUNDING, PipelineStage.INVESTMENT, PipelineStage.CLOSED];
            if (SECURED_STAGES.includes(to_stage) && !SECURED_STAGES.includes(from as PipelineStage)) {
                this.notifyFoundersOfAnalyticsRequest(row.deal_id, userId, investorDealId).catch(e => 
                    this.logger.error(`Failed to notify founders of analytics request: ${e.message}`)
                );
            }

            await this.stageHistory.save(
                this.stageHistory.create({
                    user_id: userId,
                    deal_id: row.deal_id,
                    from_stage: from,
                    to_stage,
                    reason: reason ?? null,
                }),
            );

            this.logger.log(
                `updateStage:done user=${userId} investorDealId=${investorDealId} from=${from} to=${to_stage} timeMs=${Date.now() - startedAt}`,
            );
            return { ok: true };
        } catch (err: any) {
            this.logger.error(
                `updateStage:error user=${userId} investorDealId=${investorDealId} msg=${err?.message}`,
                err?.stack,
            );
            throw err;
        }
    }

    async approveAnalyticsAccess(userId: string, investorDealId: string) {
        const requestingUser = await this.users.findOne({ where: { id: userId } });
        if (!requestingUser) throw new NotFoundException('User not found');

        const row = await this.investorDeals.findOne({ 
            where: { id: investorDealId },
            relations: ['deal', 'deal.startup']
        });
        if (!row) throw new NotFoundException('InvestorDeal not found');

        // Permission check: only admin or founder of the deal's startup
        const isAdmin = requestingUser.roles?.includes(UserRole.ADMIN);
        const isFounder = row.deal.startup.founder_user_id === userId;
        
        let isTeamMember = false;
        if (!isFounder && !isAdmin && requestingUser.email) {
             const teamMember = await this.contactRepo.findOne({ 
                 where: { startup_id: row.deal.startup_id, email: requestingUser.email.toLowerCase().trim() } 
             });
             if (teamMember && teamMember.founder) isTeamMember = true;
        }

        if (!isAdmin && !isFounder && !isTeamMember) {
            throw new ForbiddenException('Only founders or admins can approve analytics access');
        }

        await this.investorDeals.update(row.id, { analytics_approved: true });
        this.logger.log(`Analytics access approved for investorDealId=${investorDealId} by user=${userId}`);

        return { ok: true };
    }

    async updateInvestorNote(userId: string, investorDealId: string, note: string | null) {
        const row = await this.investorDeals.findOne({ where: { id: investorDealId, user_id: userId } });
        if (!row) throw new NotFoundException('InvestorDeal not found');
        await this.investorDeals.update(row.id, { investor_note: note ?? null });
        return { ok: true };
    }

    private async notifyFoundersOfAnalyticsRequest(dealId: string, investorId: string, investorDealId: string) {
        const deal = await this.deals.findOne({ 
            where: { id: dealId },
            relations: ['startup']
        });
        if (!deal) return;

        const investor = await this.users.findOne({ where: { id: investorId } });
        if (!investor) return;

        // Notify all founders/team members
        const contacts = await this.contactRepo.find({ 
            where: { startup_id: deal.startup_id, founder: true } 
        });

        const startupName = deal.startup.name || 'their startup';
        const invName = `${investor.first_name || ''} ${investor.last_name || ''}`.trim() || 'An Investor';

        for (const c of contacts) {
            if (c.email) {
                await this.mailer.sendAnalyticsApprovalRequest(
                    c.email, 
                    c.first_name || 'Founder', 
                    invName, 
                    startupName,
                    investorDealId
                ).catch(e => this.logger.error(`Failed to send approval request to ${c.email}: ${e.message}`));
            }
        }
    }

    async applyUserThesis(userId: string, dto: ApplyThesisDto) {
        const factor = InvestorDealService.USER_THESIS_FACTOR; // 2.0
        const addDelta = this.weightDeltaAdd(factor);          // e.g. +0.30
        const decDelta = this.weightDeltaSkip(factor);         // e.g. -0.20 (negative)

        this.jlog('log', 'thesis.apply.start', { userId, dto });

        const normArr = (key: string, vals?: string[]) =>
            (vals ?? [])
                .map(v => this.normFeature(key, v))
                .filter((v): v is string => !!v);

        const diff = (nextNorm: string[] | undefined, prevNorm: string[] | undefined) => {
            const a = new Set(nextNorm ?? []);
            const b = new Set(prevNorm ?? []);
            const added = [...a].filter(x => !b.has(x));
            const removed = [...b].filter(x => !a.has(x));
            return { added, removed };
        };

        const current = await this.getInferredThesis(userId);

        // Stages
        const nextStages = normArr('stage', dto.stages);
        const curStages = (current.stages ?? []).map(s => this.normFeature('stage', s)!).filter(Boolean);
        const dStages = diff(nextStages, curStages);
        for (const s of dStages.added) await this.adjustWeight(userId, 'stage', s, addDelta, { reason: 'apply_user_thesis', source: 'profile' });
        for (const s of dStages.removed) await this.adjustWeight(userId, 'stage', s, decDelta, { reason: 'apply_user_thesis', source: 'profile' });

        // Sectors (names, not ids)
        const nextSectors = normArr('sector', dto.sectors);
        const curSectors = (current.sectors ?? []).map(s => this.normFeature('sector', s)!).filter(Boolean);
        const dSectors = diff(nextSectors, curSectors);
        for (const s of dSectors.added) await this.adjustWeight(userId, 'sector', s, addDelta, { reason: 'apply_user_thesis', source: 'profile' });
        for (const s of dSectors.removed) await this.adjustWeight(userId, 'sector', s, decDelta, { reason: 'apply_user_thesis', source: 'profile' });

        // Regions
        const nextRegions = normArr('region', dto.regions);
        const curRegions = (current.regions ?? []).map(r => this.normFeature('region', r)!).filter(Boolean);
        const dRegions = diff(nextRegions, curRegions);
        for (const r of dRegions.added) await this.adjustWeight(userId, 'region', r, addDelta, { reason: 'apply_user_thesis', source: 'profile' });
        for (const r of dRegions.removed) await this.adjustWeight(userId, 'region', r, decDelta, { reason: 'apply_user_thesis', source: 'profile' });

        // Countries
        const nextCountries = normArr('country', dto.countries);
        const curCountries = (current.countries ?? []).map(c => this.normFeature('country', c)!).filter(Boolean);
        const dCountries = diff(nextCountries, curCountries);
        for (const c of dCountries.added) await this.adjustWeight(userId, 'country', c, addDelta, { reason: 'apply_user_thesis', source: 'profile' });
        for (const c of dCountries.removed) await this.adjustWeight(userId, 'country', c, decDelta, { reason: 'apply_user_thesis', source: 'profile' });

        // Minimum revenue: push selected bucket and higher up; pull lower down (half strength)
        if (dto.minimum_revenue != null) {
            const idx = this.revenueIndex(dto.minimum_revenue);
            if (idx != null) {
                for (let i = 0; i < InvestorDealService.ARR_RANGE_ORDER.length; i++) {
                    const bucket = InvestorDealService.ARR_RANGE_ORDER[i];
                    if (i < idx) {
                        await this.adjustWeight(userId, 'arr', bucket, decDelta / 2, { reason: 'apply_user_thesis', source: 'profile' });
                    } else {
                        await this.adjustWeight(userId, 'arr', bucket, addDelta / 2, { reason: 'apply_user_thesis', source: 'profile' });
                    }
                }
            }
        }

        // Pre-product / Pre-revenue
        if (dto.pre_product != null) {
            const yes = this.normFeature('pre_product', true)!;
            const no = this.normFeature('pre_product', false)!;
            const chosen = this.normFeature('pre_product', dto.pre_product)!;
            const opposite = chosen === yes ? no : yes;
            await this.adjustWeight(userId, 'pre_product', chosen, addDelta, { reason: 'apply_user_thesis', source: 'profile' });
            await this.adjustWeight(userId, 'pre_product', opposite, decDelta / 2, { reason: 'apply_user_thesis', source: 'profile' });
        }
        if (dto.pre_revenue != null) {
            const yes = this.normFeature('pre_revenue', true)!;
            const no = this.normFeature('pre_revenue', false)!;
            const chosen = this.normFeature('pre_revenue', dto.pre_revenue)!;
            const opposite = chosen === yes ? no : yes;
            await this.adjustWeight(userId, 'pre_revenue', chosen, addDelta, { reason: 'apply_user_thesis', source: 'profile' });
            await this.adjustWeight(userId, 'pre_revenue', opposite, decDelta / 2, { reason: 'apply_user_thesis', source: 'profile' });
        }

        // Additional criteria → tags
        if (dto.additional_criteria) {
            const tokens = String(dto.additional_criteria).toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
            for (const t of tokens) {
                await this.adjustWeight(userId, 'tag', t, addDelta / 2, { reason: 'apply_user_thesis', source: 'profile' });
            }
        }

        // Persist profile_metadata.investor
        const user = await this.users.findOne({ where: { id: userId } });
        if (user) {
            const pm = (user.profile_metadata ?? {}) as any;
            pm.investor = {
                ...(pm.investor ?? {}),
                stages: dto.stages ?? pm.investor?.stages,
                sectors: dto.sectors ? { names: dto.sectors } : pm.investor?.sectors,
                regions: dto.regions ?? pm.investor?.regions,
                countries: dto.countries ?? pm.investor?.countries,
                minimum_revenue: dto.minimum_revenue ?? pm.investor?.minimum_revenue,
                pre_product: dto.pre_product ?? pm.investor?.pre_product,
                pre_revenue: dto.pre_revenue ?? pm.investor?.pre_revenue,
                additional_criteria: dto.additional_criteria ?? pm.investor?.additional_criteria,
            };
            await this.users.update(userId, { profile_metadata: pm });
        }

        this.jlog('log', 'thesis.apply.done', {
            userId,
            adds: {
                stages: dStages?.added?.length ?? 0,
                sectors: dSectors?.added?.length ?? 0,
                regions: dRegions?.added?.length ?? 0,
                countries: dCountries?.added?.length ?? 0,
            },
            removes: {
                stages: dStages?.removed?.length ?? 0,
                sectors: dSectors?.removed?.length ?? 0,
                regions: dRegions?.removed?.length ?? 0,
                countries: dCountries?.removed?.length ?? 0,
            },
        });

        return { ok: true };
    }


    async assignDealToInvestor(
        dealId: string,
        investorUserId: string,
        reason = 'investor_uploaded_or_invited'
    ) {
        const now = new Date();

        const existing = await this.investorDeals.findOne({
            where: { user_id: investorUserId, deal_id: dealId },
        });
        if (existing) return existing;

        const row = this.investorDeals.create({
            user_id: investorUserId,
            deal_id: dealId,
            is_recommended: true,                // show up in their list
            recommended_score: 0,                // as requested
            recommended_reason: { source: reason },
            stage: PipelineStage.IN_REVIEW,
            stage_set_at: now,
        });

        return this.investorDeals.save(row);
    }

    async addToMyDeals(
        userId: string,
        dealId: string,
        reason = 'added_by_investor'
    ) {
        const now = new Date();

        const existing = await this.investorDeals.findOne({
            where: { user_id: userId, deal_id: dealId },
        });

        if (!existing) {
            // brand new row → create as IN_REVIEW
            const row = this.investorDeals.create({
                user_id: userId,
                deal_id: dealId,
                is_recommended: true,
                recommended_score: 0,
                recommended_reason: { source: reason },
                stage: PipelineStage.IN_REVIEW,
                stage_set_at: now,
            });
            await this.investorDeals.save(row);

            // log stage history
            await this.stageHistory.save(
                this.stageHistory.create({
                    user_id: userId,
                    deal_id: dealId,
                    from_stage: null,
                    to_stage: PipelineStage.IN_REVIEW,
                    reason,
                }),
            );
        } else {
            // 👇 FIX: If deal was dropped, bring it back into IN_REVIEW
            const nextStage =
                existing.stage === PipelineStage.DROPPED
                    ? PipelineStage.IN_REVIEW
                    : existing.stage;

            await this.investorDeals.update(existing.id, {
                stage: nextStage,
                stage_set_at: now,
                updated_at: now,
            });

            if (nextStage !== existing.stage) {
                await this.stageHistory.save(
                    this.stageHistory.create({
                        user_id: userId,
                        deal_id: dealId,
                        from_stage: existing.stage,
                        to_stage: nextStage,
                        reason: 'readded_after_drop',
                    }),
                );
            }
        }

        // immutable event for analytics
        await this.eventsRepo.save(
            this.eventsRepo.create({
                user_id: userId,
                deal_id: dealId,
                action: 'add',
            }),
        );

        const [item] = await this.listInvestorDeals(userId, [dealId]);
        return item ?? null;
    }

}
