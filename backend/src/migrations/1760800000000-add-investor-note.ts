import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddInvestorNote1760800000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "investor_deals" ADD COLUMN IF NOT EXISTS "investor_note" text NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "investor_deals" DROP COLUMN IF EXISTS "investor_note"`,
    );
  }
}
