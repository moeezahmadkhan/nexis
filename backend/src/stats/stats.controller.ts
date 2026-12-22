import {
  Controller,
  Get,
  Post,
  UseGuards,
  ForbiddenException,
  Req,
} from '@nestjs/common';
import { StatsService } from './stats.service';
import { JwtAuthGuard } from '../auth/gaurds/jwt-auth.gaurd';
import { RolesGuard } from '../auth/gaurds/roles.gaurds';
import { Roles } from '../auth/decorators/roles.decorator';
import { UserRole } from '../common/enum';

@Controller('stats')
@UseGuards(JwtAuthGuard, RolesGuard)
export class StatsController {
  constructor(private readonly statsService: StatsService) {}

  /**
   * GET /stats
   * Returns platform statistics (admin only)
   */
  @Get()
//   @Roles(UserRole.ADMIN)
  async getStats(@Req() req) {
    // if (!req.user?.roles?.includes(UserRole.ADMIN))
    //   throw new ForbiddenException('Admins only');

    return this.statsService.getPlatformStats();
  }

  /**
   * POST /stats/export
   * Exports up-to-date data to both main + backup Google Sheets
   */
  @Post('export')
//   @Roles(UserRole.ADMIN)
  async exportToSheets(@Req() req) {
    // if (!req.user?.roles?.includes(UserRole.ADMIN))
    //   throw new ForbiddenException('Admins only');

    return this.statsService.exportDealFlowToSheets();
  }

  /**
   * POST /stats/export-angelschool
   * Updates the AngelSchool "New Deal Tracker" sheet in preserve mode:
   *  - matches existing rows by Startup name and updates only our columns
   *  - appends rows for startups not yet in the sheet
   *  - never overwrites AngelSchool-only columns or non-empty manual entries
   */
  @Post('export-angelschool')
//   @Roles(UserRole.ADMIN)
  async exportToAngelSchool(@Req() req) {
    // if (!req.user?.roles?.includes(UserRole.ADMIN))
    //   throw new ForbiddenException('Admins only');

    return this.statsService.exportDealFlowToAngelSchool();
  }

  /**
   * POST /stats/import-ai-scoring
   * Imports composite scores from the AI Scoring Database Google Sheet and updates Silmaril deal AI scores.
   */
  @Post('import-ai-scoring')
//   @Roles(UserRole.ADMIN)
  async importFromAIScoring(@Req() req) {
    // if (!req.user?.roles?.includes(UserRole.ADMIN))
    //   throw new ForbiddenException('Admins only');

    return this.statsService.importScoresFromAIScoring();
  }
}
