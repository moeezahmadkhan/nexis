// src/deal/dto/update-investor-deal-stage.dto.ts
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional, IsString } from 'class-validator';
import { PipelineStage } from '../../common/enum';

export class UpdateInvestorDealStageDto {
  @ApiProperty({ enum: PipelineStage, description: 'Target pipeline stage' })
  @IsEnum(PipelineStage)
  to_stage!: PipelineStage;

  // Accept `to` as an alias just in case the FE sends it
  @ApiPropertyOptional({ enum: PipelineStage, description: 'Alias for to_stage' })
  @IsOptional()
  @IsEnum(PipelineStage)
  to?: PipelineStage;

  @ApiPropertyOptional({ description: 'Reason for the move' })
  @IsOptional()
  @IsString()
  reason?: string;
}
