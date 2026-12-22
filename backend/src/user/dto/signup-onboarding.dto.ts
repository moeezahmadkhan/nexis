// src/user/dto/signup-onboarding.dto.ts
import { IsArray, IsBoolean, IsEnum, IsObject, IsOptional, IsString } from 'class-validator';
import { UserRole } from '../../common/enum';

export class SignupOnboardingDto {
  @IsOptional() @IsString() first_name?: string;
  @IsOptional() @IsString() last_name?: string;

  @IsString() user_linkedin?: string;

  @IsString() organization_name?: string;
  @IsString() organization_linkedin?: string;
  @IsString() organization_website?: string;

  @IsArray() @IsEnum(UserRole, { each: true }) roles?: UserRole[];

  @IsOptional() @IsObject()
  role_types?: Partial<Record<UserRole, string[]>>;

  @IsOptional() @IsObject()
  profile_metadata?: Record<string, any>;

  @IsOptional() @IsBoolean()
  is_fundraising_next_round?: boolean;
}
