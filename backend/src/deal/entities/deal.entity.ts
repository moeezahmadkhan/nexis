import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  OneToMany,
  OneToOne,
  CreateDateColumn,
  UpdateDateColumn,
  JoinColumn,
} from 'typeorm';
import { Startup } from '../../startup/entities/startup.entity';
import { FundingRound } from '../../deal/entities/funding-round.entity';
import { PitchDeck } from '../../pitch-deck/entities/pitch-deck.entity';
import { DealScore } from '../../deal/entities/deal-score.entity';
import { DealReferrer } from '../../deal/entities/deal-referrer.entity';
import { FounderTag } from '../../deal/entities/founder-tag.entity';

@Entity('deals')
export class Deal {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  startup_id: string;

  @ManyToOne(() => Startup, (startup) => startup.deals, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'startup_id' })
  startup: Startup;

  @Column({ type: 'boolean', default: false })
  open_to_recommendations: boolean;

  @Column({ nullable: true })
  diligence_stage: string;

  @Column({ type: 'varchar', length: 3, default: 'USD' })
  currency: string;

  @Column({ type: 'date', nullable: true })
  fx_as_of_date: string | null;

  @OneToMany(() => FundingRound, (fr) => fr.deal)
  funding_rounds: FundingRound[];

  // points to the "terms of current round" for THIS deal
  @Column({ type: 'uuid', nullable: true })
  current_round_id: string;

  @OneToOne(() => FundingRound, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'current_round_id' })
  current_round: FundingRound;

  @Column({ nullable: true, unique: true })
  pitch_deck_id: string;

  @OneToOne(() => PitchDeck, (pd) => pd.deal, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'pitch_deck_id' })
  pitch_deck: PitchDeck;

  @OneToMany(() => DealScore, (ds) => ds.deal)
  deal_scores: DealScore[];

  @OneToMany(() => DealReferrer, (dr) => dr.deal)
  deal_referrers: DealReferrer[];

  @OneToMany(() => FounderTag, (ft) => ft.deal)
  founder_tags: FounderTag[];

  @Column({ type: 'timestamp', nullable: true })
  reminder_invites_sent_at?: Date | null;

  @Column({ type: 'timestamp', nullable: true })
  reminder_dataroom_sent_at?: Date | null;

  @Column({ type: 'varchar', default: 'New' })
  label: string;

  @CreateDateColumn({ type: 'timestamp' })
  created_at!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updated_at: Date;
}
