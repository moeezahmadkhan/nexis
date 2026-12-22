import { Controller, Get, Post, Patch, Param, Put, Delete, Req, Body, Query, BadRequestException, NotFoundException, UsePipes, ValidationPipe, UseGuards } from '@nestjs/common';
import { DealService } from './deal.service';
import { DealListItemDto, DealListItemWithMyFieldsDto } from './dto/deal-list-item.dto';
import { DealDetailDto } from './dto/deal-detail.dto';
import { UpdateDealDto } from './dto/update-deal.dto';
import { SubmitInvestorScoreDto } from './dto/investor-score.dto';
import { JwtAuthGuard } from '../auth/gaurds/jwt-auth.gaurd';
import { InviteViewerDto } from './dto/invite-viewer.dto';
import { RequestAccessDto } from './dto/request-access.dto';
import { Public } from '../auth/decorators/public.decorator';
import { JwtOptionalAuthGuard } from '../auth/gaurds/jwt-optional.gaurd';
import { DealRoomService } from '../drive_dealroom/deal-room.service';

export type DealScoreStatus = 'pending' | 'processing' | 'completed' | 'failed';
export type DealScoreStatusWithNone = 'none' | DealScoreStatus;

export class ScoreStatusDto {
  status!: DealScoreStatusWithNone;
}

@UseGuards(JwtAuthGuard)
@Controller('deal')
export class DealController {
  constructor(private readonly dealService: DealService,
    private readonly dealRoomService: DealRoomService,
  ) { }

  @Get()
  async findAll(@Req() req: any): Promise<DealListItemDto[]> {
    const userId = req.user?.id;
    if (!userId) {
      return [];
    }
    return this.dealService.findAllBasicByUser(userId);
  }

  @Get('all')
  async findAllForMe(@Req() req: any): Promise<DealListItemWithMyFieldsDto[]> {
    const userId = req.user.id;
    return this.dealService.findAllBasic(userId);
  }

  // GET /deal/user/:userId — list view (only deals uploaded by this user)
  @Get('user/:userId')
  async findAllByUser(@Param('userId') userId: string): Promise<DealListItemDto[]> {
    return this.dealService.findAllBasicByUser(userId);
  }

  /**
   * Check if a user (default: requester) has read/write access to the dataroom folder.
   * GET /deal/:dealId/dataroom/access?email=someone@example.com
   */
  @Get(':dealId/dataroom/access')
  async checkDataroomAccess(
    @Param('dealId') dealId: string,
    @Req() req: any,
    @Query('email') email?: string,
  ) {
    const userEmail = (email || req?.user?.email || '').trim();
    if (!userEmail) throw new BadRequestException('email is required');

    let meta: { dealRoomUrl?: string } | null = null;
    try {
      meta = await this.dealService.getDealDataroomMeta(dealId);
    } catch (err: any) {
      if (err?.status === 404 || err instanceof NotFoundException) throw err;
      meta = {}; // no dataroom URL or other non-404: treat as no access
    }
    if (!meta?.dealRoomUrl) {
      return { has_access: false, role: null };
    }

    return this.dealRoomService.checkAccessForEmail({
      folderUrl: meta.dealRoomUrl,
      email: userEmail,
    });
  }

  /**
 * Investor submits a score snapshot for a deal.
 * POST /deal/:dealId/scores/investor
 */
  @Post(':dealId/scores/investor')
  async submitInvestorScore(
    @Param('dealId') dealId: string,
    @Body() dto: SubmitInvestorScoreDto,
  ) {
    return this.dealService.submitInvestorScore(dealId, dto);
  }

  /**
   * Request data room access (emails the founder).
   * POST /deal/:dealId/dataroom/request-access
   */
  @Post(':dealId/dataroom/request-access')
  @UsePipes(new ValidationPipe({ whitelist: true, transform: true }))
  async requestDataroomAccess(
    @Param('dealId') dealId: string,
    @Req() req: Request,
    @Body() dto: RequestAccessDto,
  ) {
    const userId = (req as any).user?.id;
    return this.dealService.requestDataroomAccess(dealId, userId, dto.note);
  }

  /**
   * Invite a viewer to the deal (emails the invitee).
   * POST /deal/:dealId/invite
   */
  @Post(':dealId/invite')
  @UsePipes(new ValidationPipe({ whitelist: true, transform: true }))
  async inviteViewer(
    @Param('dealId') dealId: string,
    @Req() req: Request,
    @Body() dto: InviteViewerDto,
  ) {
    const userId = (req as any).user?.id;
    console.log(`[DealController] POST /deal/${dealId}/invite | userId: ${userId} | toEmail: ${dto.toEmail}`);
    return this.dealService.inviteViewerToDeal(dealId, userId, dto.toEmail, dto.note);
  }

  /**
   * GET /deal/:dealId/investor-notes — founder sees all investor notes for their deal
   */
  @Get(':dealId/investor-notes')
  async getInvestorNotes(
    @Param('dealId') dealId: string,
    @Req() req: any,
  ): Promise<{ investor_name: string; note: string }[]> {
    const userId = req.user?.id;
    return this.dealService.getInvestorNotesForDeal(dealId, userId);
  }

  // GET /deal/:id — detail view
  @Public()
  @UseGuards(JwtOptionalAuthGuard)
  @Get(':id')
  async findOne(@Param('id') id: string, @Req() req: any): Promise<DealDetailDto> {
    console.log("REQUEST: ", req.user)
    const userId = req?.user?.id ?? undefined; // optional
    console.log("USER ID CONTROLLER: ", userId);

    // [NEW] Log the view event
    if (userId) {
      this.dealService.logDealView(id, userId).catch(err => {
        console.error(`Failed to log deal view: ${err.message}`);
      });
    }

    return this.dealService.findOneDetail(id, userId);
  }

  @Get(':id/score/ai')
  async getAiDealScore(@Param('id') id: string) {
    return this.dealService.getAiDealScore(id);
  }

  /** All user (non-AI) scores for a deal (includes items & answers). */
  @Get(':id/scores/human')
  async getHumanDealScores(@Param('id') id: string) {
    return this.dealService.getHumanDealScores(id);
  }

  @Get(':dealId/scores/investor/me')
  async getMyInvestorScore(
    @Param('dealId') dealId: string,
    @Req() req: any, // or a typed Request with user
  ) {
    const userId = req.user.id; // from your auth guard
    return this.dealService.getInvestorScoreForUser(dealId, userId);
  }

  @Get(':id/score/status')
  async getDealScoreStatus(@Param('id') id: string): Promise<ScoreStatusDto> {
    const status = await this.dealService.getDealScoreStatus(id);
    return { status };
  }

  @Put(':dealId/pipeline-stage')
  @UsePipes(new ValidationPipe({ whitelist: true, transform: true }))
  async updateDealPipelineStage(
    @Param('dealId') dealId: string,
    @Req() req: any,
    @Body() body: { stage: string; note?: string }
  ) {
    const userId = req.user.id;
    if (!body.stage) throw new BadRequestException('Stage is required');
    return this.dealService.updateDealPipelineStageForFounder(
      dealId,
      userId,
      body.stage as any,
      body.note,
    );
  }

  @Put(':id')
  async updateDeal(
    @Param('id') id: string,
    @Req() req: any,
    @Body() dto: UpdateDealDto,
  ): Promise<DealDetailDto> {
    const userId = req.user?.id;
    await this.dealService.updateDealFlexible(id, dto, userId);
    return this.dealService.findOneDetail(id, userId);
  }

  @Delete(':id')
  async remove(@Param('id') id: string, @Req() req: any) {
    const userId = req.user.id;
    console.log(`[DealController] DELETE /deal/${id} called by user ${userId}`);
    return this.dealService.remove(id, userId);
  }

  @Patch(':id/currency')
  async changeCurrency(
    @Param('id') id: string,
    @Req() req: any,
    @Body() body: { currency: string },
  ) {
    const userId = req.user?.id;
    await this.dealService.changeCurrency(id, body?.currency, userId);
    return { ok: true };
  }
}
