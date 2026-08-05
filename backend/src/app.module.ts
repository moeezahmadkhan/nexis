// app.module.ts
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ServeStaticModule } from '@nestjs/serve-static';
import { UserModule } from './user/user.module';
import { SectorModule } from './sector/sector.module';
import { ScheduleModule } from '@nestjs/schedule';
import { StartupModule } from './startup/startup.module';
import { DealModule } from './deal/deal.module';
import { PitchDeckModule } from './pitch-deck/pitch-deck.module';
import { DataroomSyncLogModule } from './dataroom-sync-log/dataroom-sync-log.module';
import { AuthModule } from './auth/auth.module';
import { DealRoomModule } from './drive_dealroom/deal-room.module';
import type { ServeStaticOptions } from 'serve-static';
import { StatsModule } from './stats/stats.module';
import { ConnectionsModule } from './connections/connections.module';
import { MessagesModule } from './messages/messages.module';
import { FxModule } from './fx/fx.module';
import { join } from 'path';


@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true, // makes envs available everywhere
      // One env file at the repo root feeds backend, frontend and mlend.
      // '../.env' is the shared file when running from backend/; '.env' is
      // kept as a fallback for a service-local override. In Docker neither
      // exists — compose injects the variables directly via env_file.
      envFilePath: ['../.env', '.env'],
    }),
    ScheduleModule.forRoot(),
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        type: 'postgres',
        url: config.get<string>('DATABASE_URL'),
        autoLoadEntities: true,
        synchronize: true,
        logging: false,
      }),
    }),
    ServeStaticModule.forRoot({
      rootPath: join(process.cwd(), process.env.FILE_STORAGE_ROOT || 'storage'),
      // Serve root is env-driven: use /uploads (dev) or /api/uploads (prod behind /api)
      serveRoot: process.env.FILE_STORAGE_URL_PREFIX || '/uploads',
      serveStaticOptions: {
        index: false, // do not serve index.html for uploads root (avoids ENOENT when iframe hits directory)
        setHeaders: (res, filePath) => {
          res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');

          // (Optional) force content-type if mime lookup ever fails
          if (filePath.endsWith('.pptx')) {
            res.setHeader('Content-Type',
              'application/vnd.openxmlformats-officedocument.presentationml.presentation');
          } else if (filePath.endsWith('.ppt')) {
            res.setHeader('Content-Type', 'application/vnd.ms-powerpoint');
          } else if (filePath.endsWith('.pdf')) {
            res.setHeader('Content-Type', 'application/pdf');
          }
        },
      },
    }),
    UserModule,
    SectorModule,
    StartupModule,
    DealModule,
    PitchDeckModule,
    DealRoomModule,
    StatsModule,
    DataroomSyncLogModule,
    AuthModule,
    ConnectionsModule,
    MessagesModule,
    FxModule,
  ],
})
export class AppModule { }
