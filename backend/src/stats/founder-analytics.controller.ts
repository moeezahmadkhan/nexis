import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/gaurds/jwt-auth.gaurd';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { FounderAnalyticsService } from './founder-analytics.service';

@Controller('stats/founder')
@UseGuards(JwtAuthGuard)
export class FounderAnalyticsController {
  constructor(private readonly analyticsService: FounderAnalyticsService) {}

  @Get('dashboard')
  async getFounderDashboard(
    @CurrentUser() user: any,
    @Query('dealId') dealId?: string,
  ) {
    return this.analyticsService.getFounderDashboard(user.id, dealId);
  }
}
