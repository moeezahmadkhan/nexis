// backend/src/migrations/1761574800000-add-currency-support.ts
import { MigrationInterface, QueryRunner } from 'typeorm';

const MONEY_COLS = ['Revenue', 'ARR', 'LTV', 'CAC'];

export class AddCurrencySupport1761574800000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1. fx_rates table
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "fx_rates" (
        "currency" varchar(3) NOT NULL,
        "as_of_date" date NOT NULL,
        "usd_per_unit" decimal(18,8) NOT NULL,
        "source" varchar NOT NULL,
        "fetched_at" timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY ("currency", "as_of_date")
      )
    `);

    // 2. Deal.currency, Deal.fx_as_of_date
    await queryRunner.query(`
      ALTER TABLE "deals"
        ADD COLUMN IF NOT EXISTS "currency" varchar(3) NOT NULL DEFAULT 'USD',
        ADD COLUMN IF NOT EXISTS "fx_as_of_date" date NULL
    `);

    // 3. FundingRound raw columns + backfill
    await queryRunner.query(`
      ALTER TABLE "funding_rounds"
        ADD COLUMN IF NOT EXISTS "fundraising_amount" decimal NULL,
        ADD COLUMN IF NOT EXISTS "valuation_cap" decimal NULL,
        ADD COLUMN IF NOT EXISTS "valuation_amount" decimal NULL
    `);
    await queryRunner.query(`
      UPDATE "funding_rounds"
      SET "fundraising_amount" = "fundraising_amount_usd"
      WHERE "fundraising_amount" IS NULL
    `);
    await queryRunner.query(`
      UPDATE "funding_rounds"
      SET "valuation_cap" = "valuation_cap_usd"
      WHERE "valuation_cap" IS NULL
    `);
    await queryRunner.query(`
      UPDATE "funding_rounds"
      SET "valuation_amount" = "valuation_amount_usd"
      WHERE "valuation_amount" IS NULL
    `);

    // 4. Startup.annual_revenue + backfill
    await queryRunner.query(`
      ALTER TABLE "startups"
        ADD COLUMN IF NOT EXISTS "annual_revenue" text NULL
    `);
    await queryRunner.query(`
      UPDATE "startups"
      SET "annual_revenue" = "annual_revenue_usd"
      WHERE "annual_revenue" IS NULL
    `);

    // 5. Reshape Startup.metrics money cells: number → { value, value_usd }
    const startups = await queryRunner.query(
      `SELECT id, metrics FROM "startups" WHERE metrics IS NOT NULL`,
    );
    for (const row of startups) {
      const m = row.metrics;
      if (!m || !Array.isArray(m.rows)) continue;
      let changed = false;
      for (const r of m.rows) {
        if (!r || !r.cells) continue;
        for (const col of MONEY_COLS) {
          const cur = r.cells[col];
          if (cur === undefined) continue;
          if (cur === null || typeof cur === 'number') {
            r.cells[col] = { value: cur, value_usd: cur };
            changed = true;
          }
        }
      }
      if (changed) {
        await queryRunner.query(
          `UPDATE "startups" SET metrics = $1 WHERE id = $2`,
          [JSON.stringify(m), row.id],
        );
      }
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Reverse JSON reshape: collapse { value, value_usd } → number (use value).
    const startups = await queryRunner.query(
      `SELECT id, metrics FROM "startups" WHERE metrics IS NOT NULL`,
    );
    for (const row of startups) {
      const m = row.metrics;
      if (!m || !Array.isArray(m.rows)) continue;
      let changed = false;
      for (const r of m.rows) {
        if (!r || !r.cells) continue;
        for (const col of MONEY_COLS) {
          const cur = r.cells[col];
          if (cur && typeof cur === 'object' && 'value' in cur) {
            r.cells[col] = cur.value;
            changed = true;
          }
        }
      }
      if (changed) {
        await queryRunner.query(
          `UPDATE "startups" SET metrics = $1 WHERE id = $2`,
          [JSON.stringify(m), row.id],
        );
      }
    }

    await queryRunner.query(`ALTER TABLE "startups" DROP COLUMN IF EXISTS "annual_revenue"`);
    await queryRunner.query(`
      ALTER TABLE "funding_rounds"
        DROP COLUMN IF EXISTS "fundraising_amount",
        DROP COLUMN IF EXISTS "valuation_cap",
        DROP COLUMN IF EXISTS "valuation_amount"
    `);
    await queryRunner.query(`
      ALTER TABLE "deals"
        DROP COLUMN IF EXISTS "currency",
        DROP COLUMN IF EXISTS "fx_as_of_date"
    `);
    await queryRunner.query(`DROP TABLE IF EXISTS "fx_rates"`);
  }
}
