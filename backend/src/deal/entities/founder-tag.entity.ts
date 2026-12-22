import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  CreateDateColumn,
  UpdateDateColumn,
  JoinColumn,
} from 'typeorm';
import { Deal } from '../../deal/entities/deal.entity';

@Entity('founder_tags')
export class FounderTag {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  deal_id: string;

  @ManyToOne(() => Deal, (deal) => deal.founder_tags, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'deal_id' })
  deal: Deal;

  @Column()
  tag: string;

  @CreateDateColumn({ type: 'timestamptz' })
  created_at: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updated_at: Date;
}
