// src/pitch-deck/dto/provision-dealroom.dto.ts
import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsArray, IsBoolean, IsEmail, IsOptional } from 'class-validator';

function toEmailArray(v: unknown): string[] {
  if (Array.isArray(v)) return v.map(String).map(s => s.trim()).filter(Boolean);
  if (typeof v === 'string') {
    // allow comma- or space-separated strings just in case
    return v.split(/[,\s]+/).map(s => s.trim()).filter(Boolean);
  }
  return [];
}

export class ProvisionDealRoomDto {
  @ApiPropertyOptional({ type: [String], example: ['founder@startup.com'] })
  @Transform(({ value }) => toEmailArray(value))
  @IsArray()
  @IsEmail({}, { each: true })
  @IsOptional()
  writerEmails?: string[];

  @ApiPropertyOptional({ type: [String] })
  @Transform(({ value }) => toEmailArray(value))
  @IsArray()
  @IsEmail({}, { each: true })
  @IsOptional()
  readerEmails?: string[];

  @ApiPropertyOptional({ type: [String] })
  @Transform(({ value }) => toEmailArray(value))
  @IsArray()
  @IsEmail({}, { each: true })
  @IsOptional()
  commenterEmails?: string[];

  /** If true, return immediately and run the job in background. Default: true */
  @ApiPropertyOptional({ type: Boolean, default: true })
  @Transform(({ value }) => {
    if (value === undefined || value === null || value === '') return undefined;
    if (typeof value === 'boolean') return value;
    const s = String(value).toLowerCase();
    return s === 'true' || s === '1';
  })
  @IsBoolean()
  @IsOptional()
  fireAndForget?: boolean;

  @ApiPropertyOptional({ type: [String] })
  @IsArray()
  @IsOptional()
  folderNames?: string[];
}
