import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConnectionsController } from './connections.controller';
import { ConnectionsService } from './connections.service';
import { ConnectionRequest } from './entities/connection-request.entity';
import { Connection } from './entities/connection.entity';
import { User } from '../user/entities/user.entity';
import { Deal } from '../deal/entities/deal.entity';
import { DealScore } from '../deal/entities/deal-score.entity';
import { Message } from '../messages/entities/message.entity';
import { MailerService } from '../mailer/mailer.service';

import { DealReferrer } from '../deal/entities/deal-referrer.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      ConnectionRequest,
      Connection,
      User,
      Deal,
      DealScore,
      Message,
      DealReferrer,
    ]),
  ],
  controllers: [ConnectionsController],
  providers: [ConnectionsService, MailerService],
  exports: [ConnectionsService],
})
export class ConnectionsModule {}
