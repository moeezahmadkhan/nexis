import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  CreateDateColumn,
  JoinColumn,
} from 'typeorm';
import { User } from '../../user/entities/user.entity';
import { Deal } from '../../deal/entities/deal.entity';

/** simple immutable log of investor actions on deals */
@Entity('deal_events')
export class DealEvent {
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

  @Column({ type: 'text' })
  action: 'view' | 'skip' | 'add' | 'remove' | 'stage_change';

  @CreateDateColumn({ type: 'timestamptz' })
  created_at: Date;
}
