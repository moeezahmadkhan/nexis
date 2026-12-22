import { IsString, IsNotEmpty } from 'class-validator';

export class SetStartupDataroomUrlDto {
  @IsString()
  @IsNotEmpty()
  url!: string;
}
