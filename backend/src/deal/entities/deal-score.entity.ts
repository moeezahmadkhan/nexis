import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  OneToMany,
  CreateDateColumn,
  UpdateDateColumn,
  JoinColumn,
  Index,
} from 'typeorm';
import { Deal } from '../../deal/entities/deal.entity';
import { User } from '../../user/entities/user.entity';
import { DealScoreItem } from './deal-score-item.entity';

export type DealScoreOrigin = 'ai' | 'investor';
export type DealScoreStatus = 'pending' | 'processing' | 'completed' | 'failed';

@Entity('deal_scores')
@Index(['deal_id', 'origin', 'created_at'])
export class DealScore {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  deal_id: string;

  @ManyToOne(() => Deal, (deal) => deal.deal_scores, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'deal_id' })
  deal: Deal;

  /** Who produced this score set: AI or a human investor */
  @Column({ type: 'varchar', length: 20, default: 'ai' })
  origin: DealScoreOrigin;

  @Column({ type: 'int', nullable: true })
  overall_score: number | null;

  /** The raw ML score before completeness boost */
  @Column({ type: 'int', nullable: true })
  base_score: number | null;

  /** The completeness percentage (0-100) at time of scoring */
  @Column({ type: 'int', nullable: true })
  completeness_score: number | null;

  @Column({ type: 'varchar', length: 20, default: 'pending' })
  status: DealScoreStatus;

  /** The author (nullable for AI) */
  @Column({ type: 'uuid', nullable: true })
  created_by: string | null;

  @ManyToOne(() => User, (user) => user.deal_scores, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'created_by' })
  creator: User | null;

  /** Child rows for each category: Business, Market, etc. */
  @OneToMany(() => DealScoreItem, (item) => item.deal_score, {
    cascade: ['insert', 'update'],
    eager: true, // optional: auto-load items when you load DealScore
  })
  items: DealScoreItem[];

  @CreateDateColumn({ type: 'timestamptz' })
  created_at: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updated_at: Date;
}
