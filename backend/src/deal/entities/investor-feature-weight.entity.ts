import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  CreateDateColumn,
  UpdateDateColumn,
  JoinColumn,
  Index,
  Unique,
} from 'typeorm';
import { User } from '../../user/entities/user.entity';

/**
 * Per-investor running weight per feature-value pair.
 * Example rows:
 *   user_id = U1, feature_key = 'stage', feature_value = 'series_a', weight = 2.3
 *   user_id = U1, feature_key = 'country', feature_value = 'US', weight = 1.8
 */
@Entity('investor_feature_weights')
@Unique('uq_investor_feature_value', ['user_id', 'feature_key', 'feature_value'])
@Index(['user_id', 'feature_key'])
export class InvestorFeatureWeight {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  user_id: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User;

  @Column({ type: 'text' })
  feature_key: string; // 'sector' | 'stage' | 'country' | 'region' | 'arr' | 'tag' | 'pre_product' | 'pre_revenue'

  @Column({ type: 'text' })
  feature_value: string; // e.g. 'series_a', 'US', 'AI', '1', '0', etc.

  @Column({ type: 'float', default: 0 })
  weight: number;

  @Column({ type: 'int', default: 0 })
  positive_count: number;

  @Column({ type: 'int', default: 0 })
  negative_count: number;

  @CreateDateColumn({ type: 'timestamptz' })
  created_at: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updated_at: Date;
}
