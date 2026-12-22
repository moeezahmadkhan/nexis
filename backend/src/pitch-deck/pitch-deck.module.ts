import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PitchDeckController } from './pitch-deck.controller';
import { PitchDeckService } from './pitch-deck.service';
import { SectorModule } from '../sector/sector.module';
import { PitchDeck } from './entities/pitch-deck.entity';
import { User } from '../user/entities/user.entity';
import { Startup } from '../startup/entities/startup.entity';
import { Deal } from '../deal/entities/deal.entity';
import { FundingRound } from '../deal/entities/funding-round.entity';
import { StartupContact } from '../startup/entities/startup-contact.entity';
import { DealScore } from '../deal/entities/deal-score.entity';
import { DealScoreItem } from '../deal/entities/deal-score-item.entity';
import { DealRoomModule } from '../drive_dealroom/deal-room.module';
import { DealReferrer } from '../deal/entities/deal-referrer.entity';
import { MailerService } from '../mailer/mailer.service';
import { InvestorDeal } from '../deal/entities/investor-deal-entity';
import { InvestorDealStageHistory } from '../deal/entities/investor-deal-stage-history.entity';
import { DealModule } from '../deal/deal.module';
import { PitchFileDownloader } from './pitch-file-downloader.service';
import { ConnectionsModule } from '../connections/connections.module';
import { FxModule } from '../fx/fx.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      PitchDeck,
      User,
      Startup,
      Deal,
      FundingRound,
      StartupContact,
      DealScore,
      DealScoreItem,
      DealReferrer,
      InvestorDeal,
      InvestorDealStageHistory
    ]),
    SectorModule,
    DealRoomModule,
    DealModule,
    FxModule,
    forwardRef(() => ConnectionsModule),
  ],
  providers: [PitchDeckService,MailerService,PitchFileDownloader],
  controllers: [PitchDeckController],
  exports: [PitchDeckService,PitchFileDownloader],
})
export class PitchDeckModule {}
