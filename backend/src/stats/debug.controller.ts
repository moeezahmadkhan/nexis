import { Controller, Post } from '@nestjs/common';
import { StatsService } from './stats.service';

@Controller('debug')
export class DebugController {
  constructor(private readonly statsService: StatsService) {}

  @Post('import')
  async runImport() {
    return this.statsService.importScoresFromAIScoring();
  }
}
