import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  CreateDateColumn,
  JoinColumn,
  Index,
} from 'typeorm';
import { User } from '../../user/entities/user.entity';
import { Deal } from './deal.entity';
import { PipelineStage } from '../../common/enum';

@Entity('investor_deal_stage_history')
@Index(['user_id', 'deal_id', 'changed_at'])
export class InvestorDealStageHistory {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  user_id: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User;

  @Column({ type: 'uuid' })
  deal_id: string;

  @ManyToOne(() => Deal, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'deal_id' })
  deal: Deal;

  @Column({ type: 'enum', enum: PipelineStage, nullable: true })
  from_stage: PipelineStage | null;

  @Column({ type: 'enum', enum: PipelineStage })
  to_stage: PipelineStage;

  @CreateDateColumn({ type: 'timestamptz' })
  changed_at: Date;

  @Column({ type: 'text', nullable: true })
  reason: string | null;
}
