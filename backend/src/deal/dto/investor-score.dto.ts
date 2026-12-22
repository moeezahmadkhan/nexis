// dto.ts (or wherever your DTOs live)
import { Type } from 'class-transformer';
import {
  IsArray,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';

export class InvestorCategoryScoreDto {
  @IsString()
  @IsNotEmpty()
  category_key!: string;    // e.g. "business", "market"

  @IsString()
  @IsNotEmpty()
  category_label!: string;  // e.g. "Business", "Market"

  @IsNumber()
  @Min(0)
  @Max(100)
  score!: number;           // 0..100

  @IsString()
  @IsNotEmpty()
  reason!: string;

  @IsOptional()
  // answers can be anything; keep optional without validation
  answers?: Record<string, any> | null;
}

export class SubmitInvestorScoreDto {
  @IsUUID()
  @IsNotEmpty()
  user_id!: string;         // the investor author

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  overall_score?: number | null;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => InvestorCategoryScoreDto)
  items!: InvestorCategoryScoreDto[];
}
