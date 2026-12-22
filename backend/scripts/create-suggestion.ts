import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { getRepositoryToken } from '@nestjs/typeorm';
import { SectorSuggestion, SectorSuggestionStatus } from '../src/sector/entities/sector-suggestions.entity';
import { PitchDeck } from '../src/pitch-deck/entities/pitch-deck.entity';
import { Repository } from 'typeorm';

async function bootstrap() {
  const app = await NestFactory.createApplicationContext(AppModule);
  
  const sugRepo = app.get<Repository<SectorSuggestion>>(getRepositoryToken(SectorSuggestion));
  const deckRepo = app.get<Repository<PitchDeck>>(getRepositoryToken(PitchDeck));

  const deck = await deckRepo.findOne({ where: {} });
  if (!deck) {
    console.error('No pitch decks found');
    await app.close();
    return;
  }

  const suggestion = new SectorSuggestion();
  suggestion.suggested_name = 'ClimateTech';
  suggestion.suggested_denormalized_name = 'climatetech';
  suggestion.status = SectorSuggestionStatus.PENDING;
  suggestion.pitch_decks = [deck];

  await sugRepo.save(suggestion);
  console.log(`Created test suggestion: ${suggestion.id} linked to deck ${deck.id}`);

  await app.close();
}

bootstrap().catch(err => {
  console.error(err);
  process.exit(1);
});
