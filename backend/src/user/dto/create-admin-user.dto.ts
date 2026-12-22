import { AuthProvider } from '../../common/enum';
import {
  IsEmail,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class AdminDto {
  @ApiProperty({ description: 'Must match process.env.ADMIN_BOOTSTRAP_SECRET' })
  @IsString()
  @IsNotEmpty()
  secret!: string;

  @ApiProperty({ example: 'admin@example.com' })
  @IsEmail()
  email!: string;

  @ApiPropertyOptional({ example: 'System' })
  @IsOptional()
  @IsString()
  first_name?: string;

  @ApiPropertyOptional({ example: 'Admin' })
  @IsOptional()
  @IsString()
  last_name?: string;

  @ApiPropertyOptional({
    description: 'Required when auth_provider = email',
    minLength: 8,
  })
  @ValidateIf((o) => (o.auth_provider ?? AuthProvider.EMAIL) === AuthProvider.EMAIL)
  @IsString()
  @MinLength(8)
  password?: string;

  @ApiPropertyOptional({
    enum: AuthProvider,
    default: AuthProvider.EMAIL,
  })
  @IsOptional()
  @IsEnum(AuthProvider)
  auth_provider?: AuthProvider; // default handled in service
}