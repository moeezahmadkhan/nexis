import { PartialType } from '@nestjs/mapped-types';
import { CreatePitchDeckLinkDto } from './create-pitch-deck.dto';

export class UpdatePitchDeckDto extends PartialType(CreatePitchDeckLinkDto) {}
