
import { AppDataSource } from '../src/data-source';
import { DealReferrer } from '../src/deal/entities/deal-referrer.entity';
import * as dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(__dirname, '../.env') });

async function run() {
  await AppDataSource.initialize();
  const repo = AppDataSource.getRepository(DealReferrer);
  const all = await repo.find();
  console.log('--- DEAL REFERRERS ---');
  console.table(all.map(r => ({
      id: r.id, 
      deal_id: r.deal_id,
      pitch_deck_id: r.pitch_deck_id,
      founder_email: r.founder_email,
      founder_user_id: r.founder_user_id
  })));
  await AppDataSource.destroy();
}

run().catch(console.error);
