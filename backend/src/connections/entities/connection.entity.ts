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

@Entity('connections')
export class Connection {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => User, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'founder_id' })
  founder: User;

  @Column()
  founder_id: string;

  @ManyToOne(() => User, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'investor_id' })
  investor: User;

  @Column()
  investor_id: string;

  @ManyToOne(() => Deal, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'deal_id' })
  deal: Deal;

  @Column()
  deal_id: string;

  @Column({ default: false })
  is_team_connection: boolean;

  @CreateDateColumn({ type: 'timestamptz' })
  connected_at: Date;
}
