import { IsIn, IsObject, IsOptional, IsString } from 'class-validator';

export class MlCallbackDto {
  @IsIn(['success', 'failed'])
  status: 'success' | 'failed';

  @IsOptional()
  @IsObject()
  result?: Record<string, any>;

  @IsOptional()
  @IsString()
  full_text?: string;

  @IsOptional()
  @IsString()
  error_message?: string;
}