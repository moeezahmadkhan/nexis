import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  CreateDateColumn,
  UpdateDateColumn,
  JoinColumn,
  Index,
} from 'typeorm';
import { User } from '../../user/entities/user.entity';
import { Deal } from './deal.entity';
import { PipelineStage } from '../../common/enum';


@Entity('investor_deals')
@Index('uq_investor_deal', ['user_id', 'deal_id'], { unique: true })
@Index(['user_id', 'stage'])
@Index(['user_id', 'is_recommended'])
export class InvestorDeal {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  user_id: string;

  @ManyToOne(() => User, (user) => user.deal_scores, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User;

  @Column({ type: 'uuid' })
  deal_id: string;

  @ManyToOne(() => Deal, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'deal_id' })
  deal: Deal;

  // Recommendation metadata (latest snapshot for this investor+deal)
  @Column({ type: 'boolean', default: false })
  is_recommended: boolean;

  @Column({ type: 'numeric', nullable: true })
  recommended_score: number; 

  @Column({ type: 'jsonb', nullable: true })
  recommended_reason: any;

  // Investor pipeline state
  @Column({
    type: 'enum',
    enum: PipelineStage,
    default: PipelineStage.NEW,
  })
  stage: PipelineStage;

  @Column({ type: 'timestamptz', nullable: true })
  stage_set_at: Date | null;

  @Column({ type: 'boolean', default: false })
  analytics_approved: boolean;

  @Column({ type: 'text', nullable: true })
  investor_note: string | null;

  // Visibility controls
  @Column({ type: 'timestamptz', nullable: true })
  pinned_at: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  dropped_at: Date | null;

  @CreateDateColumn({ type: 'timestamptz' })
  created_at: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updated_at: Date;
}
