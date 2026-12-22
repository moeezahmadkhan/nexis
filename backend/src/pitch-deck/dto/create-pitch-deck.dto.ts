import { IsEnum, IsOptional, IsString, IsUrl } from 'class-validator';

export class CreatePitchDeckLinkDto {
  @IsUrl()
  url: string;
}
