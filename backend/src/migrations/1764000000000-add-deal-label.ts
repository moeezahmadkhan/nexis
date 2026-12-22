import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddDealLabel1764000000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "deals"
        ADD COLUMN IF NOT EXISTS "label" varchar NOT NULL DEFAULT 'New'
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "deals"
        DROP COLUMN IF EXISTS "label"
    `);
  }
}
