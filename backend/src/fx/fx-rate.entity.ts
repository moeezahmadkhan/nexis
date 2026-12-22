import { Entity, Column, CreateDateColumn, PrimaryColumn } from 'typeorm';

@Entity('fx_rates')
export class FxRate {
  @PrimaryColumn({ type: 'varchar', length: 3 })
  currency: string;

  @PrimaryColumn({ type: 'date' })
  as_of_date: string; // YYYY-MM-DD

  @Column({ type: 'decimal', precision: 18, scale: 8 })
  usd_per_unit: string; // TypeORM returns decimal as string

  @Column({ type: 'varchar' })
  source: string;

  @CreateDateColumn({ type: 'timestamptz' })
  fetched_at: Date;
}
