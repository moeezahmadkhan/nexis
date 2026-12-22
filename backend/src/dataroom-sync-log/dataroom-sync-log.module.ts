import { Module } from '@nestjs/common';
import { DataroomSyncLogService } from './dataroom-sync-log.service';
import { DataroomSyncLogController } from './dataroom-sync-log.controller';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DataroomSyncLog } from './entities/dataroom-sync-log.entity';
import { Startup } from '../startup/entities/startup.entity';
import { DealRoomModule } from '../drive_dealroom/deal-room.module';


@Module({
  imports: [TypeOrmModule.forFeature([DataroomSyncLog,Startup]), DealRoomModule],
  controllers: [DataroomSyncLogController],
  providers: [DataroomSyncLogService],
})

export class DataroomSyncLogModule { }
