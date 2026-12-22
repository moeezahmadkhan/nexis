import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { DealRoomService } from './deal-room.service';

@Module({
  imports: [ConfigModule.forRoot({ isGlobal: true })],
  providers: [DealRoomService],
  exports: [DealRoomService],
})
export class DealRoomModule {}
