import { Injectable, NotFoundException, BadRequestException, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Sector } from './entities/sector.entity';
import { SubSector } from './entities/sub-sector.entity';
import { SubSectorKeyword } from './entities/sub-sector-keyword.entity';
import { Startup } from '../startup/entities/startup.entity';
import { SectorSuggestion, SectorSuggestionStatus, MLSectorDecision } from './entities/sector-suggestions.entity';
import { SuggestSectorDto } from './dto/suggest-sector.dto';
import { ApproveSectorSuggestionDto } from './dto/approve-sector-suggestion.dto';
import { RejectSectorSuggestionDto } from './dto/reject-sector-suggestion.dto';
import { ListSuggestionsQueryDto } from './dto/list-suggestions.query';
import axios, { AxiosInstance, AxiosError } from 'axios';
import { Deal } from '../deal/entities/deal.entity';
import { PitchDeck } from '../pitch-deck/entities/pitch-deck.entity';
import { MailerService } from '../mailer/mailer.service';
import { User } from '../user/entities/user.entity';

@Injectable()
export class SectorService {
  private readonly mlAxios: AxiosInstance;
  private readonly mlUrl: string;
  private readonly logger = new Logger(SectorService.name);

  constructor(
    @InjectRepository(Sector) private readonly sectorRepo: Repository<Sector>,
    @InjectRepository(SubSector) private readonly subSectorRepo: Repository<SubSector>,
    @InjectRepository(SubSectorKeyword) private readonly keywordRepo: Repository<SubSectorKeyword>,
    @InjectRepository(SectorSuggestion) private readonly suggestionRepo: Repository<SectorSuggestion>,
    @InjectRepository(Startup) private readonly startupRepo: Repository<Startup>,
    @InjectRepository(Deal) private readonly dealRepo: Repository<Deal>,
    @InjectRepository(User) private readonly userRepo: Repository<User>,

    @InjectRepository(PitchDeck) private readonly pitchDeckRepo: Repository<PitchDeck>,
    private readonly mailer: MailerService,
  ) {
    this.mlUrl = (process.env.ML_API_URL || '').replace(/\/+$/, '');
    this.mlAxios = axios.create({
      baseURL: this.mlUrl || undefined,
      timeout: 10_000,
      headers: { 'Content-Type': 'application/json' },
    });
  }


  private toDenorm(input: string): string {
    return (input || '')
      .toLowerCase()
      .trim()
      .replace(/['’]/g, '')            // drop quotes
      .replace(/[^a-z0-9]+/g, ' ')     // non-alnum -> space
      .trim()
      .replace(/\s+/g, '_');           // spaces -> underscores
  }

  // Expect sectors as an array
  private async callMLCheck(
    suggestedName: string,
    sectors: { name: string; denormalized_name: string }[],
  ): Promise<{
    decision: MLSectorDecision;
    matched_sector_denorm?: string;
    confidence?: number;
    reason?: string;
  }> {
    // If ML endpoint isn’t configured, don’t call it — default to “create suggestion”.
    if (!this.mlUrl) {
      return {
        decision: MLSectorDecision.CREATE_SUGGESTION,
        confidence: 0,
        reason: 'ML_API_URL missing; skipping ML validation',
      };
    }

    try {
      const payload = {
        name: suggestedName,
        sectors: sectors.map((s) => ({
          name: s.name,
          denormalized_name: s.denormalized_name,
        })),
      };

      // baseURL is set, so just hit the path
      const { data } = await this.mlAxios.post('/validate-suggested-sector', payload);

      return {
        decision: data?.decision,
        matched_sector_denorm: data?.matched_sector_denorm,
        confidence: data?.confidence,
        reason: data?.reason,
      };
    } catch (err) {
      const ax = err as AxiosError<any>;
      const detail =
        ax.response?.data?.detail ??
        ax.response?.data?.message ??
        ax.message ??
        String(err);
      throw new BadRequestException(`ML validation failed: ${detail}`);
    }
  }

  private async collectFoundersBySuggestion(suggestionId: string): Promise<Array<{
    email: string;
    first_name?: string | null;
    last_name?: string | null;
    startup_name?: string | null;
  }>> {
    const sug = await this.suggestionRepo.findOne({
      where: { id: suggestionId },
      relations: ['pitch_decks'],
    });

    if (!sug) {
      this.logger.debug(`collectFoundersBySuggestion: suggestion ${suggestionId} not found`);
      return [];
    }

    const deckIds = (sug.pitch_decks || []).map((d) => d.id);
    this.logger.debug(`collectFoundersBySuggestion: suggestion ${suggestionId} has ${deckIds.length} decks`);
    if (!deckIds.length) return [];

    const deals = await this.dealRepo.find({
      where: { pitch_deck_id: In(deckIds) as any },
      select: { id: true, startup_id: true, pitch_deck_id: true },
    });
    const startupIds = Array.from(new Set(deals.map(d => d.startup_id).filter(Boolean)));
    if (!startupIds.length) return [];

    const startups = await this.startupRepo.find({
      where: { id: In(startupIds) },
      relations: ['founder_user'],
      select: {
        id: true,
        name: true,
        founder_user: { id: true, email: true, first_name: true, last_name: true } as any,
      } as any,
    });

    const results: Array<{ email: string; first_name?: string; last_name?: string; startup_name?: string }> = [];
    const seen = new Set<string>();
    for (const s of startups) {
      const fu = (s as any).founder_user as User | undefined;
      if (!fu?.email) continue;
      if (seen.has(fu.email)) continue;
      seen.add(fu.email);
      results.push({
        email: fu.email,
        first_name: fu.first_name,
        last_name: fu.last_name,
        startup_name: (s as any)?.name ?? undefined,
      });
    }
    return results;
  }

  async suggestSector(dto: SuggestSectorDto, submittedByUserId?: string) {
    const name = (dto.name || '').trim();
    if (!name) throw new BadRequestException('Sector name is required');
    if (name.length < 2) throw new BadRequestException('Sector name too short');

    const den = this.toDenorm(name);

    // Existing sector? short-circuit.
    const existing = await this.sectorRepo.findOne({ where: { denormalized_name: den } });
    if (existing) {
      return {
        decision: 'mapped_to_existing',
        sector: { id: existing.id, name: existing.name, denormalized_name: existing.denormalized_name },
      };
    }

    const sectors = await this.sectorRepo.find({ select: { id: true, name: true, denormalized_name: true } });
    const ml = await this.callMLCheck(name, sectors);

    if (ml.decision === MLSectorDecision.MAP_EXISTING && ml.matched_sector_denorm) {
      const mapped = await this.sectorRepo.findOne({ where: { denormalized_name: ml.matched_sector_denorm } });
      if (mapped) {
        return {
          decision: 'mapped_to_existing',
          sector: { id: mapped.id, name: mapped.name, denormalized_name: mapped.denormalized_name },
          confidence: ml.confidence,
          reason: ml.reason,
        };
      }
    }

    if (ml.decision === MLSectorDecision.REJECT) {
      return {
        decision: 'rejected_by_ml',
        reason: ml.reason || 'Invalid or inappropriate sector name',
        confidence: ml.confidence,
      };
    }

    // Reuse existing suggestion (by denorm) or create new
    let sug = await this.suggestionRepo.findOne({
      where: { suggested_denormalized_name: den },
      relations: ['pitch_decks'],
    });

    if (!sug) {
      sug = this.suggestionRepo.create({
        suggested_name: name,
        suggested_denormalized_name: den,
        status: SectorSuggestionStatus.PENDING,
        submitted_by_user_id: submittedByUserId || undefined,
        ml_decision: ml.decision,
        ml_matched_sector_denorm: ml.matched_sector_denorm,
        ml_confidence: ml.confidence,
        ml_reason: ml.reason,
        pitch_decks: [],
      });
    }

    // Attach pitch deck (idempotent)
    if (dto.pitch_deck_id) {
      const deck = await this.pitchDeckRepo.findOne({ where: { id: dto.pitch_deck_id } });
      if (!deck) throw new BadRequestException('Pitch deck not found');

      const already = (sug.pitch_decks || []).some(d => d.id === deck.id);
      if (!already) {
        sug.pitch_decks = [...(sug.pitch_decks || []), deck];
      }
    }

    const saved = await this.suggestionRepo.save(sug);

    return {
      decision: 'queued_for_review',
      suggestion: {
        id: saved.id,
        name: saved.suggested_name,
        denormalized_name: saved.suggested_denormalized_name,
        status: saved.status,
        ml: {
          decision: saved.ml_decision,
          confidence: saved.ml_confidence,
          matched_sector_denorm: saved.ml_matched_sector_denorm,
          reason: saved.ml_reason,
        },
        deck_ids: (saved.pitch_decks || []).map(d => d.id),
      },
    };
  }
  // -------------------------
  // Admin: list suggestions
  // -------------------------
  // Admin: list suggestions
  async listSuggestions(q: ListSuggestionsQueryDto) {
    const where = q.status ? { status: q.status } : {};
    const rows = await this.suggestionRepo.find({
      where,
      relations: ['mapped_sector', 'submitted_by_user', 'reviewed_by_user', 'pitch_decks'],
      order: { created_at: 'DESC' },
    });

    // Collect all pitch_deck_ids across all suggestions
    const allDeckIds = Array.from(
      new Set(
        rows.flatMap(r => (r.pitch_decks || []).map(d => d.id)),
      ),
    );

    // Map pitch_deck_id -> { deal_id, startup_id, startup_name }
    const dealByDeckId = new Map<string, { deal_id: string; startup_id: string | null; startup_name: string | null }>();

    if (allDeckIds.length) {
      const deals = await this.dealRepo.find({
        where: { pitch_deck_id: In(allDeckIds) as any },
        relations: ['startup'],
        select: {
          id: true,
          pitch_deck_id: true,
          startup: { id: true, name: true } as any,
        } as any,
      });

      for (const d of deals) {
        const startup: any = (d as any).startup;
        dealByDeckId.set(d.pitch_deck_id, {
          deal_id: d.id,
          startup_id: startup?.id ?? null,
          startup_name: startup?.name ?? null,
        });
      }
    }

    return rows.map(r => ({
      id: r.id,
      name: r.suggested_name,
      denormalized_name: r.suggested_denormalized_name,
      status: r.status,
      mapped_sector: r.mapped_sector
        ? { id: r.mapped_sector.id, name: r.mapped_sector.name, denormalized_name: r.mapped_sector.denormalized_name }
        : null,
      submitted_by_user_id: r.submitted_by_user_id,
      reviewed_by_user_id: r.reviewed_by_user_id,
      reviewer_note: r.reviewer_note,
      ml: {
        decision: r.ml_decision,
        matched_sector_denorm: r.ml_matched_sector_denorm,
        confidence: r.ml_confidence,
        reason: r.ml_reason,
      },
      // old field – keep for compatibility
      deck_ids: r.pitch_decks?.map(d => d.id) || [],

      // NEW: rich context for the admin UI
      pitch_decks: (r.pitch_decks || []).map(d => {
        // parsed_data_json may be object or string
        let parsed: any = d.parsed_data_json || {};
        if (typeof parsed === 'string') {
          try { parsed = JSON.parse(parsed); } catch { parsed = {}; }
        }

        // Try both shapes: sometimes company_info is under startup_info
        const startupInfo = parsed.startup_info || {};
        const companyInfo = startupInfo.company_info || parsed.company_info || {};
        const classification = parsed.classification || {};

        const startupNameFromDeck = companyInfo.startup_name?.value ?? null;
        const oneLiner = companyInfo.one_liner?.value ?? null;
        const mlSectorValue = classification.sector?.value ?? null;

        const dealCtx = dealByDeckId.get(d.id) || null;

        return {
          id: d.id,
          deal_id: dealCtx?.deal_id ?? null,
          startup_id: dealCtx?.startup_id ?? null,
          // prefer deal.startup.name; fall back to parsed deck name
          startup_name: dealCtx?.startup_name ?? startupNameFromDeck,
          one_liner: oneLiner,
          ml_sector_value: mlSectorValue,
          created_at: d.created_at,
        };
      }),

      created_at: r.created_at,
    }));
  }

  // Helper: set sector for all attached startups
  private async setSectorForAttachedPitchDecks(
    suggestionId: string,
    sectorId: string,
  ) {
    const sug = await this.suggestionRepo.findOne({
      where: { id: suggestionId },
      relations: ['pitch_decks'],
    });
    if (!sug) throw new NotFoundException('Suggestion not found');

    const deckIds = (sug.pitch_decks || []).map(d => d.id);
    if (!deckIds.length) return;

    const deals = await this.dealRepo.find({
      where: { pitch_deck_id: In(deckIds) as any },
      select: { id: true, startup_id: true, pitch_deck_id: true },
    });

    const startupIds = Array.from(new Set(deals.map(d => d.startup_id).filter(Boolean)));
    if (!startupIds.length) return;

    await this.startupRepo
      .createQueryBuilder()
      .update(Startup)
      .set({ sector_id: sectorId })
      .where({ id: In(startupIds) })
      .execute();
  }



  // Admin: approve suggestion
  async approveSuggestion(id: string, dto: ApproveSectorSuggestionDto, reviewerUserId?: string) {
    const sug = await this.suggestionRepo.findOne({ where: { id } });
    if (!sug) throw new NotFoundException('Suggestion not found');
    if (sug.status !== SectorSuggestionStatus.PENDING) {
      throw new BadRequestException('Only pending suggestions can be approved');
    }

    let sectorIdToApply: string | undefined;
    let sectorNameToApply = '';


    if (dto.map_to_sector_id) {
      const existing = await this.sectorRepo.findOne({ where: { id: dto.map_to_sector_id } });
      if (!existing) throw new BadRequestException('map_to_sector_id not found');
      sectorIdToApply = existing.id;
      sectorNameToApply = existing.name;
      sug.mapped_sector_id = existing.id;
    } else if (dto.create_new) {
      const den = this.toDenorm(sug.suggested_name);
      const dupe = await this.sectorRepo.findOne({ where: { denormalized_name: den } });
      if (dupe) {
        sectorIdToApply = dupe.id;
        sectorNameToApply = dupe.name;

        sug.mapped_sector_id = dupe.id;
      } else {
        const created = await this.sectorRepo.save(
          this.sectorRepo.create({ name: sug.suggested_name, denormalized_name: den }),
        );
        sectorIdToApply = created.id;
        sectorNameToApply = created.name;

        sug.mapped_sector_id = created.id;
      }
    } else {
      throw new BadRequestException('Provide map_to_sector_id or set create_new=true');
    }

    // Apply to startups linked via attached pitch decks
    await this.setSectorForAttachedPitchDecks(sug.id, sectorIdToApply!); // CHANGED

    // Finalize
    sug.status = SectorSuggestionStatus.APPROVED;
    sug.reviewed_by_user_id = reviewerUserId || undefined;
    sug.reviewer_note = dto.reviewer_note || undefined;
    await this.suggestionRepo.save(sug);

    // Notify founders (best-effort)
    try {
      const founders = await this.collectFoundersBySuggestion(sug.id);
      for (const f of founders) {
        await this.mailer.sendSectorSuggestionApprovedToFounder({
          toEmail: f.email,
          founderFirstName: f.first_name || undefined,
          founderLastName: f.last_name || undefined,
          startupName: f.startup_name || undefined,
          sectorName: sectorNameToApply || sug.suggested_name,
          dashboardUrl: `${process.env.FRONTEND_URL}/deals`,
        });
      }
    } catch (e) {
      this.logger.warn(`Failed sending approval emails for sector suggestion ${sug.id}: ${e}`);
    }

    return { ok: true, mapped_sector_id: sectorIdToApply };
  }

  // Admin: reject suggestion (UPDATED: emails founders)
  async rejectSuggestion(id: string, dto: RejectSectorSuggestionDto, reviewerUserId?: string) {
    const sug = await this.suggestionRepo.findOne({ where: { id } });
    if (!sug) throw new NotFoundException('Suggestion not found');
    if (sug.status !== SectorSuggestionStatus.PENDING) {
      throw new BadRequestException('Only pending suggestions can be rejected');
    }

    sug.status = SectorSuggestionStatus.REJECTED;
    sug.reviewed_by_user_id = reviewerUserId || undefined;
    sug.reviewer_note = dto.reviewer_note || undefined;
    await this.suggestionRepo.save(sug);

    // Notify founders (best-effort)
    try {
      const founders = await this.collectFoundersBySuggestion(sug.id);
      for (const f of founders) {
        await this.mailer.sendSectorSuggestionRejectedToFounder({
          toEmail: f.email,
          founderFirstName: f.first_name || undefined,
          founderLastName: f.last_name || undefined,
          startupName: f.startup_name || undefined,
          suggestedName: sug.suggested_name,
          reason: dto.reviewer_note || undefined,
        });
      }
    } catch (e) {
      this.logger.warn(`Failed sending rejection emails for sector suggestion ${sug.id}: ${e}`);
    }

    return { ok: true };
  }

  async getSectorOptions(): Promise<import('./dto/sector-options.dto').SectorOptionDto[]> {
    const sectors = await this.sectorRepo.find({
      relations: ['subSectors'],
      order: {
        denormalized_name: 'ASC',
        subSectors: { denormalized_name: 'ASC' },
      },
      // Select only fields needed for the UI payload
      select: {
        id: true, name: true, denormalized_name: true,
        subSectors: { id: true, name: true, denormalized_name: true },
      },
    });

    return sectors.map(s => ({
      id: s.id,
      name: s.name,
      denormalized_name: s.denormalized_name,
      subSectors: (s.subSectors || [])
        .sort((a, b) => a.denormalized_name.localeCompare(b.denormalized_name))
        .map(sub => ({
          id: sub.id,
          name: sub.name,
          denormalized_name: sub.denormalized_name,
        })),
    }));
  }


  /**
   * Returns a single string block optimized for LLM consumption.
   * It includes sectors, sub-sectors, keywords, and denormalized_name for each.
   */
  async buildLlmContext(): Promise<string> {
    const sectors = await this.sectorRepo.find({
      relations: ['subSectors', 'subSectors.keywords'],
      order: {
        denormalized_name: 'ASC',
        subSectors: { denormalized_name: 'ASC' },
      },
    });

    const lines: string[] = [];
    lines.push(
      '[BEGIN TAXONOMY]'
    );

    for (const sector of sectors) {
      lines.push(
        `Sector: ${sector.name} | denormalized_name: ${sector.denormalized_name}`
      );

      const subSectors = (sector.subSectors || []).sort((a, b) =>
        a.denormalized_name.localeCompare(b.denormalized_name),
      );

      if (subSectors.length === 0) {
        lines.push('  (No sub-sectors)');
        continue;
      }

      for (const sub of subSectors) {
        lines.push(
          `  SubSector: ${sub.name} | denormalized_name: ${sub.denormalized_name}`
        );

        const keywords = (sub.keywords || [])
          .map(k => k.keyword.trim())
          .filter(Boolean)
          .sort((a, b) => a.localeCompare(b));

        if (keywords.length) {
          lines.push(`    Keywords: ${keywords.join('; ')}`);
        } else {
          lines.push('    Keywords: (none)');
        }
      }
    }

    lines.push('[END TAXONOMY]');
    return lines.join('\n');
  }
}
