// src/data-source.ts
import 'reflect-metadata';
import path from 'path';
import { DataSource } from 'typeorm';
import * as dotenv from 'dotenv';

// only load .env locally
if (process.env.NODE_ENV !== 'production') {
  // Shared repo-root file first, then a service-local override if present.
  // Earlier files win in dotenv, and existing process.env is never
  // overwritten — so Docker's injected variables always take precedence.
  dotenv.config({
    path: [
      path.resolve(process.cwd(), '../.env'),
      path.resolve(process.cwd(), '.env'),
    ],
  });
}

// ---- Entities via class refs (robust in prod) ----
import { User } from './user/entities/user.entity';
import { DealScore } from './deal/entities/deal-score.entity';
import { Deal } from './deal/entities/deal.entity';
import { PitchDeck } from './pitch-deck/entities/pitch-deck.entity';
import { Startup } from './startup/entities/startup.entity';
import { StartupContact } from './startup/entities/startup-contact.entity';
import { DataroomSyncLog } from './dataroom-sync-log/entities/dataroom-sync-log.entity';
import { FounderTag } from './deal/entities/founder-tag.entity';
import { FundingRound } from './deal/entities/funding-round.entity';
import { DealScoreItem } from './deal/entities/deal-score-item.entity';
import { DealReferrer } from './deal/entities/deal-referrer.entity';
import { Sector } from './sector/entities/sector.entity';
import { SubSector } from './sector/entities/sub-sector.entity';
import { SubSectorKeyword } from './sector/entities/sub-sector-keyword.entity';
import { InvestorDeal } from './deal/entities/investor-deal-entity';
import { InvestorDealStageHistory } from './deal/entities/investor-deal-stage-history.entity';
import { SectorSuggestion } from './sector/entities/sector-suggestions.entity';
import { InvestorFeatureWeight } from './deal/entities/investor-feature-weight.entity';
import { DealEvent } from './deal/entities/deal-event.entity';
import { FxRate } from './fx/fx-rate.entity';

// At runtime this file lives in dist/**. We build migration globs from here.
const here = __dirname;

// Accept either "src/migrations" OR "src-migrations" in the source tree.
// After build, these become ".../dist/**/migrations/**.js".
const migrationGlobsProd = [
  path.join(here, '**/migrations/**/*.{js,cjs}'),
  path.join(here, '**/src-migrations/**/*.{js,cjs}'),
];

export const AppDataSource = new DataSource({
  type: 'postgres',
  url: process.env.DATABASE_URL, // format ok for Cloud SQL unix socket
  // Explicit schema if you use one; otherwise "public"
  schema: 'public',
  entities: [
    User,
    Deal,
    DealReferrer,
    DealScore,
    DealScoreItem,
    FundingRound,
    FounderTag,
    Startup,
    StartupContact,
    PitchDeck,
    DataroomSyncLog,
    Sector,
    SubSector,
    SubSectorKeyword,
    InvestorDeal,
    InvestorDealStageHistory,
    SectorSuggestion,
    InvestorFeatureWeight,
    DealEvent,
    FxRate
  ],
  migrations:
    process.env.NODE_ENV === 'production'
      ? migrationGlobsProd
      : [
          path.join(here, '../src/migrations/**/*.ts'),
          path.join(here, '../src-migrations/**/*.ts'),
        ],
  migrationsTableName: 'migrations',
  synchronize: false, 
  logging: false,     
});
