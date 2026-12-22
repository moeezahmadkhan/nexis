import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DealService } from './deal.service';
import { DealController } from './deal.controller';
import { Deal } from './entities/deal.entity';
import { FundingRound } from './entities/funding-round.entity';
import { DealScore } from './entities/deal-score.entity';
import { FounderTag } from './entities/founder-tag.entity';
import { DealReferrer } from './entities/deal-referrer.entity';
import { DealScoreItem } from './entities/deal-score-item.entity';
import { Startup } from '../startup/entities/startup.entity';
import { StartupContact } from '../startup/entities/startup-contact.entity';
import { InvestorDealController } from './investor-deal.controller';
import { InvestorDealService } from './investor-deal.service';
import { InvestorDeal } from './entities/investor-deal-entity';
import { InvestorDealStageHistory } from './entities/investor-deal-stage-history.entity';
import { User } from '../user/entities/user.entity';
import { MailerService } from '../mailer/mailer.service';
import { DealEvent } from './entities/deal-event.entity';
import { InvestorFeatureWeight } from './entities/investor-feature-weight.entity';
import { DealRoomService } from '../drive_dealroom/deal-room.service';
import { PitchDeck } from '../pitch-deck/entities/pitch-deck.entity';
import { ConnectionsModule } from '../connections/connections.module';
import { EmailSchedulerService } from '../mailer/email-scheduler.service';
import { FxModule } from '../fx/fx.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Deal, DealScore, DealReferrer, FundingRound, FounderTag, DealScoreItem,
      Startup, StartupContact, InvestorDeal, InvestorDealStageHistory, User,
      InvestorFeatureWeight, DealEvent, PitchDeck
    ]),
    ConnectionsModule,
    FxModule,
  ],
  controllers: [DealController, InvestorDealController],
  providers: [DealService, InvestorDealService, MailerService, DealRoomService, EmailSchedulerService],
  exports: [InvestorDealService, DealService],
})
export class DealModule { }
