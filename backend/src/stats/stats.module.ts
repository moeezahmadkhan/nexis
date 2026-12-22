// stats.module.ts
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { StatsService } from './stats.service';
import { StatsController } from './stats.controller';
import { DebugController } from './debug.controller';
import { FounderAnalyticsService } from './founder-analytics.service';
import { FounderAnalyticsController } from './founder-analytics.controller';
import { Startup } from '@/src/startup/entities/startup.entity';
import { Deal } from '@/src/deal/entities/deal.entity';
import { FundingRound } from '@/src/deal/entities/funding-round.entity';
import { DealReferrer } from '@/src/deal/entities/deal-referrer.entity';
import { StartupContact } from '@/src/startup/entities/startup-contact.entity';
import { Sector } from '@/src/sector/entities/sector.entity';
import { SubSector } from '@/src/sector/entities/sub-sector.entity';
import { User } from '@/src/user/entities/user.entity';
import { DealEvent } from '@/src/deal/entities/deal-event.entity';
import { InvestorDeal } from '@/src/deal/entities/investor-deal-entity';
import { DealScore } from '@/src/deal/entities/deal-score.entity';

@Module({
  // for DataSource injection you only need TypeOrmModule.forRoot in AppModule,
  // but importing forFeature is harmless and makes repositories available if you later inject them.
  imports: [
    TypeOrmModule.forFeature([
      Startup, Deal, FundingRound, DealReferrer, StartupContact, Sector, SubSector, User,
      DealEvent, InvestorDeal, DealScore,
    ]),
  ],
  controllers: [StatsController, FounderAnalyticsController],
  providers: [StatsService, FounderAnalyticsService],
  exports: [StatsService],
})
export class StatsModule {}
