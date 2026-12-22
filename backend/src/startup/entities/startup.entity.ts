import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  OneToMany,
  ManyToOne,
  JoinColumn,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';
import { User } from '../../user/entities/user.entity';
import { Deal } from '../../deal/entities/deal.entity';
import { Sector } from '../../sector/entities/sector.entity';
import { SubSector } from '../../sector/entities/sub-sector.entity';
import { StartupContact } from '../../startup/entities/startup-contact.entity';
import { DataroomSyncLog } from '../../dataroom-sync-log/entities/dataroom-sync-log.entity';

export type MetricMoneyCell = {
  value: number | null;
  value_usd: number | null;
};

export type MetricCellValue = number | null | MetricMoneyCell;

export type MetricMatrixDB = {
  columns: string[];
  rows: Array<{
    year: number | null;
    is_projection: boolean | null;
    cells: Record<string, MetricCellValue>;
  }>;
};

export type StartupSummary = {
  business?: string | null;
  unit_economics?: string | null;
  market?: string | null;
  traction?: string | null;
  defensibility?: string | null;
  team?: string | null;
  signals?: string | null;
};

@Entity('startups')
export class Startup {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ nullable: true })
  name: string;

  @Column({ nullable: true })
  website: string;

  @Column({ nullable: true })
  country: string; // ISO alpha-2

  @Column({ nullable: true })
  region: string;  // mapped enum value

  @Column({ nullable: true })
  one_liner: string;

  @Column({ nullable: true })
  sector_id: string;

  @Column('text', { array: true, nullable: true })
  tags: string[];

  @ManyToOne(() => Sector, (sector) => sector.subSectors, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'sector_id' })
  sector: Sector;

  @Column({ type: 'jsonb', nullable: true })
  company_summary: StartupSummary | null;

  @Column({ nullable: true })
  sub_sector_id: string;

  @ManyToOne(() => SubSector, (sub) => sub.keywords, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'sub_sector_id' })
  sub_sector: SubSector;

  @Column({ nullable: true })
  linkedin_url: string;

  @Column({ nullable: true })
  founder_user_id: string;

  @ManyToOne(() => User, (user) => user.startups, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'founder_user_id' })
  founder_user: User;

  @Column({ nullable: true })
  startup_dataroom_url: string;

  @Column({ nullable: true })
  our_dataroom_url: string;

  @Column({ type: 'boolean', nullable: true })
  is_pre_product: boolean;

  // Examples: "0 - 2","2 - 10","10 - 30","31 - 50","51 - 200","201 - 500","501 - 1,000","1,001 - 5,000","5,001 - 10,000","10,001+"
  @Column({ type: 'text', nullable: true })
  number_employees: string;

  // Normalized metrics (money → USD; % as numeric)
  @Column({ type: 'jsonb', nullable: true })
  metrics: MetricMatrixDB;

  @Column({ type: 'text', nullable: true })
  annual_revenue_usd: string;

  @Column({ type: 'text', nullable: true })
  annual_revenue: string | null;

  @OneToMany(() => Deal, (deal) => deal.startup)
  deals: Deal[];

  @OneToMany(() => StartupContact, (contact) => contact.startup, { cascade: true })
  startup_contacts: StartupContact[];

  @OneToMany(() => DataroomSyncLog, (log) => log.startup, { cascade: true })
  dataroom_sync_logs: DataroomSyncLog[];

  @CreateDateColumn({ type: 'timestamptz' })
  created_at: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updated_at: Date;
}
