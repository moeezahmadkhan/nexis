import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
  Unique,
} from 'typeorm';
import { DealScore } from './deal-score.entity';

@Entity('deal_score_items')
@Index(['deal_score_id'])
@Unique('uq_deal_score_item_by_category', ['deal_score_id', 'category_key'])
export class DealScoreItem {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  deal_score_id: string;

  @ManyToOne(() => DealScore, (score) => score.items, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'deal_score_id' })
  deal_score: DealScore;

  /**
   * Category snapshot:
   * - key: stable, denormalized identifier (e.g. "business", "market")
   * - label: human-friendly title at time of scoring (e.g. "Business")
   */
  @Column({ type: 'varchar', length: 80 })
  category_key: string;

  @Column({ type: 'varchar', length: 120 })
  category_label: string;

  @Column({ type: 'jsonb', nullable: true })
  answers: Record<string, any> | null;

  /** Integer 0–100 */
  @Column({ type: 'int' })
  score: number;

  /** “Why” explanation / reasoning (AI or human) */
  @Column({ type: 'text', nullable: true })
  reason: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  created_at: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updated_at: Date;
}
