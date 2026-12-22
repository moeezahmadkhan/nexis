import { Body, Controller, Get, Delete, Param, Patch, Post, ForbiddenException, Headers, NotFoundException } from '@nestjs/common';
import { InvestorDealService } from './investor-deal.service';
import { RecommendDealsDto } from './dto/recommend-deals.dto';
import { UpdateInvestorDealStageDto } from './dto/update-investor-deal-stage.dto';
import { InvestorDealListItemDto } from './dto/deal-list-item.dto';
import { AddToMyDealsDto } from './dto/add-to-my-deals.dto';
import { PipelineStage } from '../common/enum';
import { BadRequestException } from '@nestjs/common';
import { InvestmentThesisDto, ApplyThesisDto } from './dto/investment-thesis.dto';

@Controller('investor-deals')
export class InvestorDealController {
  constructor(private readonly svc: InvestorDealService,
  ) { }

  /**
   * POST /investor-deals/:userId/recommend
   * - computes recommendations for this investor
   * - upserts rows in investor_deals
   * - returns the user’s list (limited to the new set)
   *
   * Body: RecommendDealsDto
   */
  @Post(':userId/recommend')
  async recommendForInvestor(
    @Param('userId') userId: string,
    @Body() dto: RecommendDealsDto,
  ): Promise<InvestorDealListItemDto[]> {
    return this.svc.recommendDealsForInvestor(userId, dto);
  }

  /**
   * GET /investor-deals/:userId
   * - list the investor's deals (recommended first)
   */
  @Get(':userId')
  async listForInvestor(@Param('userId') userId: string): Promise<InvestorDealListItemDto[]> {
    return this.svc.listInvestorDeals(userId);
  }

  @Patch(':userId/:investorDealId/stage')
  async updateStage(
    @Param('userId') userId: string,
    @Param('investorDealId') investorDealId: string,
    @Body() dto: UpdateInvestorDealStageDto,
  ) {
    // With whitelist on, dto is now populated
    const next: PipelineStage | undefined = dto.to_stage ?? dto.to;
    if (!next) throw new BadRequestException('to_stage is required');

    return this.svc.updateStage(userId, investorDealId, next, dto.reason ?? null);
  }
  /** GET /investor-deals/:userId/thesis
   *  Reverse-engineered investment thesis from current weights.
   */
  @Get(':userId/thesis')
  async getThesis(@Param('userId') userId: string): Promise<InvestmentThesisDto> {
    const t = await this.svc.getInferredThesis(userId);
    // hide debug raw unless you want it
    const { raw, ...clean } = t as any;
    return clean;
  }

  /** PATCH /investor-deals/:userId/thesis
 *  Apply user-edited thesis with heavier positive/negative deltas.
 */
  @Patch(':userId/thesis')
  async applyThesis(
    @Param('userId') userId: string,
    @Body() dto: ApplyThesisDto,
  ) {
    return this.svc.applyUserThesis(userId, dto);
  }

  @Post(':userId/:dealId/skip')
  async skipDeal(
    @Param('userId') userId: string,
    @Param('dealId') dealId: string
  ) {
    const deal = await this.svc.getDealById(dealId);
    if (!deal) throw new NotFoundException('Deal not found');
    await this.svc.updateInvestorFeatureWeights(userId, deal, 'skip');
    return { ok: true };
  }

  @Post(':userId/:dealId/add')
  async addToMyDeals(
    @Param('userId') userId: string,
    @Param('dealId') dealId: string,
    @Body() dto: AddToMyDealsDto,
  ): Promise<any> {
    const reason = dto?.reason || 'added_by_investor';
    const item = await this.svc.addToMyDeals(userId, dealId, reason);
    const deal = await this.svc.getDealById(dealId);
    await this.svc.updateInvestorFeatureWeights(userId, deal, 'add');
    return item;
  }

  /**
  * Remove a deal from "My Deals" for a user.
  * Side effects:
  *  - deletes investor_deals row
  *  - deletes related stage history rows
  *  - logs a DealEvent ("remove")
  *  - optionally updates feature weights with a negative delta (like 'skip')
  */
  @Delete(':userId/:investorDealId/remove')
  async removeFromMyDeals(
    @Param('investorDealId') investorDealId: string,
  ): Promise<{ ok: true }> {
    console.log(
      `removeFromMyDeals: controller called  investorDealId=${investorDealId}`,
    );
    await this.svc.removeFromMyDeals(investorDealId, {
      updateWeights: true,
    });
    return { ok: true };
  }

  @Patch(':userId/:investorDealId/note')
  async updateNote(
    @Param('userId') userId: string,
    @Param('investorDealId') investorDealId: string,
    @Body('note') note: string | null,
  ) {
    return this.svc.updateInvestorNote(userId, investorDealId, note ?? null);
  }

  @Patch(':userId/:investorDealId/approve-analytics')
  async approveAnalytics(
    @Param('userId') userId: string,
    @Param('investorDealId') investorDealId: string,
  ) {
    return this.svc.approveAnalyticsAccess(userId, investorDealId);
  }

  @Get(':userId/swipe-deals')
  async getSwipeDeals(@Param('userId') userId: string) {
    const deals = await this.svc.getSwipeDeals(userId, 5);
    if (!deals.length)
      return { message: 'No new deals remaining for swipe', deals: [] };
    return { deals };
  }


}
