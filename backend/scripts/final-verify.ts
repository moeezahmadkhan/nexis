import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { DealService } from '../src/deal/deal.service';
import { PitchDeckService } from '../src/pitch-deck/pitch-deck.service';

async function bootstrap() {
  const app = await NestFactory.createApplicationContext(AppModule);
  
  const dealService = app.get(DealService);
  const pitchDeckService = app.get(PitchDeckService);

  const dealId = 'd02c463d-96fa-4a7f-ae20-87be85e9178c';
  const deckId = '63c8bb5b-18d8-4bc0-9caa-39b3edf311e5';
  const userId = '5a68731d-b570-4f81-807d-304a0808a385'; // test@founder.com ID

  console.log('--- Triggering Pitch Deck Upload Email (via Service) ---');
  // This will trigger the email in my fix branch
  await pitchDeckService.consumeResumableUploadSession(userId, deckId);

  console.log('--- Triggering Deal Live Email (via Service) ---');
  // This will trigger the email if toggled to true
  await dealService.updateDealFlexible(dealId, { open_to_recommendations: true });

  await app.close();
}

bootstrap().catch(err => {
  console.error(err);
  process.exit(1);
});
