import axios from 'axios';
import { BRAND } from '../common/brand';
import NodeFormData from 'form-data';
import { Injectable, BadRequestException, BadGatewayException, ForbiddenException, Logger, NotFoundException, ConflictException, InternalServerErrorException, ServiceUnavailableException, Inject, forwardRef } from '@nestjs/common';
import { ConnectionsService } from '../connections/connections.service';
import { InjectRepository } from '@nestjs/typeorm';
import { DeepPartial, Repository, IsNull, SelectQueryBuilder, ILike, Brackets, In } from 'typeorm';
import { PitchDeck } from './entities/pitch-deck.entity';
import { CreatePitchDeckLinkDto } from './dto/create-pitch-deck.dto';
import { MlCallbackDto } from './dto/ml-callback.dto';
import { PitchDeckStatus, PitchFileType, PitchSourceType, RoundType, UserRole } from '../common/enum';
import { Startup, StartupSummary } from '../startup/entities/startup.entity';
import { Deal } from '../deal/entities/deal.entity';
import { FundingRound } from '../deal/entities/funding-round.entity';
import { User } from '../user/entities/user.entity';
import { SectorService } from '../sector/sector.service';
import { DealScoreItem } from '../deal/entities/deal-score-item.entity';
import { DealScore } from '../deal/entities/deal-score.entity';
import { StartupContact } from '../startup/entities/startup-contact.entity';
import { DealRoomService } from '../drive_dealroom/deal-room.service';
import { MetricMatrixDB } from '../startup/entities/startup.entity';
import { DealService } from '../deal/deal.service';
import { InviteFounderDto, ReinviteFounderDto } from './dto/invite-founder.dto';
import { promises as fs } from 'fs';
import * as crypto from 'crypto';
import { join } from 'path';
import { MailerService } from '../mailer/mailer.service';
import { DealReferrer, DealReferrerProvenance, EmailDeliveryState } from '../deal/entities/deal-referrer.entity';
import { Storage } from '@google-cloud/storage';
import { InvestorDealService } from '../deal/investor-deal.service';
import { PitchFileDownloader } from './pitch-file-downloader.service';
import { merge } from 'lodash.merge';
import { MlProgressDto } from './dto/ml-progress-dto';
import { normalizeEmail, normalizeDomain, normalizeName } from '../common/normalize';
import {
  FundingInstrument,
  ConvertibleInstrumentType,
  ValuationBasis,
} from '../common/enum';
import { unescape } from 'querystring';
import { FxService } from '../fx/fx.service';
import { isSupportedCurrency, SupportedCurrency } from '../fx/supported-currencies';

const MAX_BYTES = 50 * 1024 * 1024; // 50MB
const ALLOWED_MIME = new Set([
  'application/pdf',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/octet-stream',
]);

const NOT_VERIFIED = (alias = 'deck') => `${alias}.status <> :verifiedStatus`;

const OPEN_DECK_STATUSES = [
  PitchDeckStatus.UNVERIFIED,
  PitchDeckStatus.PENDING,
] as const;

@Injectable()
export class PitchDeckService {
  private readonly logger = new Logger(PitchDeckService.name);
  private readonly mlUrl = (process.env.ML_API_URL || '').replace(/\/+$/, '');
  private readonly apiPublicUrl = (process.env.API_PUBLIC_URL || '').replace(/\/+$/, '');
  private readonly apiControllerBaseUrl = this.withApiPrefix(this.apiPublicUrl);
  private readonly mlCallbackSecret = process.env.ML_CALLBACK_SECRET || '';
  // On-demand ML scoring. This was hardcoded to false so that the AI scoring
  // sheet (StatsService.importScoresFromAIScoring) stayed the single source of
  // truth, which made triggerDealScoring reject every request and left the
  // Create Deal flow stuck on "AI Scoring in Progress".
  //
  // Now env-driven and on by default, so scores come from mlend. Set
  // ML_SCORING_ENABLED=false to go back to sheet-only imports; the sheet
  // importer is untouched either way.
  private readonly ML_SCORING_ENABLED: boolean =
    (process.env.ML_SCORING_ENABLED ?? 'true').toLowerCase() !== 'false';
  // Internal URL for mlend→backend callbacks (Docker service name, not public IP)
  private readonly apiInternalBaseUrl = this.withApiPrefix(
    (process.env.API_INTERNAL_URL || 'http://backend:8000').replace(/\/+$/, ''),
  );

  private readonly gcsBucket = process.env.BUCKET_NAME || '';
  private readonly gcsPrefix = process.env.FILE_STORAGE_PREFIX || 'pitch-decks';
  private signer = process.env.GOOGLE_SA_CLIENT_EMAIL;
  private readonly storage = new Storage();

  private withApiPrefix(base: string): string {
    const trimmed = (base || '').replace(/\/+$/, '');
    if (!trimmed) return '';

    try {
      const parsed = new URL(trimmed);
      const path = parsed.pathname.replace(/\/+$/, '');

      if (!path || path === '') {
        return `${trimmed}/api`;
      }

      if (path === '/api' || path.endsWith('/api')) {
        return trimmed;
      }

      return trimmed;
    } catch {
      return `${trimmed}/api`;
    }
  }

  private mimeFromExt(ext: 'pdf' | 'ppt' | 'pptx'): string {
    if (ext === 'pdf') return 'application/pdf';
    if (ext === 'ppt') return 'application/vnd.ms-powerpoint';
    return 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
  }

  private async persistFileToGcs(
    deckId: string,
    bytes: Buffer,
    ext: 'pdf' | 'ppt' | 'pptx'
  ) {
    if (!this.gcsBucket) throw new Error('BUCKET_NAME not configured');

    const cleanPrefix = this.gcsPrefix.replace(/^\/+|\/+$/g, '');
    const objectName = `${cleanPrefix}/${deckId}.${ext}`;

    const bucket = this.storage.bucket(this.gcsBucket);
    const file = bucket.file(objectName);

    const contentType = this.mimeFromExt(ext);

    // ✅ Stream upload instead of file.save() to prevent full-buffer blocking
    await new Promise<void>((resolve, reject) => {
      const writeStream = file.createWriteStream({
        resumable: false, // true for very large files (>100 MB)
        contentType,
        metadata: {
          cacheControl: 'public, max-age=31536000, immutable',
        },
      });

      writeStream.on('error', (err) => {
        this.logger?.error?.(`GCS upload failed for deck ${deckId}: ${err.message}`);
        reject(err);
      });

      writeStream.on('finish', () => {
        this.logger?.log?.(`Uploaded ${objectName} (${bytes.length} bytes)`);
        resolve();
      });

      // Start writing the file contents to GCS
      writeStream.end(bytes);
    });

    // Public URL (works if bucket/object are publicly readable or have UBLA)
    const publicUrl = `https://storage.googleapis.com/${this.gcsBucket}/${objectName}`;

    return {
      urlPath: publicUrl,
      size: bytes.length,
    };
  }




  constructor(
    @InjectRepository(PitchDeck) private readonly repo: Repository<PitchDeck>,
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(Startup) private readonly startups: Repository<Startup>,
    @InjectRepository(StartupContact) private readonly startup_contacts: Repository<StartupContact>,
    @InjectRepository(Deal) private readonly deals: Repository<Deal>,
    @InjectRepository(FundingRound) private readonly rounds: Repository<FundingRound>,
    @InjectRepository(DealScore) private readonly dealScores: Repository<DealScore>,
    @InjectRepository(DealScoreItem) private readonly dealScoreItems: Repository<DealScoreItem>,
    @InjectRepository(DealReferrer) private readonly dealReferrer: Repository<DealReferrer>,
    private readonly investorDealService: InvestorDealService,
    private readonly downloader: PitchFileDownloader,
    private readonly sectorService: SectorService,
    private readonly dealRoom: DealRoomService,
    private readonly mailer: MailerService,
    @Inject(forwardRef(() => ConnectionsService))
    private readonly connectionsService: ConnectionsService,
    @Inject(forwardRef(() => DealService))
    private readonly dealService: DealService,
    private readonly fxService: FxService,
  ) { }

  private sectorsCtxCache?: { value: string; expiresAt: number };
  private sectorsOptionsCache?: { value: Awaited<ReturnType<SectorService['getSectorOptions']>>; expiresAt: number };
  private readonly SECTORS_CTX_TTL_MS = 10 * 60 * 1000;      // 10 min
  private readonly SECTORS_OPTIONS_TTL_MS = 5 * 60 * 1000;   // 5 min

  private normalizedPrefix() {
    return (this.gcsPrefix || 'pitch-decks').replace(/^\/+|\/+$/g, '');
  }

  private MAX_BYTES = 100 * 1024 * 1024;

  async createResumableUploadSession(
    userId: string,
    filename: string,
    mime: string,
    sizeBytes: number

  ) {

    if (typeof sizeBytes !== 'number' || sizeBytes <= 0) {
      throw new BadRequestException('Missing or invalid file size');
    }
    if (sizeBytes > this.MAX_BYTES) {
      throw new BadRequestException('File too large (max 100 MB)');
    }

    const uploader = await this.users.findOneByOrFail({ id: userId });

    // Founder quota guard: one active deck (attached or pending) per founder; admins are exempt.
    if (this.isFounderUser(uploader) && !uploader.roles?.includes(UserRole.ADMIN)) {
      const elig = await this.checkUploadEligibility(userId);
      if (!elig.eligible) {
        throw new ForbiddenException({
          code: 'FOUNDER_ALREADY_HAS_ACTIVE_DEAL',
          message: 'Only one founder deal can be active at a time. Please finish or update your existing deal/deck.',
          details: elig,
        });
      }
    }

    const fileType = this.detectFileType(filename, mime);
    if (!fileType) throw new BadRequestException('Unsupported file type');

    let deck: PitchDeck;
    // If we were to support updates here, we'd look for an existing ID.
    // However, to keep it clean, let's keep this for NEW and add a dedicated update start?
    // Actually, let's just make it polymorphic.

    deck = this.repo.create({
      uploaded_by: uploader,
      source_type: PitchSourceType.FILE,
      file_type: fileType,
      file_name: filename,
      status: PitchDeckStatus.PENDING,
    } as Partial<PitchDeck>);
    deck = await this.repo.save(deck);

    const ext = fileType === PitchFileType.PDF ? 'pdf'
      : fileType === PitchFileType.PPT ? 'ppt' : 'pptx';

    const objectName = `${this.normalizedPrefix()}/${deck.id}.${ext}`;

    // fallback if no GCS bucket
    if (!this.gcsBucket) {
      const localUrl = `${this.apiControllerBaseUrl}/pitch-deck/upload-local/${deck.id}`;
      // In local mode, "publicUrl" is just the local static serve path
      const publicUrl = `${this.apiPublicUrl}${process.env.FILE_STORAGE_URL_PREFIX || '/uploads'}/${objectName}`;
      await this.repo.update(deck.id, { file_url: publicUrl });

      return {
        deckId: deck.id,
        uploadUrl: localUrl,
        publicUrl: publicUrl,
      };
    }

    try {
      const file = this.storage.bucket(this.gcsBucket).file(objectName);

      // Save object path for later size checks
      await this.repo.update(deck.id, { file_url: `https://storage.googleapis.com/${this.gcsBucket}/${objectName}` });

      const [resumableUrl] = await file.createResumableUpload({
        origin: process.env.FRONTEND_URL, // helps with CORS/Vary
        metadata: {
          contentType: mime || 'application/pdf',
          metadata: { uploader_user_id: userId, expected_size: '' },
        },
      });

      return {
        deckId: deck.id,
        uploadUrl: resumableUrl,
        publicUrl: `https://storage.googleapis.com/${this.gcsBucket}/${objectName}`,
      };
    } catch (err: any) {
      this.logger.error(`GCS upload-start failed: ${err?.message}`);
      throw new ServiceUnavailableException(
        'Cloud storage is configured but unavailable (check BUCKET_NAME and GCS credentials). Set BUCKET_NAME to empty in prod.env to use local file upload.',
      );
    }
  }

  async saveLocalFile(deckId: string, bytes: Buffer) {
    const deck = await this.repo.findOneByOrFail({ id: deckId });
    const ext = deck.file_type === PitchFileType.PDF ? 'pdf'
      : deck.file_type === PitchFileType.PPT ? 'ppt' : 'pptx';

    const root = process.env.FILE_STORAGE_ROOT || 'storage';
    const relDir = this.normalizedPrefix();
    const absDir = join(process.cwd(), root, relDir);

    await fs.mkdir(absDir, { recursive: true });
    const objectName = `${deckId}.${ext}`;
    const absPath = join(absDir, objectName);

    await fs.writeFile(absPath, bytes);
    this.logger.log(`Saved local file: ${absPath} (${bytes.length} bytes)`);

    return { ok: true };
  }
  async consumeResumableUploadSession(userId: string, deckId: string) {
    const deck = await this.repo.findOne({
      where: { id: deckId },
      relations: ['uploaded_by'],
    });
    if (!deck) throw new NotFoundException('Pitch deck not found');

    // Derive objectName from file_url (or store objectName in a dedicated column)
    const publicUrl = deck.file_url!;

    // local fallback check
    if (!this.gcsBucket) {
      // Local file is already on disk from saveLocalFile()
      // We just need to trigger ML.
      //
      // IMPORTANT: mlend runs inside the Docker network and cannot reliably reach the VM
      // via the external IP. Use an internal base URL for ML, falling back to the
      // docker service name (backend:8000) if API_INTERNAL_URL is not set.
      const internalBase = (process.env.API_INTERNAL_URL || 'http://backend:8000/api').replace(/\/+$/, '');

      // If apiPublicUrl is configured and publicUrl starts with it, swap the base
      // for the internal one so mlend calls the backend container directly.
      const mlFileUrl =
        this.apiPublicUrl && publicUrl.startsWith(this.apiPublicUrl)
          ? publicUrl.replace(this.apiPublicUrl, internalBase)
          : publicUrl;

      setImmediate(async () => {
        try {
          await this.submitToMlByUrl(deck.id, mlFileUrl, deck.file_name || `${deck.id}.pdf`);

          // [NEW] Trigger Email 1: Pitch Deck Uploaded
          const uploader = deck.uploaded_by;
          if (uploader && uploader.email) {
            const fName = uploader.first_name || 'Founder';
            const sName = deck.file_name || 'your startup';
            await this.mailer.sendPitchDeckUploadedVerification(uploader.email, fName, sName)
              .catch(e => this.logger.error(`Failed to send upload email (local): ${e.message}`));
          }
        } catch (err) {
          this.logger.error(`[Parse] [Parse:Submit] deck ${deck.id} submitToMlByUrl failed: ${(err as any)?.message}`);
          await this.repo.update(deck.id, { status: PitchDeckStatus.FAILED, error_message: 'ML submit failed' });
        }
      });
      return { ok: true };
    }

    const pathStart = publicUrl.indexOf(`/${this.gcsBucket}/`);
    if (pathStart < 0) throw new InternalServerErrorException('Invalid stored file_url');
    const objectName = publicUrl.substring(pathStart + this.gcsBucket.length + 2); // after "/<bucket>/"

    const file = this.storage.bucket(this.gcsBucket).file(objectName);
    const [meta] = await file.getMetadata();
    const sizeBytes = Number(meta.size || 0);

    const MAX_BYTES = 100 * 1024 * 1024;
    if (!sizeBytes || sizeBytes > MAX_BYTES) {
      // Optional: delete the oversized object
      try { await file.delete({ ignoreNotFound: true }); } catch { }
      await this.repo.update(deck.id, {
        status: PitchDeckStatus.FAILED,
        error_message: sizeBytes ? 'File exceeds 100 MB limit' : 'Empty upload',
      });
      throw new BadRequestException('File exceeds 100 MB limit');
    }

    // Proceed to ML (temporary path until you move to bucket-finalize triggers)
    setImmediate(async () => {
      try {
        const publicUrl = deck.file_url!;               // already stored
        await this.submitToMlByUrl(deck.id, publicUrl, deck.file_name || `${deck.id}.pdf`);
        
        // [NEW] Trigger Email 1: Pitch Deck Uploaded
        // deck.uploaded_by is loaded now
        const uploader = deck.uploaded_by;
        if (uploader && uploader.email) {
             const fName = uploader.first_name || 'Founder';
             // Fallback startup name if not yet parsed/linked
             const sName = deck.file_name || 'your startup'; 
             await this.mailer.sendPitchDeckUploadedVerification(uploader.email, fName, sName)
               .catch(e => this.logger.error(`Failed to send upload email: ${e.message}`));
        }

      } catch (err) {
        this.logger.error(`[Parse] [Parse:Submit] deck ${deck.id} submitToMlByUrl failed: ${(err as any)?.message}`);
        await this.repo.update(deck.id, { status: PitchDeckStatus.FAILED, error_message: 'ML submit failed' });
      }
    });

    return { ok: true };
  }

  private async detectStartupCollisions(input: {
    name?: string | null;
    website?: string | null;
    founders?: Array<{ email?: string | null; first_name?: string | null; last_name?: string | null; linkedin_url?: string | null; }>;
  }) {
    const nName = normalizeName(input.name);
    const nDomain = normalizeDomain(input.website);
    const founderEmails = (input.founders ?? [])
      .map(f => normalizeEmail(f.email))
      .filter(Boolean) as string[];

    // 1) Exact domain match (strongest)
    const byDomain = await this.startups.createQueryBuilder('s')
      .where(`
  lower(
    regexp_replace(
      regexp_replace(coalesce(s.website, ''), '^https?://', ''),
      '^www\\.',
      ''
    )
  ) = :host
`, { host: nDomain })
      .select(['s.id AS startup_id', 's.name AS name', 's.website AS website'])
      .getRawMany();

    // 2) Name match (normalized) — do a cheap ILIKE + normalize in JS
    const byNameCandidates = await this.startups.createQueryBuilder('s')
      .where(nName ? 's.name ILIKE :name' : '1=0', { name: `%${(input.name ?? '').trim()}%` })
      .select(['s.id AS startup_id', 's.name AS name', 's.website AS website'])
      .getRawMany();

    const byName = byNameCandidates.filter(r => normalizeName(r.name) === nName);

    // 3) Founder overlap (email exact)
    let byFounderEmail: any[] = [];
    if (founderEmails.length) {
      byFounderEmail = await this.startups.createQueryBuilder('s')
        .innerJoin(StartupContact, 'sc', 'sc.startup_id = s.id AND sc.founder = TRUE')
        .where('LOWER(sc.email) IN (:...ems)', { ems: founderEmails })
        .select(['s.id AS startup_id', 's.name AS name', 's.website AS website', 'sc.email AS founder_email'])
        .getRawMany();
    }

    type CollisionInfo = {
      startup_id: string;
      name: string;
      website: string | null;
      reasons: string[];
    };

    // Aggregate dedup
    const map = new Map<string, CollisionInfo>();
    const add = (r: any, reason: string) => {
      if (!r?.startup_id) return;

      const got =
        map.get(r.startup_id) ??
        ({
          startup_id: r.startup_id,
          name: r.name,
          website: r.website,
          reasons: [],
        } as CollisionInfo);

      got.reasons.push(reason);
      map.set(r.startup_id, got);
    };

    byDomain.forEach(r => add(r, 'website_domain_match'));
    byName.forEach(r => add(r, 'normalized_name_match'));
    byFounderEmail.forEach(r => add(r, `founder_email_overlap:${normalizeEmail(r.founder_email)}`));

    // Only keep candidates that have at least one Deal (your “already in the system” definition)
    const ids = Array.from(map.keys());
    if (!ids.length) return [];

    const withDeals = await this.deals.createQueryBuilder('d')
      .where('d.startup_id IN (:...ids)', { ids })
      .select(['d.startup_id AS startup_id', 'COUNT(1) AS deal_count'])
      .groupBy('d.startup_id')
      .getRawMany<{ startup_id: string; deal_count: string }>();

    const hasDeal = new Set(withDeals.map(x => x.startup_id));
    return Array.from(map.values()).filter(x => hasDeal.has(x.startup_id));
  }

  /** Single call through to SectorService for LLM context. */
  private async getSectorsContext(): Promise<string> {
    const now = Date.now();
    if (this.sectorsCtxCache && now < this.sectorsCtxCache.expiresAt) {
      return this.sectorsCtxCache.value;
    }
    const text = await this.sectorService.buildLlmContext();
    this.sectorsCtxCache = { value: text, expiresAt: now + this.SECTORS_CTX_TTL_MS };
    return text;
  }

  /** Single call through to SectorService for UI options. */
  private async getSectorsOptions() {
    const now = Date.now();
    if (this.sectorsOptionsCache && now < this.sectorsOptionsCache.expiresAt) {
      return this.sectorsOptionsCache.value;
    }
    const list = await this.sectorService.getSectorOptions();
    this.sectorsOptionsCache = { value: list, expiresAt: now + this.SECTORS_OPTIONS_TTL_MS };
    return list;
  }

  private isFounderUser(user: User | null | undefined): boolean {
    if (!user) return false;

    const roles = Array.isArray(user.roles)
      ? user.roles.map(r => String(r).toLowerCase())
      : [];

    const hasStartupRole = roles.includes('startup');

    let roleTypes: any = user.role_types;
    if (typeof roleTypes === 'string') {
      try { roleTypes = JSON.parse(roleTypes); } catch { return false; }
    }

    const founderForStartup = Array.isArray(roleTypes?.startup)
      ? roleTypes.startup.map((x: any) => String(x).toLowerCase()).includes('founder')
      : false;

    return hasStartupRole && founderForStartup;
  }

  private getUserOrgLinkedin(user: User | null | undefined): string | undefined {
    if (!user) return undefined;
    const u: any = user;
    return u?.organization_linkedin;
  }

  private async preflightFundingChecks(parsed: any) {
    const val = (node: any, def: any = null) =>
      node && typeof node === 'object' ? (node.value ?? def) : def;

    const si = parsed?.startup_info || {};
    const ci = si.company_info || {};
    const tor = si.terms_of_current_round || {};
    const fh = si.funding_history || {};
    const foundersFromJson = Array.isArray(si?.team) ? si.team : [];

    // Extract canonical name + website for this startup
    const startupName: string | null =
      ci.startup_name?.value ?? ci.startup_name ?? null;
    const websiteRaw: string | null =
      ci.website?.value ?? ci.website ?? null;
    const websiteNorm = (websiteRaw || '').trim().toLowerCase();
    const hasWebsite = websiteNorm.length > 0;

    const collisions = await this.detectStartupCollisions({
      name: startupName,
      website: websiteRaw,
      founders: foundersFromJson.map((m: any) => ({
        email: m?.email?.value ?? m?.email ?? null,
        first_name: m?.first_name?.value ?? m?.first_name ?? null,
        last_name: m?.last_name?.value ?? m?.last_name ?? null,
        linkedin_url: m?.linkedin_url?.value ?? m?.linkedin_url ?? null,
      })),
    });

    // Classify reasons (strip detail after ":" e.g. "founder_email_overlap:foo")
    const isStrongCollision = (c: any): boolean => {
      const reasons: string[] = Array.isArray(c?.reasons) ? c.reasons : [];

      const tags = new Set(
        reasons.map((r) => String(r).split(':', 1)[0]),
      );

      const nameOverlap = tags.has('name_overlap');
      const websiteOverlap = tags.has('website_overlap');
      const founderOverlap =
        tags.has('founder_email_overlap') || tags.has('founder_overlap');

      // Rule 1: name + founder email both match
      if (nameOverlap && founderOverlap) return true;

      // Rule 2: name + website both match
      if (nameOverlap && websiteOverlap) return true;

      // Rule 3: website alone matches, only if website is non-empty
      if (websiteOverlap && hasWebsite) return true;

      // Anything else is considered a weak signal → no blocking conflict
      return false;
    };

    const strongCollisions = (collisions || []).filter(isStrongCollision);

    console.log(
      `Preflight detected ${collisions.length} startup collisions (raw), ` +
      `${strongCollisions.length} strong collisions`,
    );
    console.log(strongCollisions);

    if (strongCollisions.length) {
      throw new ConflictException({
        code: 'DUPLICATE_STARTUP_CANDIDATES',
        message:
          'A startup with matching website/name/founder(s) already exists. Please review and adjust.',
        collisions: strongCollisions, // only strong ones
      });
    }

    // ---- TOR checks stay the same ----
    const torAny = [
      tor?.fundraising_amount, tor?.instrument, tor?.instrument_type,
      tor?.valuation_amount, tor?.valuation_cap, tor?.valuation_basis, tor?.discount_percent,
    ].some((x) => {
      const v = x && typeof x === 'object' ? x.value : x;
      return v !== '' && v !== null && v !== undefined;
    });

    if (!torAny) {
      throw new BadRequestException(
        'Terms of current round (TOR) are missing or empty for the selected startup_stage.',
      );
    }
  }

  async getUnverifiedForFounder(userId: string) {
    // 1) Get the user's email
    const userRepo = this.repo.manager.getRepository(User);
    const user = await userRepo.findOne({
      where: { id: userId },
      select: ['id', 'email'],
    });

    if (!user?.email) {
      // no email → nothing to match by
      return [];
    }
    const userEmail = user.email.toLowerCase();
    const params = { userEmail };

    // 2) Fetch ALL candidate unverified decks that have finished parsing.
    // We'll filter them in-memory to catch:
    //  - Decks uploaded by the user
    //  - Decks where user is the invited founder (referrer match)
    //  - Decks where user is listed as a founder in the parsed team data
    const candidateDecks = await this.repo.createQueryBuilder('deck')
      .leftJoin(Deal, 'deal', 'deal.pitch_deck_id = deck.id')
      .leftJoin(
        DealReferrer,
        'dr',
        'dr.pitch_deck_id = deck.id AND (dr.founder_user_id = :userId OR LOWER(dr.founder_email) = :userEmail)',
        { userId, userEmail }
      )
      .where('deck.status IN (:...statuses)', { statuses: OPEN_DECK_STATUSES })
      .andWhere('deck.parsed_data_json IS NOT NULL')
      .select([
        'deck.id',
        'deck.status',
        'deck.file_name',
        'deck.user_id',
        'deck.parsed_data_json',
        'deal.id',
        'dr.id',
        'dr.founder_email',
        'dr.founder_user_id',
        'dr.invited_at',
        'dr.last_email_delivery_state'
      ])
      .getRawMany();

    const results: any[] = [];
    const seenIds = new Set<string>();

    for (const row of candidateDecks) {
      const deckId = row.deck_id;
      if (seenIds.has(deckId)) continue;

      let isAllowed = false;

      // Rule 1: User is uploader
      if (row.deck_user_id === userId) {
        isAllowed = true;
      }
      // Rule 2: User is invited (referrer matches)
      else if (row.dr_id) {
        isAllowed = true;
      }
      // Rule 3: User is in the team JSON as a founder
      else {
        const parsed = row.deck_parsed_data_json;
        const team = parsed?.startup_info?.team || [];
        const matches = team.some((m: any) => {
          const mEmail = String(m?.email?.value ?? '').toLowerCase().trim();
          const isFounder = m?.founder?.value === true;
          return mEmail === userEmail && isFounder;
        });
        if (matches) isAllowed = true;
      }

      if (isAllowed) {
        results.push({
          deck: {
            id: row.deck_id,
            status: row.deck_status,
            filename: row.deck_file_name,
          },
          deal: row.deal_id ? { id: row.deal_id } : null,
          referrer: row.dr_id ? {
            id: row.dr_id,
            founder_email: row.dr_founder_email,
            founder_user_id: row.dr_founder_user_id,
            invited_at: row.dr_invited_at,
            last_email_delivery_state: row.dr_last_email_delivery_state,
          } : null,
        });
        seenIds.add(deckId);
      }
    }

    return results;
  }


  async acceptFounderInvite(userId: string, rawToken: string, deckId?: string) {
    this.logger.log(`Accept invite request: user=${userId} tokenPrefix=${rawToken?.slice(0, 4)} deckId=${deckId}`);
    if (!rawToken) throw new BadRequestException('Missing invite token');

    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');

    const ref = await this.dealReferrer.findOne({
      where: { invite_token_hash: tokenHash },
    });

    if (!ref) {
      this.logger.warn(`Invite token not found or already hashed: hash=${tokenHash.slice(0, 8)}`);
      throw new NotFoundException('Invite not found or already used');
    }

    this.logger.log(`Found invite record: ref=${ref.id} email=${ref.founder_email} deckId=${ref.pitch_deck_id}`);

    // optional safety: deck cross-check (your email link already carries deckId)
    if (deckId && ref.pitch_deck_id !== deckId) {
      throw new BadRequestException('Invite/deck mismatch');
    }

    // expiry
    if (ref.invite_token_expires_at && ref.invite_token_expires_at < new Date()) {
      throw new BadRequestException('Invite expired. Ask your investor to re-send.');
    }

    // already claimed?
    if (ref.founder_user_id && ref.founder_user_id !== userId) {
      throw new ConflictException('This invite was already accepted by another account.');
    }

    // bind to founder, invalidate token
    ref.founder_user_id = userId;
    ref.invite_token_hash = undefined;
    ref.invite_token_expires_at = undefined;
    await this.dealReferrer.save(ref);

    // 🚀 Update user roles if they don't have them
    const user = await this.users.findOne({ where: { id: userId } });
    if (user) {
      let changed = false;
      if (!user.roles.includes(UserRole.STARTUP)) {
        user.roles.push(UserRole.STARTUP);
        changed = true;
      }
      if (!user.role_types.startup || !user.role_types.startup.includes('founder')) {
        user.role_types = {
          ...user.role_types,
          startup: Array.from(new Set([...(user.role_types.startup || []), 'founder'])),
        };
        changed = true;
      }
      if (changed) {
        await this.users.save(user);
        this.logger.log(`Updated roles for user=${userId} to include STARTUP/founder`);
      }
    }

    // [AUTO-CONNECTION] Sync team members
    if (ref.deal_id) {
        await this.connectionsService.syncTeamConnections(ref.deal_id);
    }

    return {
      status: 'ok',
      pitch_deck_id: ref.pitch_deck_id,
      dealReferrer: { id: ref.id, founder_email: ref.founder_email },
    };
  }

  async checkUploadEligibilityByEmail(rawEmail: string) {
    const email = (rawEmail || '').trim().toLowerCase();
    if (!email) throw new BadRequestException('Missing email');

    // If the email already has a user, check by userId as well
    const user = await this.users.findOne({
      where: { email: ILike(email) },
      select: ['id', 'email', 'roles'],
    });

    const isAdmin = user?.roles?.includes(UserRole.ADMIN);

    // existing deals
    const deals = user ? await this.findDealsForFounder({ userId: user.id }) : [];

    // pending invites (deal_id IS NULL) by email OR bound user
    const pendingInvites = await this.dealReferrer
      .createQueryBuilder('dr')
      .leftJoin('dr.pitch_deck', 'deck')
      .where('dr.deal_id IS NULL')
      .andWhere(
        user
          ? '(LOWER(dr.founder_email) = :email OR dr.founder_user_id = :uid)'
          : 'LOWER(dr.founder_email) = :email',
        { email, uid: user?.id }
      )
      // If you want to ignore expired invites, uncomment:
      // .andWhere('(dr.invite_token_expires_at IS NULL OR dr.invite_token_expires_at > NOW())')
      .getMany();

    const hasDeals = deals.length > 0;
    const hasPendingInvite = pendingInvites.length > 0;

    // Strict rule: eligible = false if they have ANY deal or pending invite
    // Override: Admin bypass
    const eligible = isAdmin || (!hasDeals && !hasPendingInvite);

    return {
      eligible,
      hasDeals,
      hasPendingInvite,
      counts: {
        deals: deals.length,
        pendingInvites: pendingInvites.length,
      },
      reasons: [
        ...(isAdmin ? ['Admin bypass: unlimited deals allowed.'] : []),
        ...(!isAdmin && hasDeals ? ['Founder already has an active deal.'] : []),
        ...(!isAdmin && hasPendingInvite ? ['Founder has a pending invite to verify an existing pitch deck.'] : []),
      ],
    };
  }

  async inviteFounderToVerify(
    deckId: string,
    investorUserId: string,
    dto: InviteFounderDto,
  ) {
    const deck = await this.repo.findOne({ where: { id: deckId }, relations: ['deal'] });
    if (!deck) throw new NotFoundException('Pitch deck not found');

    // 🔍 Is parsing done already?
    const parsingReady = !!deck.parsed_data_json;

    // 0) Normalize once
    const founderEmailLc = String(dto.founderEmail || '').trim().toLowerCase();
    if (!founderEmailLc) throw new BadRequestException('Founder email is required');

    // 0b) Prevent investor self-invite
    const investorUser = await this.users.findOne({
      where: { id: investorUserId },
      select: ['id', 'email'],
    });
    const investorEmailLc = String(investorUser?.email || '').trim().toLowerCase();
    if (investorEmailLc && investorEmailLc === founderEmailLc) {
      throw new ConflictException({
        code: 'SELF_INVITE_NOT_ALLOWED',
        message: 'You cannot invite yourself as founder. Please invite a different founder email.',
      });
    }

    // 1) Guard: one invite per (investor, deck)
    const existingForDeck = await this.dealReferrer.findOne({
      where: { pitch_deck_id: deckId, investor_user_id: investorUserId },
    });
    if (existingForDeck) {
      this.logger.log(`Invite already exists for this deck/investor. Evaluating existing founder lock.`);

      // Once a founder has accepted for this deck, block inviting anyone else.
      if (existingForDeck.founder_user_id) {
        throw new ConflictException({
          code: 'FOUNDER_ALREADY_VERIFIED',
          message: 'A founder has already accepted this deck. Ask that founder to add co-founders from their account.',
          founder_email: existingForDeck.founder_email,
        });
      }

      // Even before acceptance, keep a single founder invite per investor/deck.
      if (
        existingForDeck.founder_email &&
        existingForDeck.founder_email.toLowerCase().trim() !== founderEmailLc
      ) {
        this.logger.log(
          `Changing invited founder for deck=${deckId} investor=${investorUserId} from=${this.maskEmail(existingForDeck.founder_email)} to=${this.maskEmail(founderEmailLc)}`,
        );
      }
    }

    // 1b) Guard: this founder email already invited to any pending deck
    const pendingForEmail = await this.dealReferrer.count({
      where: { founder_email: founderEmailLc, deal_id: IsNull() },
    });
    if (pendingForEmail > 0) {
      this.logger.warn(`Founder ${founderEmailLc} already has ${pendingForEmail} pending invites. Proceeding anyway for testing.`);
      // Relaxed rule: no throw here
    }

    // 2) Centralized rule: block if founder (by email) has ANY deal
    const elig = await this.checkUploadEligibilityByEmail(founderEmailLc);
    if (!elig.eligible && elig.hasDeals) {
      throw new ConflictException({
        code: 'FOUNDER_ALREADY_ASSOCIATED',
        message: 'This person is already a founder on an existing startup in the system.',
        counts: elig.counts,
        reasons: elig.reasons,
      });
    }
    // Note: we are NOT blocking on hasPendingInvite anymore

    // 3) Derive startup name (unchanged)
    let startupName = dto.startupName;
    if (!startupName) {
      const raw = deck.parsed_data_json as any;
      startupName =
        raw?.startup_info?.company_info?.startup_name?.value ||
        raw?.company_name ||
        '';
    }

    // 4) Create or reuse the DealReferrer row (eligible)
    let ref = existingForDeck || null;

    if (!ref) {
      ref = this.dealReferrer.create({
        pitch_deck_id: deckId,
        deal_id: deck.deal?.id,
        investor_user_id: investorUserId,
        founder_email: founderEmailLc,
        founder_first_name: dto.founderFirstName || undefined,
        founder_last_name: dto.founderLastName || undefined,
        provenance: DealReferrerProvenance.INVESTOR_UPLOAD,
        invited_at: undefined,
        last_email_delivery_state: undefined,
      });
    } else {
      // Update existing referrer with new details
      ref.founder_email = founderEmailLc;
      ref.founder_first_name = dto.founderFirstName || undefined;
      ref.founder_last_name = dto.founderLastName || undefined;
      ref.provenance = DealReferrerProvenance.INVESTOR_UPLOAD;
    }

    await this.dealReferrer.save(ref);

    // 4b) Early check: if already accepted, return immediately
    if (ref.founder_user_id) {
      return {
        status: 'automatically_accepted',
        dealReferrer: {
          id: ref.id,
          founder_user_id: ref.founder_user_id,
          founder_email: ref.founder_email,
          invited_at: ref.invited_at,
          pitch_deck_id: ref.pitch_deck_id,
        },
      };
    }

    // 5) All founders (existing account or not) must explicitly accept the invite via email token
    // Continue to token generation and email sending flow below (no auto-accept)

    // 6) If parsing is NOT ready yet → do NOT send email now.
    //    We leave invite_token_* null and let the ML callback send the email later.
    if (!parsingReady) {
      this.logger.log(
        `Deferring founder invite until parsing completes: deck=${deckId} ref=${ref.id} email=${this.maskEmail(
          founderEmailLc,
        )}`,
      );

      return {
        status: 'pending_parsing',
        dealReferrer: {
          id: ref.id,
          founder_email: ref.founder_email,
          pitch_deck_id: ref.pitch_deck_id,
        },
      };
    }

    // 7) Parsing is ready → generate token and send email immediately (current behaviour)
    const token = crypto.randomBytes(24).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    const expiresAt = new Date(Date.now() + 1000 * 60 * 60 * 24 * 14);

    ref.invite_token_hash = tokenHash;
    ref.invite_token_expires_at = expiresAt;
    ref.invited_at = new Date();
    await this.dealReferrer.save(ref);

    const appUrl = process.env.FRONTEND_URL;
    const signupUrl = `${appUrl}/signup?invite=${encodeURIComponent(token)}&deck=${encodeURIComponent(deckId)}`;

    try {
      await this.mailer.sendFounderInvite({
        toEmail: founderEmailLc,
        founderFirstName: dto.founderFirstName,
        founderLastName: dto.founderLastName,
        investorName: dto.investorName,
        startupName: startupName || 'your startup',
        deckFilename: dto.deckFilename || deck.file_name || undefined,
        signupUrl,
      });

      ref.last_email_delivery_state = EmailDeliveryState.SENT;
      ref.last_email_event_at = new Date();
      await this.dealReferrer.save(ref);
    } catch (err) {
      ref.last_email_delivery_state = EmailDeliveryState.DEFERRED;
      ref.last_email_event_at = new Date();
      await this.dealReferrer.save(ref);
      throw new InternalServerErrorException('Could not send invite email');
    }

    return {
      status: 'ok',
      dealReferrer: {
        id: ref.id,
        founder_email: ref.founder_email,
        invited_at: ref.invited_at,
        pitch_deck_id: ref.pitch_deck_id,
      },
    };
  }

  async reinviteFounderById(
    deckId: string,
    investorUserId: string,
    referrerId: string,
    dto?: ReinviteFounderDto,
  ) {
    this.logger.log(
      `Reinvite request: deck=${deckId} ref=${referrerId} by investor=${investorUserId} newEmail=${this.maskEmail(
        dto?.email,
      )}`,
    );

    const deck = await this.repo.findOne({ where: { id: deckId } });
    if (!deck) throw new NotFoundException('Pitch deck not found');

    const ref = await this.dealReferrer.findOne({
      where: {
        id: referrerId,
        pitch_deck_id: deckId,
        investor_user_id: investorUserId,
      },
    });
    if (!ref) throw new NotFoundException('No matching founder invite for this deck and investor.');

    // Early guard: already accepted
    if (ref.founder_user_id) {
      this.logger.warn(
        `Invite already accepted: ref=${referrerId} founder_user_id=${ref.founder_user_id}`,
      );
      throw new ConflictException('Founder has already accepted the invite.');
    }

    // Email validation
    if (!this.isValidEmail(dto?.email)) {
      this.logger.warn(`Invalid email supplied: ${dto?.email}`);
      throw new BadRequestException('Invalid email format.');
    }

    const prevEmail = ref.founder_email || '';
    const nextEmail = dto?.email?.trim() || prevEmail;
    const emailChanged =
      !!dto?.email && nextEmail.toLowerCase() !== (prevEmail || '').toLowerCase();

    // Apply updates (same row)
    if (dto?.email) ref.founder_email = nextEmail;
    if (dto?.first_name !== undefined) ref.founder_first_name = dto.first_name?.trim() || undefined;
    if (dto?.last_name !== undefined) ref.founder_last_name = dto.last_name?.trim() || undefined;

    // Rotate token every (re)invite
    const token = crypto.randomBytes(24).toString('hex');
    ref.invite_token_hash = crypto.createHash('sha256').update(token).digest('hex');
    ref.invite_token_expires_at = new Date(Date.now() + 1000 * 60 * 60 * 24 * 14); // 14 days
    ref.invited_at = new Date();

    // If recipient changed, clear last delivery state
    if (emailChanged) {
      ref.last_email_delivery_state = undefined;
      ref.last_email_event_at = undefined as any;
    }

    await this.dealReferrer.save(ref);

    // SECONDARY GUARD (race): re-check acceptance right before sending
    const freshRef = await this.dealReferrer.findOne({ where: { id: ref.id } });
    if (freshRef?.founder_user_id) {
      this.logger.warn(
        `Invite became accepted during update: ref=${ref.id} founder_user_id=${freshRef.founder_user_id}`,
      );
      throw new ConflictException('Founder has already accepted the invite.');
    }

    // Log the plan
    this.logger.log(
      [
        `Sending invite…`,
        `ref=${ref.id}`,
        `to=${this.maskEmail(ref.founder_email)}`,
        `name=${[ref.founder_first_name, ref.founder_last_name].filter(Boolean).join(' ') || '—'}`,
        `emailChanged=${emailChanged} (prev=${this.maskEmail(prevEmail)} → next=${this.maskEmail(nextEmail)})`,
        `expiresAt=${ref.invite_token_expires_at?.toISOString?.()}`,
      ].join(' | '),
    );

    // Compose email
    const raw = deck.parsed_data_json as any;
    const startupName =
      raw?.startup_info?.company_info?.startup_name?.value ||
      raw?.company_name ||
      undefined;

    const appUrl = process.env.FRONTEND_URL;
    const signupUrl = `${appUrl}/signup?invite=${encodeURIComponent(token)}&deck=${encodeURIComponent(
      deckId,
    )}`;

    try {
      await this.mailer.sendFounderInvite({
        toEmail: ref.founder_email,
        founderFirstName: ref.founder_first_name || undefined,
        founderLastName: ref.founder_last_name || undefined,
        startupName,
        deckFilename: deck.file_name || undefined,
        signupUrl, // do not log; contains token
      });

      ref.last_email_delivery_state = EmailDeliveryState.SENT;
      ref.last_email_event_at = new Date();
      await this.dealReferrer.save(ref);

      this.logger.log(
        `Invite sent successfully: ref=${ref.id} to=${this.maskEmail(ref.founder_email)}`,
      );
    } catch (err) {
      this.logger.error(
        `Invite send failed: ref=${ref.id} to=${this.maskEmail(ref.founder_email)} reason=${(err as any)?.message ?? err}`,
      );
      ref.last_email_delivery_state = EmailDeliveryState.DEFERRED;
      ref.last_email_event_at = new Date();
      await this.dealReferrer.save(ref);
      throw new InternalServerErrorException('Could not re-send invite email');
    }

    return {
      status: 'ok',
      dealReferrer: {
        id: ref.id,
        founder_email: ref.founder_email,
        founder_first_name: ref.founder_first_name,
        founder_last_name: ref.founder_last_name,
        invited_at: ref.invited_at,
        pitch_deck_id: ref.pitch_deck_id,
        last_email_delivery_state: ref.last_email_delivery_state,
      },
    };
  }


  private maskEmail(e?: string) {
    if (!e) return e;
    const [u, d] = e.split('@');
    if (!d) return e;
    const head = u.slice(0, 2);
    return `${head}${u.length > 2 ? '***' : ''}@${d}`;
  }

  private isValidEmail(e?: string) {
    if (!e) return true;
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e.trim());
  }

  private founderFundraisingPref(u?: any, ci?: any): boolean | null {
    // prefer what the founder picked on their profile
    const pm = u?.profile_metadata ?? {};
    const fromFounder = pm?.founder?.is_fundraising_next_round;
    if (typeof fromFounder === 'boolean') return fromFounder;
    return true; // unknown
  }

  /**
  * Investor view:
  * - Decks this investor has invited a founder to (latest referrer per deck)
  * - PLUS decks this investor uploaded that are still open (no referrer required)
  */
  async getUnverifiedForInvestor(userId: string) {
    // UNVERIFIED + PENDING
    const OPEN_DECK_STATUSES = [
      PitchDeckStatus.UNVERIFIED,
      PitchDeckStatus.PENDING,
    ] as const;

    // latest DealReferrer row per pitch_deck_id for this investor
    const base = this.repo.manager
      .getRepository(DealReferrer)
      .createQueryBuilder('dr')
      .select([
        'dr.id AS id',
        'dr.pitch_deck_id AS pitch_deck_id',
        'dr.founder_user_id AS founder_user_id',
        'dr.invited_at AS invited_at',
        'dr.created_at AS created_at',
      ])
      .where('dr.investor_user_id = :userId', { userId })
      .andWhere('dr.pitch_deck_id IS NOT NULL')
      .orderBy('dr.pitch_deck_id', 'ASC')
      .addOrderBy('CASE WHEN dr.founder_user_id IS NOT NULL THEN 0 ELSE 1 END', 'ASC')
      .addOrderBy('dr.created_at', 'DESC');

    const latestPerDeck = this.repo.manager
      .createQueryBuilder()
      .select('*')
      .from('(' + base.getQuery() + ')', 'x')
      .distinctOn(['pitch_deck_id'])
      .orderBy('pitch_deck_id', 'ASC')
      .addOrderBy('CASE WHEN founder_user_id IS NOT NULL THEN 0 ELSE 1 END', 'ASC')
      .addOrderBy('created_at', 'DESC')
      .setParameters(base.getParameters());

    // MAIN: left-join the latest referrer so rows still appear if there is NO invite
    const qb = this.repo
      .createQueryBuilder('deck')
      // expose uploader id (column name is user_id on the table)
      // NOTE: using left join on latest referrer
      .leftJoin('(' + latestPerDeck.getQuery() + ')', 'dr_latest', 'dr_latest.pitch_deck_id = deck.id')
      .leftJoin(DealReferrer, 'dr', 'dr.id = dr_latest.id')
      .where('deck.status IN (:...statuses)', { statuses: OPEN_DECK_STATUSES })
      .andWhere('deck.parsed_data_json IS NOT NULL')
      // include: (a) the investor uploaded this deck OR (b) they have a referrer for it
      .andWhere('(deck.user_id = :userId OR dr_latest.pitch_deck_id IS NOT NULL)', { userId })
      .select([
        'deck.id AS deck_id',
        'deck.status AS deck_status',
        'deck.file_name AS deck_filename',
        'deck.user_id AS uploader_user_id',

        // referrer fields (nullable if no invite yet)
        'dr.id AS referrer_id',
        'dr.founder_email AS ref_founder_email',
        'dr.founder_user_id AS ref_founder_user_id',
        'dr.founder_first_name AS ref_founder_first_name',
        'dr.founder_last_name AS ref_founder_last_name',
        'dr.invited_at AS ref_invited_at',
        'dr.last_email_delivery_state AS ref_email_state',
      ])
      .setParameters(latestPerDeck.getParameters())
      // sort: invited decks by invited_at, otherwise by deck.created_at
      .orderBy('COALESCE(dr.invited_at, deck.created_at)', 'DESC');

    const rows = await qb.getRawMany();

    return rows.map((row) => ({
      deck: {
        id: row.deck_id,
        status: row.deck_status,
        filename: row.deck_filename,
        uploader_user_id: row.uploader_user_id,
      },
      referrer: row.referrer_id
        ? {
          id: row.referrer_id,
          founder_user_id: row.ref_founder_user_id,
          founder_email: row.ref_founder_email,
          founder_first_name: row.ref_founder_first_name,
          founder_last_name: row.ref_founder_last_name,
          invited_at: row.ref_invited_at,
          last_email_delivery_state: row.ref_email_state,
        }
        : null,
    }));
  }

  async verifyAndPersist(
    deckId: string,
    userId: string,
    parsed: any,
    recommendToOthers?: boolean,
    currency: string = 'USD',
  ) {

    if (!isSupportedCurrency(currency)) {
      throw new BadRequestException(`Unsupported currency: ${currency}`);
    }
    const safeCurrency: SupportedCurrency = currency;

    let usdPerUnit = 1;
    let fxAsOfDate: string | null = null;
    if (safeCurrency !== 'USD') {
      try {
        const lookup = await this.fxService.getRate(safeCurrency, new Date());
        usdPerUnit = lookup.usd_per_unit;
        fxAsOfDate = lookup.as_of_date;
      } catch (err: any) {
        throw new BadGatewayException(
          `FX rate unavailable for ${safeCurrency}: ${err?.message ?? err}`,
        );
      }
    }

    // helper for downstream conversion
    const toUsd = (raw: number | null | undefined): number | null => {
      if (raw === null || raw === undefined) return null;
      return Number(raw) * usdPerUnit;
    };

    if (!parsed?.startup_info) {
      throw new BadRequestException('parsed_data_json.startup_info is required');
    }

    // fail-fast on TOR / predecessors
    await this.preflightFundingChecks(parsed);

    const deck = await this.repo.findOne({ where: { id: deckId }, relations: ['uploaded_by'] });
    if (!deck) throw new BadRequestException('Pitch deck not found');

    const uploader = await this.users.findOne({ where: { id: userId } }).catch(() => null);
    const deckUploader = deck.uploaded_by ?? null;
    const isFounder = this.isFounderUser(uploader);
    const userOrgLinkedin = this.getUserOrgLinkedin(uploader);


    this.logger.log(`verifyAndPersist: deck=${deckId} user=${userId} isFounder=${isFounder}`);

    // 🚧 HARD GUARD: founders can verify only if they don't already have a deal
    if (isFounder && uploader?.id) {
      const existing = await this.founderHasAnyDealByUserId(uploader.id);
      if (existing.hasAny) {
        throw new ConflictException({
          code: 'FOUNDER_ALREADY_HAS_DEAL',
          message:
            `You are already associated with another startup. Managing multiple startups is not supported yet. Please reach out to the support team (${BRAND.supportEmail}) for any assistance.`,
          associations: existing.rows.map(r => ({
            startup_id: r.startup_id,
            startup_name: r.startup.name,
            deal_id: r.id,
            website: r.startup.website,
          })),
        });
      }
    }

    // 🚧 NEW GUARD: Check if ANY team members listed as founders already have deals
    const teamFromJson = Array.isArray(parsed?.startup_info?.team) ? parsed.startup_info.team : [];
    for (const member of teamFromJson) {
      const email = String(member?.email?.value ?? member?.email ?? '').trim().toLowerCase();
      const isMemberFounder = member?.founder?.value === true || member?.founder === true;
      if (email && isMemberFounder) {
        // If it's the current uploader, we already checked above, but let's be safe or just skip
        if (uploader?.email?.toLowerCase().trim() === email) continue;

        const collision = await this.founderHasAnyDealByEmail(email);
        if (collision.hasAny) {
          throw new ConflictException({
            code: 'TEAM_MEMBER_ALREADY_HAS_DEAL',
            message: `Team member ${email} is already associated with another startup (${collision.rows[0].startup?.name || 'Unknown'}). Only one deal per person is allowed at this time.`,
            founderEmail: email,
            collision: {
                startup_name: collision.rows[0].startup?.name,
                deal_id: collision.rows[0].id
            }
          });
        }
      }
    }

    // ---- helpers ----
    const val = (node: any, def: any = null) =>
      node && typeof node === 'object' ? (node.value ?? def) : def;

    const num = (node: any): number | null => {
      const v = val(node, null);
      if (v === '' || v === null || v === undefined) return null;
      const n = Number(String(v).replace(/,/g, ''));
      return Number.isFinite(n) ? n : null;
    };

    const bool = (node: any): boolean | null => {
      const v = val(node, null);
      if (v === true || v === false) return v;
      if (typeof v === 'string') {
        if (v.toLowerCase() === 'true') return true;
        if (v.toLowerCase() === 'false') return false;
      }
      return null;
    };

    const norm = (s: any) => {
      const extract = (x: any) => (x && typeof x === 'object' && 'value' in x) ? x.value : x;
      return String(extract(s) ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
    };

    type FieldLike = { value: any; confidence?: number; reason?: string } | any;

    /** unwrap Field-like object to its raw value */
    const rawVal = (x: FieldLike) =>
      x && typeof x === 'object' && 'value' in x ? x.value : x;

    const toYear = (x: FieldLike): number | null => {
      const v = rawVal(x);
      if (v === '' || v == null) return null;
      if (typeof v === 'number' && Number.isFinite(v)) return v;
      if (typeof v === 'string' && /^\d{4}$/.test(v)) return Number(v);
      const n = Number(String(v).replace(/,/g, ''));
      return Number.isFinite(n) ? n : null;
    };

    const toBoolLoose = (x: FieldLike): boolean | null => {
      const v = rawVal(x);
      if (v === true || v === false) return v;
      if (typeof v === 'string') {
        if (v.toLowerCase() === 'true') return true;
        if (v.toLowerCase() === 'false') return false;
      }
      return null;
    };

    const toNumberLoose = (x: FieldLike): number | null => {
      const s = String(rawVal(x) ?? '')
        .trim()
        .replace(/,/g, '')
        .replace(/[%$]/g, ''); // allow “45%”, “$1,200,000”
      if (!s) return null;
      const n = Number(s);
      return Number.isFinite(n) ? n : null;
    };

    /** Coerce any incoming “matrix-ish” object into the DB shape (primitives only). */
    const sanitizeMetricsMatrix = (raw: any): MetricMatrixDB | null => {
      if (!raw || typeof raw !== 'object') return null;
      const colsRaw = raw.columns;
      const rowsRaw = raw.rows;
      if (!Array.isArray(colsRaw) || !Array.isArray(rowsRaw)) return null;

      // columns: strings, deduped, keep first occurrence order
      const seen = new Set<string>();
      const columns: string[] = [];
      for (const c of colsRaw) {
        const label = String(c ?? '').trim();
        if (!label || seen.has(label)) continue;
        seen.add(label);
        columns.push(label);
      }
      if (!columns.length) return null;

      const rows = rowsRaw.map((r: any) => {
        const year = toYear(r?.year);
        const is_projection = toBoolLoose(r?.is_projection);

        const cells: Record<string, number | null> = {};
        for (const col of columns) {
          // unwrap Field→value and coerce to number|null
          cells[col] = toNumberLoose(r?.cells?.[col]);
        }
        return { year, is_projection, cells };
      });

      return { columns, rows };

    };

    const toInstrument = (s: any): FundingInstrument | undefined => {
      switch (norm(s)) {
        case 'equity': return FundingInstrument.EQUITY;
        case 'convertible financing': return FundingInstrument.CONVERTIBLE_FINANCING;
        default: return undefined;
      }
    };
    const toInstrumentType = (s: any): ConvertibleInstrumentType | undefined => {
      switch (norm(s)) {
        case 'post-money safe': return ConvertibleInstrumentType.POST_MONEY_SAFE;
        case 'pre-money safe': return ConvertibleInstrumentType.PRE_MONEY_SAFE;
        case 'convertible note': return ConvertibleInstrumentType.CONVERTIBLE_NOTE;
        case 'kiss': return ConvertibleInstrumentType.KISS;
        case 'asa': return ConvertibleInstrumentType.ASA;
        default: return undefined;
      }
    };
    const toValuationBasis = (s: any): ValuationBasis | undefined => {
      switch (norm(s)) {
        case 'pre-money': return ValuationBasis.PRE_MONEY;
        case 'post-money': return ValuationBasis.POST_MONEY;
        default: return undefined;
      }
    };

    const roundKeys = ['idea_mvp', 'pre_seed', 'seed', 'series_a', 'series_b', 'series_c', 'series_d', 'series_e'] as const;
    const toRoundType = (k: string): RoundType | null => ({
      idea_mvp: RoundType.IDEA_MVP,
      pre_seed: RoundType.PRE_SEED,
      seed: RoundType.SEED,
      series_a: RoundType.SERIES_A,
      series_b: RoundType.SERIES_B,
      series_c: RoundType.SERIES_C,
      series_d: RoundType.SERIES_D,
      series_e: RoundType.SERIES_E,
    } as any)[k] ?? null;

    const stageNameToKey = (s: any): typeof roundKeys[number] | null => {
      const raw = String(val(s, '') || '').trim().toLowerCase().replace(/\s+/g, ' ').replace(/[-_]/g, ' ');
      if (!raw) return null;
      if (/^idea\s*mvp$/.test(raw)) return 'idea_mvp';
      if (/^pre\s*seed$/.test(raw)) return 'pre_seed';
      if (/^seed$/.test(raw)) return 'seed';
      if (/^series\s*a$/.test(raw)) return 'series_a';
      if (/^series\s*b$/.test(raw)) return 'series_b';
      if (/^series\s*c$/.test(raw)) return 'series_c';
      if (/^series\s*d$/.test(raw)) return 'series_d';
      if (/^series\s*e$/.test(raw)) return 'series_e';
      return null;
    };


    /** True if a funding-history round node has *any* meaningful value. */
    const hasAnyRoundValue = (r: any): boolean => {
      if (!r) return false;
      const anyValue = [
        r?.fundraising_amount,
        r?.instrument,
        r?.instrument_type,
        r?.valuation_amount,
        r?.valuation_basis,
        r?.valuation_cap,
        r?.discount_percent,
      ].map((x) => val(x))
        .some((v) => v !== '' && v !== null && v !== undefined);
      return anyValue;
    };


    // ─────────────────────────────────────────────────────────────────────────────
    // Unpack parsed payload
    // ─────────────────────────────────────────────────────────────────────────────
    const si = parsed.startup_info || {};
    const ci = si.company_info || {};
    const tor = si.terms_of_current_round || {};
    const fh = si.funding_history || {};
    const cls = parsed.classification || {};

    const clsSectorDenorm = val(cls.sector, '') || '';
    const clsSubDenorm = val(cls.sub_sector, '') || '';
    const clsTags: string[] = Array.isArray(cls.tags) ? cls.tags : [];

    const sectorOptions = await this.getSectorsOptions();
    let sectorId: string | undefined;
    let subSectorId: string | undefined;
    if (clsSectorDenorm) {
      const s = sectorOptions.find((x) => x.denormalized_name === clsSectorDenorm);
      if (s) {
        sectorId = s.id;
        if (clsSubDenorm) {
          const ss = (s.subSectors || []).find((y) => y.denormalized_name === clsSubDenorm);
          if (ss) subSectorId = ss.id;
        }
      }
    }
    this.logger.debug(`verifyAndPersist: sector=${clsSectorDenorm}->${sectorId} sub=${clsSubDenorm}->${subSectorId} tags=${clsTags.length}`);

    const fallbackFromFounder = this.founderFundraisingPref(uploader, ci);
    console.log("FALLBACK FROM FOUNDER: ", fallbackFromFounder)
    const openToRecs = typeof recommendToOthers === 'boolean'
      ? recommendToOthers
      : (fallbackFromFounder ?? true);

    this.logger.log(
      `verifyAndPersist: deck=${deckId} user=${userId} recToOthers=${recommendToOthers} founderFundraising=${fallbackFromFounder} → openToRecs=${openToRecs}`,
    );

    // ─────────────────────────────────────────────────────────────────────────────
    // Transactional persist
    // ─────────────────────────────────────────────────────────────────────────────
    const result = await this.repo.manager.transaction(async (mgr) => {
      const startupRepo = mgr.getRepository(Startup);
      const startupContactRepo = mgr.getRepository(StartupContact);
      const dealRepo = mgr.getRepository(Deal);
      const roundRepo = mgr.getRepository(FundingRound);
      const deckRepo = mgr.getRepository(PitchDeck);
      const dealReferrerTx = mgr.getRepository(DealReferrer);

      // (1) Startup
      //     - Save core company info
      //     - Save annual_revenue_usd (already USD per your ML pipeline)
      //     - Save metrics (jsonb) as emitted by the model (metric/year/amount)

      const rawMatrix =
        (si && typeof si.metrics === 'object' ? si.metrics : null) ||
        (ci && typeof ci.metrics === 'object' ? ci.metrics : null) || // backward compat (old ML location)
        (ci && typeof ci.ext_metrics === 'object' ? ci.ext_metrics : null); // just in case

      const metricsMatrix = sanitizeMetricsMatrix(rawMatrix);

      // Reshape money cells to { value, value_usd } shape for FX-aware storage
      if (metricsMatrix && Array.isArray(metricsMatrix.rows)) {
        const MONEY_COLS = ['Revenue', 'ARR', 'LTV', 'CAC'];
        for (const row of metricsMatrix.rows) {
          if (!row?.cells) continue;
          for (const col of MONEY_COLS) {
            const cur = row.cells[col];
            if (cur === undefined) continue;
            if (cur === null || typeof cur === 'number') {
              row.cells[col] = { value: cur, value_usd: toUsd(cur) };
            } else if (typeof cur === 'object' && 'value' in cur) {
              // already shaped (legacy parser path) — recompute usd from raw
              row.cells[col] = { value: (cur as any).value, value_usd: toUsd((cur as any).value) };
            }
          }
        }
      }


      const startupCreate: DeepPartial<Startup> = {
        name: val(ci.startup_name) || undefined,
        website: val(ci.website) || undefined,
        country: val(ci.country) || undefined,
        region: val(ci.region) || undefined,
        one_liner: val(ci.one_liner) || undefined,

        linkedin_url: (isFounder && userOrgLinkedin)
          ? userOrgLinkedin
          : (val((ci as any).linkedin_url) || undefined),

        founder_user_id: deckUploader?.id ?? (isFounder && uploader ? uploader.id : undefined),

        startup_dataroom_url: undefined,
        our_dataroom_url: undefined,
        is_pre_product: bool(ci.is_pre_product) ?? undefined,
        number_employees: val(ci.number_employees) ?? undefined,
        annual_revenue: val(ci.annual_revenue_usd) ?? undefined,
        annual_revenue_usd: (() => {
          const raw = val(ci.annual_revenue_usd);
          if (!raw) return undefined;
          // annual_revenue is text (free-form like "Pre-revenue"); only multiply if numeric
          const asNum = Number(raw);
          return Number.isFinite(asNum) ? String(asNum * usdPerUnit) : raw;
        })(),

        sector_id: sectorId,
        sub_sector_id: subSectorId,
        tags: clsTags.length ? clsTags : undefined,

        // metrics jsonb
        // (store as provided by LLM; FE can render or transform as needed)
        // Only set when we have at least one valid row to avoid writing empty arrays.
        ...(metricsMatrix && metricsMatrix.rows?.length ? { metrics: metricsMatrix } : {}),
      };

      const startup = startupRepo.create(startupCreate);
      const savedStartup: Startup = await startupRepo.save(startup);
      this.logger.log(`verifyAndPersist: startup saved id=${savedStartup.id}`);

      // (1b) Startup contacts (founders – only if explicitly labeled in the JSON)
      const team: any[] = Array.isArray(si.team) ? si.team : [];
      if (team.length) {
        const contactsToSave: DeepPartial<StartupContact>[] = team
          .map((m) => {
            const firstRaw = String(val(m?.first_name, '') || '').trim();
            const lastRaw = String(val(m?.last_name, '') || '').trim();

            const first = normalizeName(firstRaw);
            const last = normalizeName(lastRaw);
            const email = String(val(m?.email, '') || '').trim();
            const role = String(val(m?.role, '') || '').trim();

            // ML may send either linkedin_url or linkedin
            const linkedin = String(
              val((m as any)?.linkedin_url, '') ||
              val((m as any)?.linkedin, '')
            ).trim();

            const founder = toBoolLoose(m?.founder);

            // Skip completely empty rows
            if (!first && !last && !email && !linkedin && !role) return null;

            return {
              startup_id: savedStartup.id,
              first_name: first || null,
              last_name: last || null,
              email: email || null,
              linkedin_url: linkedin || null,
              role: role || null,
              founder: founder,                 // boolean | null (nullable in DB)
              access_role:
                isFounder &&
                uploader?.email &&
                email &&
                uploader.email.toLowerCase().trim() === email.toLowerCase().trim()
                  ? 'editor'
                  : 'viewer',
            } as DeepPartial<StartupContact>;
          })
          .filter(Boolean) as DeepPartial<StartupContact>[];



        if (contactsToSave.length) {
          await startupContactRepo.save(contactsToSave.map(c => startupContactRepo.create(c)));
          this.logger.debug(`verifyAndPersist: startup_contacts saved=${contactsToSave.length}`);

          // [NEW] Invite co-founders (exclude verifying user if they appear in list)
          const verifyingUserEmail = uploader?.email?.toLowerCase().trim();
          const uploaderName = [uploader?.first_name, uploader?.last_name].filter(Boolean).join(' ') || uploader?.email || 'A team member';

          for (const c of contactsToSave) {
            const coFounderEmail = c.email?.toLowerCase().trim();
            if (c.founder === true && coFounderEmail && coFounderEmail !== verifyingUserEmail) {
              const coFounderName = [c.first_name, c.last_name].filter(Boolean).join(' ') || 'Co-founder';
              
              // Fire and forget (don't block verification on email sending)
              setImmediate(() => {
                this.mailer.sendCoFounderInvite({
                  toEmail: c.email!,
                  founderName: uploaderName,
                  coFounderName,
                  startupName: savedStartup.name,
                }).catch(err => this.logger.error(`Failed to send co-founder invite to ${c.email}: ${err.message}`));
              });
            }
          }
        } else {
          this.logger.debug('verifyAndPersist: no founder contacts to save');
        }
      }

      // Ensure a single default editor contact exists for the deal creator.
      if (isFounder && uploader?.email) {
        const existingContacts = await startupContactRepo.find({ where: { startup_id: savedStartup.id } });
        const hasEditor = existingContacts.some((c) => c.access_role === 'editor');
        if (!hasEditor) {
          const creatorEmail = uploader.email.toLowerCase().trim();
          const creatorContact = existingContacts.find(
            (c) => !!c.email && c.email.toLowerCase().trim() === creatorEmail,
          );
          if (creatorContact) {
            await startupContactRepo.update(
              { startup_id: savedStartup.id },
              { access_role: 'viewer' },
            );
            await startupContactRepo.update(
              { id: creatorContact.id, startup_id: savedStartup.id },
              { access_role: 'editor' },
            );
          } else {
            await startupContactRepo.save(
              startupContactRepo.create({
                startup_id: savedStartup.id,
                first_name: uploader.first_name ?? null,
                last_name: uploader.last_name ?? null,
                email: uploader.email,
                founder: true,
                role: 'Creator',
                access_role: 'editor',
              }),
            );
          }
        }
      }

      // (2) Deal (create or re-verify)
      let deal = await dealRepo.findOne({ where: { pitch_deck_id: deckId } });
      const wasAlreadyLive = deal?.open_to_recommendations === true;

      if (!deal) {
        deal = await dealRepo.save(dealRepo.create({
          startup_id: savedStartup.id,
          diligence_stage: 'new',
          pitch_deck_id: deckId,
          open_to_recommendations: true, //change later
          currency: safeCurrency,
          fx_as_of_date: fxAsOfDate,
        } as DeepPartial<Deal>));
        this.logger.log(`verifyAndPersist: deal created id=${deal.id}`);
      } else {
        const delRes = await roundRepo.delete({ deal_id: deal.id });
        await dealRepo.update(deal.id, {
          startup_id: savedStartup.id,
          open_to_recommendations: true, //change later
          currency: safeCurrency,
          fx_as_of_date: fxAsOfDate,
        });
        deal.startup_id = savedStartup.id;
        deal.open_to_recommendations = true;
        deal.currency = safeCurrency;
        deal.fx_as_of_date = fxAsOfDate;
        this.logger.log(
          `verifyAndPersist: deal re-verified id=${deal.id}, cleared_rounds=${delRes.affected ?? 0}`
        );
      }

      // [NEW] Trigger Email 2: Deal Live
      // If result is live and it wasn't before (or it's a new deal), notify the founder
      if (!wasAlreadyLive && uploader?.email) {
          const fName = uploader.first_name || 'Founder';
          const sName = savedStartup.name || 'your startup';
          this.logger.log(`verifyAndPersist: Triggering Deal Live email for deal ${deal.id} to ${uploader.email}`);
          setImmediate(() => {
            this.mailer.sendDealLive(uploader.email!, fName, sName, deal!.id)
              .catch(e => this.logger.error(`Failed to send Deal Live email (verifyAndPersist): ${e.message}`));
          });
      }

      // (3) Funding history with new contract (current stage only in TOR; prior stages in history)
      const currentStageKey = stageNameToKey(ci.startup_stage);
      const currentRoundType = currentStageKey ? toRoundType(currentStageKey) : null;

      // TOR presence check
      const torAny = [
        tor?.fundraising_amount,
        tor?.instrument,
        tor?.instrument_type,
        tor?.valuation_amount,
        tor?.valuation_basis,
        tor?.valuation_cap,
        tor?.discount_percent,
      ]
        .map((x) => val(x))
        .some((v) => v !== '' && v !== null && v !== undefined);

      // Validate we have TOR for the current stage
      if (!torAny) {
        throw new BadRequestException('Terms of current round (TOR) are missing or empty for the selected startup_stage.');
      }

      const historySavedByType: Record<any, FundingRound> = {};
      let historyCount = 0;

      for (const rk of roundKeys) {
        if (rk === currentStageKey) {
          this.logger.debug(`verifyAndPersist: skipping history for current stage ${rk} (by contract)`);
          continue;
        }

        const r = fh[rk];
        this.logger.debug("round (history node): ", JSON.stringify(r ?? null));

        if (!hasAnyRoundValue(r)) continue;

        const rt = toRoundType(rk);
        const instrument = toInstrument(r?.instrument);

        const roundCreate: DeepPartial<FundingRound> = {
          deal_id: deal.id,
          round_type: rt ?? undefined,
          fundraising_amount: num(r?.fundraising_amount) ?? undefined,
          fundraising_amount_usd: toUsd(num(r?.fundraising_amount)) ?? undefined,
          instrument,
          // Equity
          valuation_amount:
            instrument === FundingInstrument.EQUITY
              ? (num(r?.valuation_amount) ?? undefined)
              : undefined,
          valuation_amount_usd:
            instrument === FundingInstrument.EQUITY
              ? (toUsd(num(r?.valuation_amount)) ?? undefined)
              : undefined,
          valuation_basis:
            instrument === FundingInstrument.EQUITY
              ? toValuationBasis(r?.valuation_basis)
              : undefined,
          // Convertible
          instrument_type:
            instrument === FundingInstrument.CONVERTIBLE_FINANCING
              ? toInstrumentType(r?.instrument_type)
              : undefined,
          valuation_cap:
            instrument === FundingInstrument.CONVERTIBLE_FINANCING
              ? (num(r?.valuation_cap) ?? undefined)
              : undefined,
          valuation_cap_usd:
            instrument === FundingInstrument.CONVERTIBLE_FINANCING
              ? (toUsd(num(r?.valuation_cap)) ?? undefined)
              : undefined,
          discount_percent:
            instrument === FundingInstrument.CONVERTIBLE_FINANCING
              ? (num(r?.discount_percent) ?? undefined)
              : undefined,
        };

        const saved = await roundRepo.save(roundRepo.create(roundCreate));
        if (rt) historySavedByType[rt] = saved;
        historyCount++;
      }
      this.logger.debug(`verifyAndPersist: history rounds saved=${historyCount}`);


      // (4) Current round (merge TOR with matching history if available)
      if (torAny) // (4) Current round — written directly from TOR (no merge)
      {
        const instrument = toInstrument(tor?.instrument);
        const currentCreate: DeepPartial<FundingRound> = {
          deal_id: deal.id,
          round_type: currentRoundType ?? undefined,
          fundraising_amount: num(tor?.fundraising_amount) ?? undefined,
          fundraising_amount_usd: toUsd(num(tor?.fundraising_amount)) ?? undefined,
          instrument,
          // Equity-only
          valuation_amount:
            instrument === FundingInstrument.EQUITY
              ? (num(tor?.valuation_amount) ?? undefined)
              : undefined,
          valuation_amount_usd:
            instrument === FundingInstrument.EQUITY
              ? (toUsd(num(tor?.valuation_amount)) ?? undefined)
              : undefined,
          valuation_basis:
            instrument === FundingInstrument.EQUITY
              ? toValuationBasis(tor?.valuation_basis)
              : undefined,
          // Convertible-only
          instrument_type:
            instrument === FundingInstrument.CONVERTIBLE_FINANCING
              ? toInstrumentType(tor?.instrument_type)
              : undefined,
          valuation_cap:
            instrument === FundingInstrument.CONVERTIBLE_FINANCING
              ? (num(tor?.valuation_cap) ?? undefined)
              : undefined,
          valuation_cap_usd:
            instrument === FundingInstrument.CONVERTIBLE_FINANCING
              ? (toUsd(num(tor?.valuation_cap)) ?? undefined)
              : undefined,
          discount_percent:
            instrument === FundingInstrument.CONVERTIBLE_FINANCING
              ? (num(tor?.discount_percent) ?? undefined)
              : undefined,
        };

        const savedCurrent = await roundRepo.save(roundRepo.create(currentCreate));
        await dealRepo.update(deal.id, { current_round_id: savedCurrent.id });
        this.logger.log(`verifyAndPersist: current round saved id=${savedCurrent.id} stage=${currentStageKey || 'unknown'}`);
      }

      // (5) Finalize deck state & persist JSON (source of truth kept)
      await deckRepo.update(deckId, {
        status: PitchDeckStatus.VERIFIED,
        parsed_data_json: parsed,
        error_message: undefined,
        uploaded_by: ({ id: userId } as any),
      });

      const refs = await dealReferrerTx.find({ where: { pitch_deck_id: deckId } });
      if (refs.length) {
        // [NEW] Backfill the deal_id for all referrers linked to this deck
        await dealReferrerTx.update({ pitch_deck_id: deckId }, { deal_id: deal.id });

        // update all rows for this deck to point at the new deal
        if (isFounder) {
          await dealReferrerTx
            .createQueryBuilder()
            .update(DealReferrer)
            .set({ deal_id: deal.id, founder_user_id: userId })
            .where('pitch_deck_id = :deckId', { deckId })
            .andWhere('(deal_id IS NULL OR deal_id <> :dealId)', { dealId: deal.id })
            .execute();
        }
      }

      this.logger.log(`verifyAndPersist: deck verified deck=${deckId}`);

      return {
        ok: true,
        deck_id: deckId,
        startup_id: savedStartup.id,
        deal_id: deal.id,
        hasReferrers: refs.length > 0,
        refInvestorIds: refs.map(r => r.investor_user_id),
      };
    });

    // (7) Outside the TX: if the deck came via referrers, assign the deal to those investors
    if (result.hasReferrers && result.refInvestorIds.length) {
      const uniqInvestorIds = Array.from(new Set(result.refInvestorIds));
      for (const investorUserId of uniqInvestorIds) {
        try {
          await this.investorDealService.assignDealToInvestor(
            result.deal_id,
            investorUserId,
            'investor_uploaded_or_invited',
          );
        } catch (e) {
          this.logger.warn(
            `assignDealToInvestor failed deal=${result.deal_id} investor=${investorUserId} err=${(e as any)?.message}`,
          );
        }
      }
    }

    setImmediate(() => {
      this.triggerStartupSummary(result.deck_id)
        .then(() => this.logger.log(`Startup summary triggered for deck ${result.deck_id}`))
        .catch(err => this.logger.warn(`[summary] trigger failed for deck ${result.deck_id}: ${err?.message}`));
    });

    await this.connectionsService.syncTeamConnections(result.deal_id);

    return result;
  }

  // PitchDeckService.ts (add this new method)
  async createDealRoomAndUpload(deckId: string, opts?: {
    writerEmails?: string[];
    readerEmails?: string[];
    commenterEmails?: string[];
    folderNames?: string[];
  }) {
    // Fetch deck + deal + startup
    console.log('createDealRoomAndUpload: deckId=', deckId, 'opts=', opts);
    const deck = await this.repo.findOne({ where: { id: deckId } });
    if (!deck) throw new NotFoundException('Pitch deck not found');
    if (!deck.file_url) throw new BadRequestException('Pitch deck file_url missing');

    const deal = await this.deals.findOne({
      where: { pitch_deck: { id: deckId } },
      relations: ['startup', 'pitch_deck'],
    });
    if (!deal) throw new BadRequestException('No Deal linked to this pitch deck');

    const startup = await this.startups.findOne({ where: { id: deal.startup_id } });
    if (!startup) throw new NotFoundException('Startup not found for deal');

    // If file_url is an HTTPS URL (GCS public/signed), download to a temp file so DealRoom can use a path
    let localFilePath: string;
    if (/^https?:\/\//i.test(deck.file_url || '')) {
      const tmpPath = join('/tmp', `${deck.id}${(deck.file_name && deck.file_name.includes('.')) ? deck.file_name.slice(deck.file_name.lastIndexOf('.')) : ''}` || '.pdf');
      const resp = await axios.get(deck.file_url!, { responseType: 'arraybuffer', timeout: 120_000 });
      await fs.writeFile(tmpPath, Buffer.from(resp.data));
      localFilePath = tmpPath;
    } else {
      // Backward compatibility (shouldn’t happen once you switch to GCS)
      const relativePath = (deck.file_url || '').replace(/^\/+/, '');
      localFilePath = join(process.cwd(), relativePath);
    }


    // Build clean display name (NO IDs)
    const safeName = (s: string) =>
      (s || 'Startup').replace(/[\/\\<>:"|?*\u0000-\u001F]/g, ' ').replace(/\s+/g, ' ').trim();
    const baseDisplay = `${safeName(startup.name || 'Startup')} - Pitch Deck`;
    const ext = (deck.file_name && /\.[a-z0-9]+$/i.test(deck.file_name))
      ? deck.file_name.slice(deck.file_name.lastIndexOf('.'))
      : '';
    const displayName = ext ? `${baseDisplay}${ext}` : baseDisplay;

    // Create folder named with deck id and upload the file
    const provision = await this.dealRoom.provisionDataroomAndUpload({
      startupId: startup.id,
      startupName: startup.name || 'Startup',
      deckId,
      localFilePath,
      displayName,
      writerEmails: opts?.writerEmails ?? [],
      readerEmails: opts?.readerEmails ?? [],
      commenterEmails: opts?.commenterEmails ?? [],
      folderNames: opts?.folderNames ?? []
    });

    // Store folder URL on startup (best-effort)
    await this.startups.update(startup.id, { our_dataroom_url: provision.folderUrl });

    return provision; // { folderId, folderUrl, fileId, fileUrl }
  }

  private async sendPendingFounderInvitesForDeck(deckId: string) {
    const deck = await this.repo.findOne({ where: { id: deckId } });
    if (!deck) {
      this.logger.warn(`sendPendingFounderInvitesForDeck: deck not found id=${deckId}`);
      return;
    }

    // Only send if we actually have parsed data
    if (!deck.parsed_data_json) {
      this.logger.warn(
        `sendPendingFounderInvitesForDeck: skipping, parsed_data_json is null for deck=${deckId}`,
      );
      return;
    }

    // Find DealReferrers that:
    //  - are linked to this deck
    //  - have NOT been claimed (no founder_user_id)
    //  - have NEVER had a token (invite_token_hash is null)
    const refs = await this.dealReferrer.find({
      where: {
        pitch_deck_id: deckId,
        founder_user_id: IsNull(),
        invite_token_hash: IsNull(),
      },
    });

    if (!refs.length) {
      this.logger.log(
        `sendPendingFounderInvitesForDeck: no pending invites for deck=${deckId}`,
      );
      return;
    }

    // Try to derive startup name and filename for nicer email content
    const raw = deck.parsed_data_json as any;
    const startupName =
      raw?.startup_info?.company_info?.startup_name?.value ||
      raw?.company_name ||
      'your startup';

    for (const ref of refs) {
      try {
        const token = crypto.randomBytes(24).toString('hex');
        const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
        const expiresAt = new Date(Date.now() + 1000 * 60 * 60 * 24 * 14);

        ref.invite_token_hash = tokenHash;
        ref.invite_token_expires_at = expiresAt;
        ref.invited_at = new Date();

        const appUrl = process.env.FRONTEND_URL;
        const signupUrl = `${appUrl}/signup?invite=${encodeURIComponent(
          token,
        )}&deck=${encodeURIComponent(deckId)}`;

        await this.mailer.sendFounderInvite({
          toEmail: ref.founder_email,
          founderFirstName: ref.founder_first_name || undefined,
          founderLastName: ref.founder_last_name || undefined,
          investorName: undefined, // you can pass through from ref if you store it
          startupName,
          deckFilename: deck.file_name || undefined,
          signupUrl,
        });

        ref.last_email_delivery_state = EmailDeliveryState.SENT;
        ref.last_email_event_at = new Date();
        await this.dealReferrer.save(ref);

        this.logger.log(
          `sendPendingFounderInvitesForDeck: invite sent deck=${deckId} ref=${ref.id} to=${this.maskEmail(
            ref.founder_email,
          )}`,
        );
      } catch (err) {
        // Mark as deferred so investor UI can see it failed
        ref.last_email_delivery_state = EmailDeliveryState.DEFERRED;
        ref.last_email_event_at = new Date();
        await this.dealReferrer.save(ref);

        this.logger.error(
          `sendPendingFounderInvitesForDeck: failed sending invite deck=${deckId} ref=${ref.id} err=${(err as any)?.message}`,
        );
      }
    }
  }

  async uploadLink(userId: string, dto: CreatePitchDeckLinkDto) {
    if (!dto?.url) throw new BadRequestException('url is required');
    if (!this.mlUrl) throw new BadRequestException('ML_API_URL not configured');
    if (!this.apiPublicUrl) throw new BadRequestException('API_PUBLIC_URL not configured');

    const uploader = await this.users.findOneByOrFail({ id: userId });

    // Same founder quota guard as file upload
    if (this.isFounderUser(uploader) && !uploader.roles?.includes(UserRole.ADMIN)) {
      const elig = await this.checkUploadEligibility(userId);
      if (!elig.eligible) {
        throw new ForbiddenException({
          code: 'FOUNDER_ALREADY_HAS_ACTIVE_DEAL',
          message: 'Only one founder deal can be active at a time. Please finish or update your existing deal/deck.',
          details: elig,
        });
      }
    }

    let deck = this.repo.create({
      uploaded_by: uploader,
      source_type: PitchSourceType.URL,
      file_type: PitchFileType.LINK,
      file_url: dto.url,
      status: PitchDeckStatus.PENDING,
    } as Partial<PitchDeck>);
    deck = await this.repo.save(deck);

    const STANDARD_MSG = 'Inaccessible file or unsupported format. Please enable file download or upload it directly';

    setImmediate(() => {
      this.downloadAndForward(deck.id, dto.url).catch((e) => {
        // Always persist the standardized message (don’t leak internal text)
        this.logger.error(`Link process failed for deck ${deck.id}: ${e?.message || e}`);
        this.repo.update(deck.id, {
          status: PitchDeckStatus.FAILED,
          error_message: STANDARD_MSG,
        }).catch(() => { });
      });
    });

    return { id: deck.id, status: deck.status, file_url: deck.file_url };
  }

  async findAll() {
    return this.repo.find({ order: { created_at: 'DESC' } });
  }

  async findOne(id: string) {
    return this.repo.findOneOrFail({ where: { id } });
  }

  async verifyOwnership(deckId: string, userId: string) {
    const deck = await this.repo.findOne({
      where: { id: deckId },
      relations: ['uploaded_by'],
    });
    if (!deck) throw new NotFoundException('Pitch deck not found');

    const requester = await this.users.findOne({ where: { id: userId } });
    const isAdmin = requester?.roles?.includes(UserRole.ADMIN);

    if (deck.uploaded_by?.id !== userId && !isAdmin) {
      throw new ForbiddenException('You do not have permission to modify this pitch deck');
    }
    return deck;
  }

  async remove(id: string, userId: string) {
    const deck = await this.verifyOwnership(id, userId);
    if (deck.status === PitchDeckStatus.VERIFIED) {
      throw new ForbiddenException('Cannot delete a verified pitch deck');
    }
    await this.repo.softDelete(id);
    return { deleted: true };
  }

  async updateDeck(id: string, userId: string, file: Express.Multer.File) {
    await this.verifyOwnership(id, userId);

    const ext = file.originalname.split('.').pop()?.toLowerCase();
    if (!['pdf', 'ppt', 'pptx'].includes(ext || '')) {
      throw new BadRequestException('Invalid file extension. Only PDF, PPT, and PPTX are allowed.');
    }

    // 1) Upload new file to GCS
    const { urlPath } = await this.persistFileToGcs(id, file.buffer, ext as any);

    // 2) Update deck record
    await this.repo.update(id, {
      file_name: file.originalname,
      file_url: urlPath,
      status: PitchDeckStatus.PENDING,
      error_message: undefined,
      parsed_data_json: undefined,
      full_text: undefined,
      processing_state: {
        stage: 'pending',
        percent: 0,
        heartbeat_at: new Date().toISOString(),
      },
    });

    // 3) Trigger ML (async)
    setImmediate(async () => {
      try {
        await this.submitToMlByUrl(id, urlPath, file.originalname);
      } catch (err) {
        this.logger.error(`submitToMlByUrl failed during update deck=${id}: ${(err as any)?.message}`);
        await this.repo.update(id, { status: PitchDeckStatus.FAILED, error_message: 'ML submit failed' });
      }
    });

    return { ok: true, id };
  }

  async createResumableUpdateSession(
    userId: string,
    deckId: string,
    filename: string,
    mime: string,
    sizeBytes: number
  ) {
    await this.verifyOwnership(deckId, userId);

    if (sizeBytes > this.MAX_BYTES) {
      throw new BadRequestException('File too large (max 100 MB)');
    }

    const fileType = this.detectFileType(filename, mime);
    if (!fileType) throw new BadRequestException('Unsupported file type');

    // Reset status and update metadata
    await this.repo.update(deckId, {
      file_type: fileType,
      file_name: filename,
      status: PitchDeckStatus.PENDING,
      error_message: undefined,
      parsed_data_json: undefined,
      full_text: undefined,
      processing_state: undefined,
    });

    const ext = fileType === PitchFileType.PDF ? 'pdf'
      : fileType === PitchFileType.PPT ? 'ppt' : 'pptx';

    const objectName = `${this.normalizedPrefix()}/${deckId}.${ext}`;

    if (!this.gcsBucket) {
      const localUrl = `${this.apiControllerBaseUrl}/pitch-deck/upload-local/${deckId}`;
      const publicUrl = `${this.apiPublicUrl}${process.env.FILE_STORAGE_URL_PREFIX || '/uploads'}/${objectName}`;
      await this.repo.update(deckId, { file_url: publicUrl });

      return {
        deckId,
        uploadUrl: localUrl,
        publicUrl,
      };
    }

    const file = this.storage.bucket(this.gcsBucket).file(objectName);
    const [resumableUrl] = await file.createResumableUpload({
      origin: process.env.FRONTEND_URL,
      metadata: {
        contentType: mime || 'application/pdf',
        metadata: { uploader_user_id: userId, is_update: 'true' },
      },
    });

    return {
      deckId,
      uploadUrl: resumableUrl,
      publicUrl: `https://storage.googleapis.com/${this.gcsBucket}/${objectName}`,
    };
  }

  // ========== ML Callback ==========
  async handleMlCallback(deckId: string, payload: MlCallbackDto, mlSecret: string) {
    if (!this.mlCallbackSecret) throw new ForbiddenException('ML callback secret not configured');
    if (mlSecret !== this.mlCallbackSecret) {
      this.logger.warn(`[Parse] [Parse:Callback] deck ${deckId} invalid or missing secret`);
      throw new ForbiddenException('Invalid ML callback secret');
    }

    this.logger.log(`[Parse] [Parse:Callback] deck ${deckId} applying result status=${payload?.status}`);
    await this.repo.update(deckId, {
      status: PitchDeckStatus.UNVERIFIED,
      parsed_data_json: payload.result ?? undefined,
      full_text: payload.full_text,
      error_message: undefined,
    });

    // 🔔 Now that parsing is done, send any pending invites for this deck
    try {
      await this.sendPendingFounderInvitesForDeck(deckId);
    } catch (err) {
      this.logger.warn(
        `[Parse] [Parse:Callback] deck ${deckId} sendPendingFounderInvites failed: ${(err as any)?.message}`,
      );
    }

    this.logger.log(`[Parse] [Parse:Callback] deck ${deckId} done updated=unverified`);
    return { ok: true, updated: 'unverified' };
  }

  // ========== Internals ==========
  private async downloadAndForward(deckId: string, rawUrl: string) {
    const STANDARD_MSG = 'Inaccessible file or unsupported format. Please enable file download or upload it directly';

    let out;
    try {
      out = await this.downloader.download(rawUrl, { maxMB: 150 });
    } catch (e) {
      // Normalize *all* downloader failures to the required message
      throw new BadRequestException(STANDARD_MSG);
    }

    const fileType =
      out.ext === 'pdf' ? PitchFileType.PDF :
        out.ext === 'ppt' ? PitchFileType.PPT :
          PitchFileType.PPTX;

    await this.repo.update(deckId, { file_name: out.filename, file_type: fileType });

    const { urlPath } = await this.persistFileToGcs(deckId, out.bytes, out.ext);
    await this.repo.update(deckId, { file_url: urlPath });

    await this.submitToMlByUrl(deckId, urlPath, out.filename);

  }

  private async submitToMlByUrl(deckId: string, fileUrl: string, filename?: string) {
    const form = new NodeFormData();

    // 🔁 URL-based upload (no bytes)
    form.append('file_url', fileUrl);

    // identifiers + callbacks
    form.append('deck_id', String(deckId));
    form.append('callback_url', `${this.apiControllerBaseUrl}/pitch-deck/ml-callback/${deckId}`);
    form.append('progress_url', `${this.apiControllerBaseUrl}/pitch-deck/ml-progress/${deckId}`);
    form.append('callback_url', `${this.apiInternalBaseUrl}/pitch-deck/ml-callback/${deckId}`);
    form.append('progress_url', `${this.apiInternalBaseUrl}/pitch-deck/ml-progress/${deckId}`);
    form.append('callback_secret', this.mlCallbackSecret || '');

    // context
    const sectorsContext = await this.getSectorsContext();
    form.append('sectors_context', sectorsContext);

    // optional hints to speed up ML (use the names FastAPI expects)
    const existing = await this.repo.findOne({ where: { id: deckId } });
    if (existing?.full_text) form.append('full_text', existing.full_text);
    if (existing?.parsed_data_json) {
      form.append('parsed_json_in', JSON.stringify(existing.parsed_data_json));
    }

    // (optional) pass original filename as a hint (not required by API)
    if (filename) form.append('original_filename', filename);

    const url = `${this.mlUrl}/process-pitch-deck`;

    try {
      const res = await axios.post(url, form, {
        headers: form.getHeaders(),
        // keep the ACK quick & resilient; callback is the source of truth
        httpAgent: new (require('http').Agent)({ keepAlive: true }),
        httpsAgent: new (require('https').Agent)({ keepAlive: true }),
        maxBodyLength: Infinity,
        maxContentLength: Infinity,
        timeout: 20_000,                // allow ML cold start; work continues async via callback
        validateStatus: () => true,     // we'll inspect status ourselves
      });

      if (res.status >= 400 && res.status < 500) {
        await this.repo.update(deckId, {
          status: PitchDeckStatus.FAILED,
          error_message: `ML rejected URL (${res.status})`,
        });
        this.logger.error(`[Parse] [Parse:Submit] deck ${deckId} ML rejected status=${res.status}`);
      } else {
        this.logger.log(`[Parse] [Parse:Submit] deck ${deckId} accepted by ML status=${res.status}`);
      }
    } catch (err: any) {
      if (err?.code === 'ECONNABORTED') {
        this.logger.warn(`[Parse] [Parse:Submit] deck ${deckId} ack timed out; keeping PENDING`);
        return;
      }
      this.logger.error(`[Parse] [Parse:Submit] deck ${deckId} failed: ${err?.message}`);
      // Do NOT set FAILED on transport errors; polling + callbacks may still succeed
    }
  }



  private detectFileType(originalName?: string, mime?: string): PitchFileType | null {
    const lower = (originalName || '').toLowerCase();
    const ext = lower.split('.').pop() || '';
    if (ext === 'pdf') return PitchFileType.PDF;
    if (ext === 'ppt') return PitchFileType.PPT;
    if (ext === 'pptx') return PitchFileType.PPTX;

    if (mime && ALLOWED_MIME.has(mime)) {
      if (mime.includes('pdf')) return PitchFileType.PDF;
      if (mime.includes('presentation')) return PitchFileType.PPTX;
      if (mime.includes('powerpoint')) return PitchFileType.PPT;
    }
    return null;
  }

  async triggerDealScoring(deckId: string, userId: string) {
    if (!this.ML_SCORING_ENABLED) {
      throw new BadRequestException(
        'On-demand AI scoring is disabled. AI scores are imported solely from the scoring sheet.',
      );
    }
    if (!this.mlUrl) throw new BadRequestException('ML_API_URL not configured');
    if (!this.apiPublicUrl) throw new BadRequestException('API_PUBLIC_URL not configured');

    const deck = await this.repo.findOne({ where: { id: deckId }, relations: ['deal'] });
    if (!deck) throw new NotFoundException('Pitch deck not found');
    if (!deck.full_text || !deck.parsed_data_json) {
      throw new BadRequestException('Pitch deck must have full_text and parsed_data_json before scoring');
    }

    // Look up the deal linked to this deck
    const deal = await this.deals.findOne({ where: { pitch_deck: { id: deckId } }, relations: ['pitch_deck'] });
    if (!deal) throw new BadRequestException('No Deal linked to this pitch deck');

    // Create DealScore (pending)
    const scoreRow = this.dealScores.create({
      deal_id: deal.id,
      origin: 'ai',
      status: 'pending',
      overall_score: null,
      created_by: null,
    } as DeepPartial<DealScore>);
    const savedScore = await this.dealScores.save(scoreRow);

    // Fire-and-forget to ML (async)
    this.submitDealScoringToMl(savedScore.id, deckId, deck.full_text, deck.parsed_data_json)
      .catch(err => {
        this.logger.error(`submitDealScoringToMl failed scoreId=${savedScore.id}: ${err?.message}`);
        // mark failed if ML hard rejects
        this.dealScores.update(savedScore.id, { status: 'failed' }).catch(() => { });
      });

    return { score_id: savedScore.id, status: 'pending' };
  }

  /** Internal: submit scoring job to ML endpoint with callback */
  private async submitDealScoringToMl(scoreId: string, deckId: string, fullText: string, verifiedJson: any) {
    const url = `${this.mlUrl}/score-deal-async`;

    const payload = {
      score_id: scoreId,
      deck_id: deckId,
      full_text: fullText,
      verified_json: verifiedJson,
      callback_url: `${this.apiInternalBaseUrl}/pitch-deck/ml-score-callback/${scoreId}`,
      callback_secret: this.mlCallbackSecret || '',
    };

    try {
      const res = await axios.post(url, payload, {
        timeout: 20_000,
        validateStatus: () => true,
      });

      if (res.status >= 400 && res.status < 500) {
        await this.dealScores.update(scoreId, { status: 'failed' });
        this.logger.error(`ML rejected scoring job scoreId=${scoreId} status=${res.status}`);
        throw new BadRequestException(`ML rejected scoring job (${res.status})`);
      } else {
        // Mark processing on accept
        await this.dealScores.update(scoreId, { status: 'processing' });
        this.logger.log(`ML accepted scoring job scoreId=${scoreId} status=${res.status}`);
      }
    } catch (err: any) {
      // Keep as pending/processing; the callback may still arrive
      this.logger.warn(`ML scoring submit error scoreId=${scoreId}: ${err?.message}`);
    }
  }

  /** Public callback endpoint handler for ML scoring */
  async handleDealScoringCallback(scoreId: string, payload: any, mlSecret: string) {
    if (!this.ML_SCORING_ENABLED) {
      this.logger.warn(`Ignoring ML score callback scoreId=${scoreId}: on-demand ML scoring is disabled`);
      return { ok: true, ignored: true };
    }
    if (!this.mlCallbackSecret) throw new ForbiddenException('ML callback secret not configured');
    if (mlSecret !== this.mlCallbackSecret) throw new ForbiddenException('Invalid ML callback secret');

    const scoreRow = await this.dealScores.findOne({ where: { id: scoreId } });
    if (!scoreRow) throw new NotFoundException('DealScore not found');

    if (payload?.status === 'failed') {
      await this.dealScores.update(scoreId, { status: 'failed' });
      return { ok: true, updated: 'failed' };
    }

    const result = payload?.result;
    if (!result) {
      await this.dealScores.update(scoreId, { status: 'failed' });
      return { ok: false, updated: 'failed', reason: 'Missing result' };
    }

    // Expected ML result shape:
    // { qa_results: { answers: {...} }, scoring: { categories: [{category_key, category_label, score, reason}, ...] }, overall: { score, comment } }
    const answersByCategory = result?.qa_results?.answers || {};
    const catScores = Array.isArray(result?.scoring?.categories) ? result.scoring.categories : [];

    // Persist atomically
    await this.dealScores.manager.transaction(async (mgr) => {
      const dsRepo = mgr.getRepository(DealScore);
      const dsiRepo = mgr.getRepository(DealScoreItem);

      // Clear any previous items for this score (idempotency)
      await dsiRepo.delete({ deal_score_id: scoreId });

      const items: DeepPartial<DealScoreItem>[] = catScores.map((c: any) => ({
        deal_score_id: scoreId,
        category_key: String(c.category_key),
        category_label: String(c.category_label),
        score: Number.isFinite(c.score) ? Number(c.score) : 0,
        reason: c.reason ?? null,
        answers: answersByCategory?.[c.category_key] ?? null,
      }));

      if (items.length) {
        await dsiRepo.save(items.map((x) => dsiRepo.create(x)));
      }

      const deal = await mgr.getRepository(Deal).findOne({
        where: { id: scoreRow.deal_id },
        relations: ['startup', 'current_round'],
      });
      const completeness = deal ? this.dealService.calculateCompleteness(deal) : 0;
      const baseScore = (result?.overall && Number.isFinite(result.overall.score))
        ? Number(result.overall.score)
        : 0;
      const boost = Math.round(completeness * 0.1);
      const overallScore = Math.min(100, baseScore + boost);

      await dsRepo.update(scoreId, {
        status: 'completed',
        base_score: baseScore,
        completeness_score: completeness,
        overall_score: overallScore,
      });
    });


    // [NEW] Trigger Email 6: Scoring Update (if delta >= 5)
    // 1. Get new score
    const newScore = (result?.overall && Number.isFinite(result.overall.score)) ? Number(result.overall.score) : null;
    
    // 2. Get previous completed AI score (excluding current one)
    if (newScore !== null) {
        // Safe fetch: get top 2 most recent. One is current, other is previous.
       const lastTwo = await this.dealScores.find({
          where: { 
             deal_id: scoreRow.deal_id, 
             origin: 'ai', 
             status: 'completed',
          },
          order: { created_at: 'DESC' },
          take: 2
       });
       
       const prev = lastTwo.find(s => s.id !== scoreId);

       if (prev && prev.overall_score !== null) {
           const delta = Math.abs(newScore - prev.overall_score);
           if (delta >= 5) { // Threshold from user requirement
               // Send Email
               const deal = await this.deals.findOne({ 
                  where: { id: scoreRow.deal_id },
                  relations: ['startup', 'startup.founder_user']
               });
               if (deal?.startup?.founder_user?.email) {
                   const fName = deal.startup.founder_user.first_name || 'Founder';
                   await this.mailer.sendScoringUpdate(
                      deal.startup.founder_user.email,
                      fName,
                      prev.overall_score,
                      newScore,
                      deal.id
                   ).catch(e => this.logger.error(`Failed to send scoring update email: ${e.message}`));
               }
           }
       }
    }

    return { ok: true, updated: 'completed' };
  }

  /**
   * Fires an async summarize job to MLN. No DB staging row is needed here;
   * we simply update company_summary when ML callback arrives.
   */
  async triggerStartupSummary(deckId: string, userId?: string) {
    if (!this.mlUrl) throw new BadRequestException('ML_API_URL not configured');
    if (!this.apiPublicUrl) throw new BadRequestException('API_PUBLIC_URL not configured');

    const deck = await this.repo.findOne({ where: { id: deckId } });
    if (!deck) throw new NotFoundException('Startup not found');


    const fullText = (deck as any).full_text;
    const verifiedData = (deck as any).parsed_data_json;

    if (!fullText || !verifiedData) {
      throw new BadRequestException('Startup must have full_text and verified_json before summarizing');
    }

    await this.submitStartupSummaryToMl(deck.id, fullText, verifiedData);
    return { deck_id: deck.id, status: 'pending' };
  }

  /** Internal: submit summarize job to ML endpoint with callback */
  private async submitStartupSummaryToMl(deckId: string, fullText: string, verifiedJson: any) {
    const url = `${this.mlUrl}/summarize-startup-async`;
    const payload = {
      deck_id: deckId,
      full_text: fullText,
      verified_json: verifiedJson,
      callback_url: `${this.apiControllerBaseUrl}/pitch-deck/ml-summary-callback/${deckId}`,
      callback_secret: this.mlCallbackSecret,
    };

    try {
      const res = await axios.post(url, payload, {
        timeout: 20_000,
        validateStatus: () => true,
      });

      if (res.status >= 400 && res.status < 500) {
        throw new BadRequestException(`ML rejected summary job (${res.status})`);
      }
      // else: accepted/202 – nothing more to do; callback will finalize.
    } catch (err: any) {
      // Fire-and-forget pattern: even if this throws, ML may still process later.
      // We do not update DB yet; only on callback.
      // You may log if you keep a logger here.
    }
  }

  private async findDealsForFounder({ userId, email }: { userId?: string; email?: string }) {
    const qb = this.deals
      .createQueryBuilder('d')
      .leftJoinAndSelect('d.startup', 's')
      .leftJoin('d.deal_referrers', 'dr');

    let userEmail = email?.toLowerCase();

    if (userId && !userEmail) {
      const user = await this.users.findOne({ where: { id: userId }, select: ['email'] });
      userEmail = user?.email?.toLowerCase();
    }

    if (userId || userEmail) {
      qb.andWhere(new Brackets(sub => {
        if (userId) {
          sub.where('s.founder_user_id = :userId', { userId })
             .orWhere('dr.founder_user_id = :userId', { userId });
        }
        
        if (userEmail) {
          const emailParams = { email: userEmail };
          sub.orWhere('LOWER(dr.founder_email) = :email', emailParams)
             .orWhere('EXISTS (SELECT 1 FROM startup_contacts sc WHERE sc.startup_id = s.id AND sc.founder = TRUE AND LOWER(sc.email) = :email)', emailParams);
        }
      }));
    }

    return qb.getMany();
  }

  async founderHasAnyDealByUserId(userId: string) {
    const rows = await this.findDealsForFounder({ userId });
    return { hasAny: rows.length > 0, rows };
  }
  private async founderHasAnyDealByEmail(email: string) {
    const rows = await this.findDealsForFounder({ email });
    return { hasAny: rows.length > 0, rows };
  }

  //  find pending invites (no Deal created yet)
  private async findPendingInvitesForFounder(params: { userId: string; email: string }) {
    const email = (params.email || '').trim().toLowerCase();

    // "Pending invite" definition:
    //  - dr.deal_id IS NULL  (not yet converted into a Deal)
    //  - AND (dr.founder_user_id = :userId OR LOWER(dr.founder_email) = :email)
    // Optionally ignore expired tokens; keep them if you want to block until expiry:
    //  - AND (dr.invite_token_expires_at IS NULL OR dr.invite_token_expires_at > NOW())
    const qb = this.dealReferrer
      .createQueryBuilder('dr')
      .leftJoinAndSelect('dr.pitch_deck', 'deck')
      .where('dr.deal_id IS NULL')
      .andWhere(
        '(dr.founder_user_id = :userId OR LOWER(dr.founder_email) = :email)',
        { userId: params.userId, email },
      );
    return qb.getMany();
  }

  //  single source of truth for the endpoint
  async checkUploadEligibility(userId: string) {
    if (!userId) throw new NotFoundException('Missing user id');

    // Get email from DB to avoid trusting the request payload
    const user = await this.users.findOne({
      where: { id: userId },
      select: ['id', 'email', 'roles'],
    });
    if (!user) throw new NotFoundException('User not found');

    const isAdmin = user?.roles?.includes(UserRole.ADMIN);

    // Deals where this founder is linked (via startup / referrer / contacts)
    const [founderDeals, unverifiedDecks] = await Promise.all([
      this.findDealsForFounder({ userId: user.id }),
      this.getUnverifiedForFounder(user.id),
    ]);

    // Only count deals that actually have a pitch deck attached
    const dealsWithDeck = founderDeals.filter(d => !!(d as any).pitch_deck_id || !!(d as any).pitch_deck).length;
    const hasDealWithDeck = dealsWithDeck > 0;

    // Unverified/pending decks that will show under Deals Pending Verification
    const pendingDeckCount = unverifiedDecks.length;
    const hasPendingDeck = pendingDeckCount > 0;

    // Strict rule: founders are eligible to upload a new deck only if:
    //  - they do NOT already have a deal with a pitch deck
    //  - and they do NOT have any unverified/pending decks
    // Admins bypass this rule.
    const eligible = isAdmin || (!hasDealWithDeck && !hasPendingDeck);

    // Return a structured response front-end can message on
    return {
      eligible,
      hasDealWithDeck,
      hasPendingDeck,
      counts: {
        deals_with_deck: dealsWithDeck,
        pending_decks: pendingDeckCount,
      },

      // Helpful reason(s) for UI copy
      reasons: !eligible
        ? [
          ...(hasDealWithDeck ? ['Founder already has an active deal with a pitch deck.'] : []),
          ...(hasPendingDeck
            ? ['Founder already has a deck pending verification.']
            : []),
        ]
        : [],
    };
  }

  /** Public callback endpoint handler for ML summary */
  async handleStartupSummaryCallback(deckId: string, payload: any, mlSecret: string) {
    if (!this.mlCallbackSecret) throw new ForbiddenException('ML callback secret not configured');
    if (mlSecret !== this.mlCallbackSecret) throw new ForbiddenException('Invalid ML callback secret');

    const deal = await this.deals.findOne({
      where: { pitch_deck_id: deckId },
      relations: ['startup'],
    });
    if (!deal) throw new NotFoundException('Deal not found for this pitch deck');

    const startupId = deal.startup_id || deal.startup?.id;
    if (!startupId) throw new NotFoundException('Startup not linked to this deal');

    // Honor explicit failed status
    if (payload?.status === 'failed') {
      return { ok: true, updated: 'failed' };
    }

    // 🔒 STRICT: only accept { result: { summary: {...} } }
    const summaryObj = payload?.result?.summary;
    if (!summaryObj || typeof summaryObj !== 'object') {
      return { ok: false, updated: 'ignored', reason: 'Missing result.summary' };
    }

    const clean: StartupSummary = {
      business: summaryObj.business ?? null,
      unit_economics: summaryObj.unit_economics ?? null,
      market: summaryObj.market ?? null,
      traction: summaryObj.traction ?? null,
      defensibility: summaryObj.defensibility ?? null,
      team: summaryObj.team ?? null,
      signals: summaryObj.signals ?? null,
    };

    await this.startups.update(startupId, { company_summary: clean });

    // Echo EXACTLY "result: result"
    // (so callers can see what we persisted, and it matches your desired contract)
    return {
      ok: true,
      updated: 'completed',
      startupId,
      result: { summary: clean }, // <- result: result
    };
  }

  // Helper to coerce a status string to your enum
  private toDeckStatus(s?: string): PitchDeckStatus | undefined {
    if (!s) return undefined;
    const map: Record<string, PitchDeckStatus> = {
      pending: PitchDeckStatus.PENDING,
      processing: PitchDeckStatus.PENDING,      // or create a PROCESSING enum later
      unverified: PitchDeckStatus.UNVERIFIED,
      failed: PitchDeckStatus.FAILED,
      verified: PitchDeckStatus.VERIFIED,
    };
    return map[s.toLowerCase()];
  }

  async handleMlProgressUpdate(deckId: string, payload: MlProgressDto, mlSecret: string) {
    if (!this.mlCallbackSecret) throw new ForbiddenException('ML progress secret not configured');
    if (mlSecret !== this.mlCallbackSecret) {
      this.logger.warn(`[Parse] [Parse:Progress] deck ${deckId} invalid or missing secret`);
      throw new ForbiddenException('Invalid ML secret');
    }

    const deck = await this.repo.findOne({ where: { id: deckId } });
    if (!deck) throw new NotFoundException('Pitch deck not found');

    // Build processing_state (single JSONB) – heartbeat always updates
    const nextState = {
      ...(deck.processing_state || {}),
      percent: typeof payload.percent === 'number'
        ? Math.max(0, Math.min(100, payload.percent))
        : (deck.processing_state?.percent ?? undefined),
      stage: payload.stage ?? deck.processing_state?.stage ?? undefined,
      heartbeat_at: new Date().toISOString(),
      meta: payload.meta
        ? { ...(deck.processing_state?.meta || {}), ...payload.meta }
        : (deck.processing_state?.meta ?? undefined),
    };

    // full_text: append or replace if provided
    let nextFullText = deck.full_text ?? null;
    if (typeof payload.full_text === 'string') {
      const strategy = payload.full_text_strategy || 'replace';
      nextFullText =
        strategy === 'append'
          ? ((deck.full_text || '') + payload.full_text)
          : payload.full_text;
    }

    // parsed_data_json: merge (deep) or replace if provided
    let nextJson: any = deck.parsed_data_json ?? null;
    if (payload.parsed_data_json) {
      // Final "done" payload is full result; use replace to avoid deep-merge on large object
      const strategy =
        payload.stage === 'done' ? 'replace' : (payload.json_strategy || 'merge');
      nextJson = strategy === 'replace'
        ? payload.parsed_data_json
        : merge({}, deck.parsed_data_json || {}, payload.parsed_data_json);
    }

    // Optional status nudge
    const maybeStatus = this.toDeckStatus(payload.status);

    if (payload.stage === 'done' || payload.percent === 100) {
      this.logger.log(`[Parse] [Parse:Progress] deck ${deckId} stage=${payload.stage} percent=${payload.percent} persisted`);
    }

    // Persist atomically
    await this.repo.update(deckId, {
      ...(maybeStatus ? { status: maybeStatus } : {}),
      processing_state: nextState,
      ...(nextFullText !== null ? { full_text: nextFullText } : {}),
      ...(nextJson !== null ? { parsed_data_json: nextJson } : {}),
      error_message: payload.status === 'failed' ? (deck.error_message || 'Processing failed') : deck.error_message,
    });

    return { ok: true, deck_id: deckId, processing_state: nextState };
  }
} 
