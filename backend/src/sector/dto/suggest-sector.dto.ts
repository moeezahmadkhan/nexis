// src/sector/dto/suggest-sector.dto.ts
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, IsUUID, Length } from 'class-validator';

export class SuggestSectorDto {
  @ApiProperty({ description: 'Human-proposed sector name' })
  @IsString()
  @Length(2, 120)
  name: string;

  @ApiPropertyOptional({ description: 'Pitch deck ID that needs this sector' })
  @IsOptional()
  @IsUUID()
  pitch_deck_id?: string; 
}
