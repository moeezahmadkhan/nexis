import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsEnum } from 'class-validator';
import { SectorSuggestionStatus } from '../entities/sector-suggestions.entity';

export class ListSuggestionsQueryDto {
  @ApiPropertyOptional({ enum: SectorSuggestionStatus })
  @IsOptional()
  @IsEnum(SectorSuggestionStatus)
  status?: SectorSuggestionStatus;
}
