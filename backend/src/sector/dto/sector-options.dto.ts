// src/sector/dto/sector-options.dto.ts
import { ApiProperty } from '@nestjs/swagger';

export class SubSectorOptionDto {
  @ApiProperty() id: string;
  @ApiProperty() name: string;
  @ApiProperty() denormalized_name: string;
}

export class SectorOptionDto {
  @ApiProperty() id: string;
  @ApiProperty() name: string;
  @ApiProperty() denormalized_name: string;
  @ApiProperty({ type: [SubSectorOptionDto] }) subSectors: SubSectorOptionDto[];
}
