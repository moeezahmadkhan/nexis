// startup.module.ts
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Startup } from './entities/startup.entity';
import { StartupContact } from './entities/startup-contact.entity';

@Module({
  imports: [TypeOrmModule.forFeature([Startup,StartupContact])],
  exports: [TypeOrmModule],
})
export class StartupModule {}
