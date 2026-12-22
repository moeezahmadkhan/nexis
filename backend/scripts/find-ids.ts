import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Deal } from '../src/deal/entities/deal.entity';
import { SectorSuggestion } from '../src/sector/entities/sector-suggestions.entity';
import { Repository } from 'typeorm';

async function bootstrap() {
  const app = await NestFactory.createApplicationContext(AppModule);
  
  const dealRepo = app.get<Repository<Deal>>(getRepositoryToken(Deal));
  const sugRepo = app.get<Repository<SectorSuggestion>>(getRepositoryToken(SectorSuggestion));

  const deals = await dealRepo.find({ take: 5 });
  console.log('--- DEALS ---');
  deals.forEach(d => console.log(`ID: ${d.id} | Startup: ${d.startup_id}`));

  const sugs = await sugRepo.find({ take: 5 });
  console.log('--- SUGGESTIONS ---');
  sugs.forEach(s => console.log(`ID: ${s.id} | Name: ${s.suggested_name}`));

  await app.close();
}

bootstrap().catch(err => {
  console.error(err);
  process.exit(1);
});
