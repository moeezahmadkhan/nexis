// src/modules/deal/dto/invite-viewer.dto.ts
import { IsEmail, IsOptional, IsString, MaxLength } from 'class-validator';

export class InviteViewerDto {
  @IsEmail()
  toEmail!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}
