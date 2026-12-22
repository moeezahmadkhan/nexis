
import { IsEmail, IsOptional, IsString, MaxLength } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class InviteFounderDto {
  @IsEmail()
  founderEmail!: string;

  @IsOptional() @IsString()
  founderFirstName?: string;

  @IsOptional() @IsString()
  founderLastName?: string;

  @IsOptional() @IsString()
  startupName?: string;

  @IsOptional() @IsString()
  deckFilename?: string;

  @IsOptional() @IsString()
  investorName?: string;
}


export class ReinviteFounderDto {
  @ApiPropertyOptional({ example: 'founder@example.com', description: 'New founder email to invite' })
  @IsOptional()
  @IsEmail()
  email?: string;

  @ApiPropertyOptional({ example: 'Fizah' })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  first_name?: string;

  @ApiPropertyOptional({ example: 'Khalid' })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  last_name?: string;
}
