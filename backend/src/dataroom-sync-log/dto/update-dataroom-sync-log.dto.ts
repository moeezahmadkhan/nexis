import { PartialType } from '@nestjs/mapped-types';
import { CreateDataroomSyncLogDto } from './create-dataroom-sync-log.dto';

export class UpdateDataroomSyncLogDto extends PartialType(CreateDataroomSyncLogDto) {}
