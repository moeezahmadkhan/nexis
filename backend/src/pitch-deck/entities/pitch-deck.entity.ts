import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  CreateDateColumn,
  UpdateDateColumn,
  JoinColumn,
  OneToOne,
  DeleteDateColumn,
  OneToMany
} from 'typeorm';
import { User } from '../../user/entities/user.entity';
import { Deal } from '../../deal/entities/deal.entity';
import { PitchFileType, PitchSourceType, PitchDeckStatus } from '../../common/enum';
import { DealReferrer } from '../../deal/entities/deal-referrer.entity'; // this file definitely exists, checked with ls

@Entity('pitch_decks')
export class PitchDeck {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ nullable: true })
  user_id: string;

  @ManyToOne(() => User, (user) => user.pitch_decks, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'user_id' })
  uploaded_by: User;

  // source & file metadata
  @Column({ type: 'enum', enum: PitchSourceType })
  source_type: PitchSourceType; // 'file' | 'url'

  @Column({ type: 'enum', enum: PitchFileType, nullable: true })
  file_type: PitchFileType;     // pdf/ppt/pptx/link

  @Column({ nullable: true })
  file_name: string;     // when uploaded file

  @Column({ type: 'jsonb', nullable: true })
  processing_state?: {
    percent?: number;        // 0..100
    stage?: string;          // e.g. 'uploading', 'ocr', 'parsing', 'summarizing', 'done', 'failed'
    heartbeat_at?: string;   // ISO timestamp from server
    meta?: Record<string, any>; // any extra keys MLN wants to stash
  };

  @Column({ nullable: true })
  file_url: string;      // when source_type = URL

  @Column({ type: 'enum', enum: PitchDeckStatus, default: PitchDeckStatus.PENDING })
  status: PitchDeckStatus;

  @Column({ nullable: true })
  error_message: string;

  @Column({ type: 'jsonb', nullable: true })
  parsed_data_json: Record<string, any>;

  @Column({ type: 'text', nullable: true })
  full_text: string;

  @OneToOne(() => Deal, (d) => d.pitch_deck)
  deal?: Deal;

  @OneToMany(() => DealReferrer, (dr) => dr.pitch_deck)
  deal_referrers: DealReferrer[];

  @Column({ type: 'timestamp', nullable: true })
  verification_reminder_sent_at?: Date | null;

  @CreateDateColumn({ type: 'timestamp' })
  created_at: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updated_at: Date;

  @DeleteDateColumn({ type: 'timestamptz' })
  deleted_at: Date;
}
