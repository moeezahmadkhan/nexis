import { NestFactory } from '@nestjs/core';
import { AppModule } from './src/app.module';
import { StatsService } from './src/stats/stats.service';

async function bootstrap() {
  const app = await NestFactory.createApplicationContext(AppModule);
  const statsService = app.get(StatsService);
  const res = await statsService.importScoresFromAIScoring();
  console.log(JSON.stringify(res, null, 2));
  await app.close();
}
bootstrap();
