// src/deal/dto/update-deal.dto.ts
import {
  IsArray, IsBoolean, IsEnum,IsUUID, IsInt, IsNumber, IsObject,
  IsOptional, IsString, ValidateNested
} from 'class-validator';
import { Type,Transform} from 'class-transformer';
import { FundingInstrument, ConvertibleInstrumentType, RoundType, ValuationBasis } from '../../common/enum';


// --- tolerant enum coercion used by @Transform on DTO fields ---
function normalizeEnumValue<E extends Record<string, any>>(raw: any, EnumObj: E) {
  // allow null/undefined/empty to pass IsOptional
  if (raw === '' || raw === null || raw === undefined) return undefined;
  if (typeof raw !== 'string') return raw;

  const norm = (s: string) => s.replace(/[^a-z0-9]/gi, '').toLowerCase(); // remove spaces/_/- and lowercase
  const target = norm(raw);

  for (const [key, val] of Object.entries(EnumObj)) {
    if (norm(key) === target) return val;        // match by enum KEY (e.g. PRE_SEED)
    if (norm(String(val)) === target) return val; // match by enum VALUE (e.g. "Pre Seed")
  }
  return raw; // let validator reject truly unknown values
}


export class MetricMatrixRowDto {
  @IsOptional() @IsInt()
  year?: number | null;

  @IsOptional()
  @IsBoolean()
  is_projection?: boolean | null;

  // key: metric label, value: number|null
  @IsOptional() @IsObject()
  cells?: Record<string, number | null>;
}

export class MetricMatrixDto {
  @IsArray() @IsString({ each: true })
  columns!: string[];

  @IsArray() @ValidateNested({ each: true }) @Type(() => MetricMatrixRowDto)
  rows!: MetricMatrixRowDto[];
}

export class UpdateContactDto {
  @IsOptional() @IsUUID() id?: string;
  @IsOptional() @IsBoolean() _delete?: boolean;
  @IsOptional() @IsString() first_name?: string | null;
  @IsOptional() @IsString() last_name?: string | null;
  @IsOptional() @IsString() email?: string | null;
  @IsOptional() @IsString() role?: string | null;
  @IsOptional() @IsBoolean() founder?: boolean | null;
  @IsOptional() @IsString() linkedin_url?: string | null;
  @IsOptional() @IsBoolean() send_invite?: boolean;
  @IsOptional() @IsString() access_role?: 'editor' | 'viewer';
}

export class UpdateStartupDto {
  @IsOptional() @IsString() name?: string | null;
  @IsOptional() @IsString() website?: string | null;
  @IsOptional() @IsString() country?: string | null;
  @IsOptional() @IsString() region?: string | null;
  @IsOptional() @IsString() one_liner?: string | null;

  @IsOptional() @IsString() sector_id?: string | null;
  @IsOptional() @IsString() sub_sector_id?: string | null;

  @IsOptional() @IsString() linkedin_url?: string | null;
  @IsOptional() @IsBoolean() is_pre_product?: boolean | null;

  @IsOptional() @IsString() number_employees?: string | null;
  @IsOptional() @IsString() startup_dataroom_url?: string | null;
  @IsOptional() @IsString() our_dataroom_url?: string | null;

  @IsOptional() @IsString() annual_revenue_usd?: string | null;
  @IsOptional() @IsArray()  tags?: string[] | null;

  // metrics is opaque to validator; service sanitizes it
  @IsOptional() @IsObject() metrics?: any;

  @IsOptional() @IsObject() company_summary?: any;

  @IsOptional() @IsArray() @ValidateNested({ each: true })
  @Type(() => UpdateContactDto)
  contacts?: UpdateContactDto[];
}

export class UpdateFundingRoundDto {
  @IsOptional() @IsUUID() id?: string;
  @IsOptional() @IsBoolean() _delete?: boolean;
  @IsOptional() @IsBoolean() set_current?: boolean;

  @Transform(({ value }) => normalizeEnumValue(value, RoundType))
  @IsOptional() @IsEnum(RoundType) round_type?: RoundType | null;

  @Transform(({ value }) => normalizeEnumValue(value, FundingInstrument))
  @IsOptional() @IsEnum(FundingInstrument) instrument?: FundingInstrument | null;

  @Transform(({ value }) => normalizeEnumValue(value, ConvertibleInstrumentType))
  @IsOptional() @IsEnum(ConvertibleInstrumentType) instrument_type?: ConvertibleInstrumentType | null;

  // numbers come as strings from client sometimes; service coerces
  @IsOptional() fundraising_amount_usd?: number | string | null;
  @IsOptional() valuation_cap_usd?: number | string | null;
  @IsOptional() discount_percent?: number | string | null;

  @IsOptional() valuation_amount_usd?: number | string | null;

  @Transform(({ value }) => normalizeEnumValue(value, ValuationBasis))
  @IsOptional() @IsEnum(ValuationBasis) valuation_basis?: ValuationBasis | null;
}

export class UpdateDealDto {
  @IsOptional() @IsString() diligence_stage?: string | null;

  @IsOptional() @IsBoolean()
  open_to_recommendations?: boolean;

  @IsOptional() @ValidateNested() @Type(() => UpdateStartupDto)
  startup?: UpdateStartupDto;

  @IsOptional() @IsArray() @ValidateNested({ each: true })
  @Type(() => UpdateFundingRoundDto)
  funding_rounds?: UpdateFundingRoundDto[];

  @IsOptional() @IsArray() @ValidateNested({ each: true })
  @Type(() => UpdateContactDto)
  team?: UpdateContactDto[];

  // explicit pointer override (null clears)
  @IsOptional() @IsUUID() current_round_id?: string | null;

  // link a freshly-uploaded pitch deck to this deal
  @IsOptional() @IsUUID() pitch_deck_id?: string | null;
}