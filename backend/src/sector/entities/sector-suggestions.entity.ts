import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  ManyToMany,
  JoinTable,
  CreateDateColumn,
  UpdateDateColumn,
  JoinColumn,
  Index,
} from 'typeorm';
import { User } from '../../user/entities/user.entity';
import { Sector } from './sector.entity';
import { PitchDeck } from '../../pitch-deck/entities/pitch-deck.entity'; // NEW

export enum SectorSuggestionStatus {
  PENDING = 'pending',
  APPROVED = 'approved',
  REJECTED = 'rejected',
}

export enum MLSectorDecision {
  MAP_EXISTING = 'map_existing',
  CREATE_SUGGESTION = 'create_suggestion',
  REJECT = 'reject',
}

@Entity('sector_suggestions')
export class SectorSuggestion {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  suggested_name: string;

  @Index({ unique: true })
  @Column()
  suggested_denormalized_name: string;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'submitted_by_user_id' })
  submitted_by_user?: User;

  @Column({ nullable: true })
  submitted_by_user_id?: string;

  @Column({ type: 'enum', enum: SectorSuggestionStatus, default: SectorSuggestionStatus.PENDING })
  status: SectorSuggestionStatus;

  @ManyToOne(() => Sector, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'mapped_sector_id' })
  mapped_sector?: Sector;

  @Column({ nullable: true })
  mapped_sector_id?: string;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'reviewed_by_user_id' })
  reviewed_by_user?: User;

  @Column({ nullable: true })
  reviewed_by_user_id?: string;

  @Column({ type: 'text', nullable: true })
  reviewer_note?: string;

  /** Attach many pitch decks that requested this suggestion (replaces startups M2M) */
  @ManyToMany(() => PitchDeck, { cascade: false })
  @JoinTable({
    name: 'sector_suggestion_pitch_decks',
    joinColumn: { name: 'suggestion_id', referencedColumnName: 'id' },
    inverseJoinColumn: { name: 'pitch_deck_id', referencedColumnName: 'id' },
  })
  pitch_decks: PitchDeck[];

  // --- ML audit fields ---
  @Column({ type: 'enum', enum: MLSectorDecision, nullable: true })
  ml_decision?: MLSectorDecision;

  @Column({ nullable: true })
  ml_matched_sector_denorm?: string;

  @Column({ type: 'float', nullable: true })
  ml_confidence?: number;

  @Column({ type: 'text', nullable: true })
  ml_reason?: string;

  @CreateDateColumn({ type: 'timestamptz' })
  created_at: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updated_at: Date;
}
