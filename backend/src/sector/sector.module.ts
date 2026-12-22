import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Sector } from './entities/sector.entity';
import { SubSector } from './entities/sub-sector.entity';
import { SubSectorKeyword } from './entities/sub-sector-keyword.entity';
import { SectorService } from './sector.service';
import { SectorSuggestion } from './entities/sector-suggestions.entity';
import { Startup } from '../startup/entities/startup.entity';
import { SectorController } from './sector.controller';
import { Deal } from '../deal/entities/deal.entity';
import { PitchDeck } from '../pitch-deck/entities/pitch-deck.entity';
import { User } from '../user/entities/user.entity';
import { MailerService } from '../mailer/mailer.service';

@Module({
  imports: [TypeOrmModule.forFeature([Sector, SubSector, SubSectorKeyword,SectorSuggestion,Startup,User, Deal,PitchDeck])],
  controllers: [SectorController],
  providers: [SectorService,MailerService],
  exports: [SectorService],
})
export class SectorModule {}
