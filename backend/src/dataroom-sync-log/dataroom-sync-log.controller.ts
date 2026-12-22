// src/dataroom-sync-log/dataroom-sync-log.controller.ts
import {
  Body, Controller, Get, Param, Post, Query, UseInterceptors, UploadedFiles, BadRequestException,ForbiddenException,Headers
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { DataroomSyncLogService } from './dataroom-sync-log.service';
import { SetStartupDataroomUrlDto } from './dto/save_startup-dataroom.dto';

@Controller('dataroom-sync-log')
export class DataroomSyncLogController {
  constructor(private readonly svc: DataroomSyncLogService) { }

  /** Manually trigger sync for all startups. Optional: ?force=true */
  @Post('run')
  async runAll(
    @Query('force') force?: string,
    @Headers('x-cron-key') key?: string,            // ⬅ read header
  ) {
    if (process.env.CRON_SHARED_KEY && key !== process.env.CRON_SHARED_KEY) {
      throw new ForbiddenException('bad key');      // ⬅ enforce when env is set
    }
    const forced = String(force).toLowerCase() === 'true';
    return this.svc.runDailySyncForAll({ force: forced });
  }

  /** Manually trigger sync for a single startup. Optional: ?force=true */
  @Post('run/:startupId')
  async runOne(@Param('startupId') startupId: string, @Query('force') force?: string) {
    const forced = String(force).toLowerCase() === 'true';
    const result = await this.svc.runDailySyncForStartup(startupId, { force: forced });
    return { startupId, ...result };
  }

  /** Quick debug: fetch latest log for a startup */
  @Get('latest/:startupId')
  async latest(@Param('startupId') startupId: string) {
    return this.svc.getLatestLog(startupId);
  }

  /** Save/verify the founder's Startup Data Room URL */
  @Post(':startupId/dataroom/url')
  async setUrl(
    @Param('startupId') startupId: string,
    @Body() dto: SetStartupDataroomUrlDto,
  ) {
    return this.svc.setStartupUrl(startupId, dto.url);
  }

  /** Upload one or many files directly to the Startup's Drive folder root */
  @Post(':startupId/dataroom/upload')
  @UseInterceptors(FilesInterceptor('files'))
  async upload(
    @Param('startupId') startupId: string,
    @UploadedFiles() files: Express.Multer.File[],
  ) {
    if (!files || files.length === 0) {
      throw new BadRequestException('No files uploaded (field name: "files").');
    }
    return this.svc.uploadFiles(startupId, files);
  }

  /** Quick status for UI to decide what to render / message */
  @Get(':startupId/dataroom/status')
  async status(@Param('startupId') startupId: string) {
    return this.svc.getStatus(startupId);
  }
}
