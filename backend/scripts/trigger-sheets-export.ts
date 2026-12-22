import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { StatsService } from '../src/stats/stats.service';

async function bootstrap() {
  const app = await NestFactory.createApplicationContext(AppModule);
  
  const statsService = app.get(StatsService);

  console.log('--- Triggering Google Sheets Export ---');
  await statsService.exportDealFlowToSheets();

  console.log('--- Triggering AngelSchool Sheets Export ---');
  await statsService.exportDealFlowToAngelSchool();

  console.log('--- Google Sheets Export Completed ---');
  await app.close();
}

bootstrap().catch(err => {
  console.error(err);
  process.exit(1);
});
