const { NestFactory } = require('@nestjs/core');
const { AppModule } = require('./src/app.module');
const { Deal } = require('./src/deal/entities/deal.entity');

async function run() {
  const app = await NestFactory.createApplicationContext(AppModule);
  const repo = app.get('DealRepository');
  const d = await repo.findOne({ where: { id: 'a13a3d90-7f4b-4639-b6df-94340d2ff0f3' }, relations: ['deal_scores', 'deal_scores.items'] });
  console.log(d.deal_scores[0].items[0].score);
  await app.close();
}
run();
