// src/modules/deal/dto/request-access.dto.ts
import { IsOptional, IsString } from 'class-validator';

export class RequestAccessDto {
  @IsOptional()
  @IsString()
  note?: string; // if you ever want to allow a short note from requester
}
