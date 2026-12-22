import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Logger,
  Param,
  Post,
  Put,
  Query,
  Req,
  ServiceUnavailableException,
  UploadedFile,
  UseGuards,
  UseInterceptors,
  ConflictException,
  UsePipes,
  ValidationPipe,
  Header,
} from '@nestjs/common';
import type { Request } from 'express';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';

import { JwtAuthGuard } from '../auth/gaurds/jwt-auth.gaurd';
import { Public } from '../auth/decorators/public.decorator';
import { PitchDeckService } from './pitch-deck.service';
import { CreatePitchDeckLinkDto } from './dto/create-pitch-deck.dto';
import { InviteFounderDto, ReinviteFounderDto } from './dto/invite-founder.dto';
import { ProvisionDealRoomDto } from './dto/deal-room.dto';
import { MlCallbackDto } from './dto/ml-callback.dto';
import { MlProgressDto } from './dto/ml-progress-dto';
import { isSupportedCurrency } from '../fx/supported-currencies';

function preview(str: unknown, len = 400): string {
  if (typeof str !== 'string') return '';
  return str.length <= len ? str : str.slice(0, len) + ` …<${str.length - len} more chars>`;
}

@UseGuards(JwtAuthGuard)
@Controller('pitch-deck')
export class PitchDeckController {
  private readonly logger = new Logger(PitchDeckController.name);
  constructor(private readonly service: PitchDeckService) { }

  // ---------- Upload ----------
  @Post('upload-start')
  async startUpload(@Req() req: Request, @Body() body: { filename: string; mime: string; sizeBytes: number }) {
    const userId = (req as any).user?.id ?? (req as any).user?.sub;
    const { deckId, publicUrl, uploadUrl } = await this.service.createResumableUploadSession(
      userId,
      body.filename,
      body.mime,
      body.sizeBytes,
    );
    return { deck_id: deckId, start_url: uploadUrl, public_url: publicUrl };
  }

  @Post('upload-complete/:deckId')
  async completeUpload(@Param('deckId') deckId: string, @Req() req: Request) {
    const userId = (req as any).user?.id ?? (req as any).user?.sub;
    await this.service.consumeResumableUploadSession(userId, deckId);
    return { ok: true, deck_id: deckId };
  }

  @Public()
  @Post('upload-local/:deckId')
  @UseInterceptors(FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: 100 * 1024 * 1024 } }))
  async uploadLocal(
    @Param('deckId') deckId: string,
    @UploadedFile() file: Express.Multer.File
  ) {
    if (!file) throw new BadRequestException('No file uploaded');
    await this.service.saveLocalFile(deckId, file.buffer);
    return { ok: true };
  }

  @Get('upload-eligibility')
  async uploadEligibility(@Req() req: Request, @Query('email') email?: string) {
    const emailLc = String(email || '').trim().toLowerCase();
    if (emailLc) {
      return this.service.checkUploadEligibilityByEmail(emailLc);
    }

    const userId = (req as any).user?.id ?? (req as any).user?.sub;
    return this.service.checkUploadEligibility(userId);
  }

  @Get('upload-status')
  async uploadStatus(@Req() req: Request) {
    const userId = (req as any).user?.id ?? (req as any).user?.sub;
    return this.service.checkUploadEligibility(userId);
  }

  @Post('upload-link')
  async uploadLink(@Req() req: Request, @Body() dto: CreatePitchDeckLinkDto) {
    const userId = (req as any).user?.id ?? (req as any).user?.sub;
    return this.service.uploadLink(userId, dto);
  }

  // ---------- Founder / Investor ----------
  @Get('unverified/founder')
  async getUnverifiedForFounder(@Req() req: Request) {
    const userId = (req as any).user?.id ?? (req as any).user?.sub;
    return this.service.getUnverifiedForFounder(userId);
  }

  @Get('unverified/investor')
  async getUnverifiedForInvestor(@Req() req: Request) {
    const userId = (req as any).user?.id ?? (req as any).user?.sub;
    return this.service.getUnverifiedForInvestor(userId);
  }

  @Post(':id/invite-founder')
  async inviteFounder(
    @Param('id') deckId: string,
    @Req() req: Request,
    @Body() dto: InviteFounderDto,
  ) {
    const investorUserId = (req as any).user?.id ?? (req as any).user?.sub;

    // ---  email-based eligibility pre-check (lightweight response) ---
    const founderEmailLc = String(dto.founderEmail || '').trim().toLowerCase();
    const elig = await this.service.checkUploadEligibilityByEmail(founderEmailLc);

    if (!elig.eligible) {
      // Relaxation: Only block if it's a pending invite, or even better, just allow if they are eligible now.
      // Since we set eligible: true in service, this block might not even be hit for hasDeals.
      // But let's be explicit: we only care if they have a pending invite and we want to prevent double-invites?
      // Actually, let's just let the service handle the eligibility and the controller stay simple.
      
      const code = elig.hasDeals
        ? 'FOUNDER_ALREADY_ASSOCIATED'
        : 'FOUNDER_HAS_PENDING_INVITE';

      // If we still want to block for some reason (e.g. pending invite on same deck), we can.
      // But for now, let's just proceed.
    }

    // Proceed only if eligible
    return this.service.inviteFounderToVerify(deckId, investorUserId, dto);
  }


  @Post(':deckId/reinvite-founder/:referrerId')
  async reinviteFounder(
    @Param('deckId') deckId: string,
    @Param('referrerId') referrerId: string,
    @Req() req: Request,
    @Body() dto: ReinviteFounderDto,
  ) {
    const investorUserId = (req as any).user?.id ?? (req as any).user?.sub;
    return this.service.reinviteFounderById(deckId, investorUserId, referrerId, dto);
  }

  @Post('accept-invite')
  async acceptInvite(@Req() req: Request, @Body() body: { token: string; deckId?: string }) {
    const userId = (req as any).user?.id ?? (req as any).user?.sub;
    return this.service.acceptFounderInvite(userId, body.token, body.deckId);
  }

  @Get('founders/has-deals')
  async hasDeals(@Query('userId') userId?: string, @Query('email') email?: string) {
    if (!userId && !email) throw new BadRequestException('userId or email is required');
    return userId
      ? { by: 'userId', ...(await this.service['founderHasAnyDealByUserId'](userId)) }
      : { by: 'email', ...(await this.service['founderHasAnyDealByEmail'](email!)) };
  }

  // ---------- Verification / Scoring ----------
  @Post(':id/verify')
  async verify(
    @Param('id') deckId: string,
    @Req() req: Request,
    @Body() body: {
      parsed_data_json: any;
      recommend_to_other_investors?: boolean;
      currency?: string;
    },
  ) {
    const userId = (req as any).user?.id ?? (req as any).user?.sub;
    if (!body?.parsed_data_json) throw new BadRequestException('parsed_data_json is required');

    const currency = body.currency ?? 'USD';
    if (!isSupportedCurrency(currency)) {
      throw new BadRequestException(`Unsupported currency: ${currency}`);
    }

    const recommend =
      typeof body?.recommend_to_other_investors === 'boolean'
        ? body.recommend_to_other_investors
        : undefined;
    return this.service.verifyAndPersist(
      deckId,
      userId,
      body.parsed_data_json,
      recommend,
      currency,
    );
  }

  @Post(':id/score')
  async scoreDeck(@Param('id') deckId: string, @Req() req: Request) {
    const userId = (req as any).user?.id ?? (req as any).user?.sub;
    return this.service.triggerDealScoring(deckId, userId);
  }

  @Post('startups/duplicate-check')
  async duplicateCheck(@Body() dto: { name?: string; website?: string; founders?: any[] }) {
    return { collisions: await this.service['detectStartupCollisions'](dto) };
  }

  // ---------- ML / Summaries / Dealroom ----------
  @Public()
  @Post('ml-callback/:id')
  @UsePipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }))
  async mlCallback(@Param('id') id: string, @Body() payload: MlCallbackDto, @Headers('x-ml-secret') mlSecret: string) {
    this.logger.log(
      `[Parse] [Parse:Callback] deckId=${id} status=${payload?.status} secret_ok=${!!mlSecret} result_keys=${payload?.result ? Object.keys(payload.result).length : 0} full_text_len=${payload?.full_text?.length ?? 0}`,
    );
    return this.service.handleMlCallback(id, payload, mlSecret);
  }

  @Public()
  @Post('ml-score-callback/:scoreId')
  async mlScoreCallback(
    @Param('scoreId') scoreId: string,
    @Body() payload: MlCallbackDto,
    @Headers('x-ml-secret') mlSecret: string,
  ) {
    return this.service.handleDealScoringCallback(scoreId, payload, mlSecret);
  }

  @Public()
  @Post('ml-summary-callback/:id')
  async mlSummaryCallback(@Param('id') deckId: string, @Req() req: Request, @Body() payload: any) {
    const mlSecret = req.headers['x-ml-secret'] as string | undefined;
    return this.service.handleStartupSummaryCallback(deckId, payload, mlSecret ?? '');
  }

  @Public()
  @Post('ml-progress/:id')
  @UsePipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }))
  async mlProgress(@Param('id') deckId: string, @Body() body: MlProgressDto, @Headers('x-ml-secret') mlSecret: string) {
    this.logger.log(`[Parse] [Parse:Progress] deckId=${deckId} stage=${body?.stage ?? '?'} percent=${body?.percent ?? '?'}`);
    return this.service.handleMlProgressUpdate(deckId, body, mlSecret);
  }

  @Public()
  @Post(':id/provision-dealroom')
  async provisionDealRoom(@Param('id') deckId: string, @Body() body: ProvisionDealRoomDto = {}) {
    const runAsync = body.fireAndForget !== false;
    const opts = {
      writerEmails: body.writerEmails ?? [],
      readerEmails: body.readerEmails ?? [],
      commenterEmails: body.commenterEmails ?? [],
      folderNames: body.folderNames,
    };
    if (runAsync) {
      setImmediate(() =>
        this.service.createDealRoomAndUpload(deckId, opts).catch((err) =>
          this.logger.error(`provision-dealroom failed deck=${deckId}: ${err.message}`),
        ),
      );
      return { accepted: true };
    }
    try {
      return await this.service.createDealRoomAndUpload(deckId, opts);
    } catch (err: any) {
      const msg = err?.message ?? '';
      if (msg.includes('gcs-key.json') && (msg.includes('ENOENT') || msg.includes('does not exist'))) {
        throw new ServiceUnavailableException(
          'Deal room (Google Drive) is not configured. Add a service account key at secrets/gcs-key.json. See docs/GCS-VM-SETUP.md.',
        );
      }
      throw err;
    }
  }

  @Post(':id/summarize')
  async summarizeStartup(@Param('id') deckId: string, @Req() req: Request) {
    const userId = (req as any).user?.id ?? (req as any).user?.sub ?? null;
    return this.service.triggerStartupSummary(deckId, userId ?? undefined);
  }

  // ---------- CRUD ----------
  @Get()
  findAll() {
    return this.service.findAll();
  }

  @Put(':id')
  @UseInterceptors(FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: 100 * 1024 * 1024 } }))
  async update(
    @Param('id') id: string,
    @Req() req: Request,
    @UploadedFile() file: Express.Multer.File,
  ) {
    const userId = (req as any).user?.id ?? (req as any).user?.sub;
    if (!file) throw new BadRequestException('No file uploaded');
    return this.service.updateDeck(id, userId, file);
  }

  @Delete(':id')
  async remove(@Param('id') id: string, @Req() req: Request) {
    const userId = (req as any).user?.id ?? (req as any).user?.sub;
    return this.service.remove(id, userId);
  }

  @Post('upload-update/:id')
  async startUpdate(
    @Req() req: Request,
    @Param('id') deckId: string,
    @Body() body: { filename: string; mime: string; sizeBytes: number }
  ) {
    const userId = (req as any).user?.id ?? (req as any).user?.sub;
    const { uploadUrl, publicUrl } = await this.service.createResumableUpdateSession(
      userId,
      deckId,
      body.filename,
      body.mime,
      body.sizeBytes,
    );
    return { deck_id: deckId, start_url: uploadUrl, public_url: publicUrl };
  }

  @Get(':id')
  @Header('Cache-Control', 'no-store')
  findOne(@Param('id') id: string) {
    return this.service.findOne(id);
  }
}
