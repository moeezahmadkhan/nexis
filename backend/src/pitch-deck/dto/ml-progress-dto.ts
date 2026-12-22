// src/pitch-deck/dto/ml-progress.dto.ts
import { IsIn, IsInt, IsObject, IsOptional, IsString, Max, Min } from 'class-validator';

export class MlProgressDto {
  // Progress / stage / heartbeat
  @IsOptional() @IsInt() @Min(0) @Max(100)
  percent?: number;

  @IsOptional() @IsString()
  stage?: string;   // e.g. 'text_extracted', 'json_parsed', 'images_done', ...

  // Optional lightweight status nudge (service will clamp to allowed enum)
  @IsOptional() @IsString() @IsIn(['pending', 'processing', 'unverified', 'failed', 'verified'])
  status?: string;

  // Partial or full updates
  @IsOptional() @IsString()
  full_text?: string;              // replace or append based on strategy

  @IsOptional() @IsObject()
  parsed_data_json?: Record<string, any>; // will be deep-merged by default

  // Strategies
  @IsOptional() @IsIn(['append', 'replace'])
  full_text_strategy?: 'append'|'replace';

  @IsOptional() @IsIn(['merge', 'replace'])
  json_strategy?: 'merge'|'replace';

  // Extra metadata MLN wants to stash (stored in processing_state.meta)
  @IsOptional() @IsObject()
  meta?: Record<string, any>;
}
