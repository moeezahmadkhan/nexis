import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, IsUUID, IsBoolean } from 'class-validator';

export class ApproveSectorSuggestionDto {
  /** If provided, map to an existing sector (preferred). */
  @ApiPropertyOptional({ description: 'Map suggestion to an existing Sector ID' })
  @IsOptional()
  @IsUUID()
  map_to_sector_id?: string;

  /** If true and map_to_sector_id is not set → create a brand-new sector. */
  @ApiPropertyOptional({ description: 'Create a new Sector from this suggestion' })
  @IsOptional()
  @IsBoolean()
  create_new?: boolean;

  @ApiPropertyOptional({ description: 'Reviewer note (optional)' })
  @IsOptional()
  @IsString()
  reviewer_note?: string;
}
