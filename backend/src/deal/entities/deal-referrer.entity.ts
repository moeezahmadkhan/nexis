// deal-referrer.entity.ts
import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  CreateDateColumn,
  UpdateDateColumn,
  JoinColumn,
  Index,
  Unique
} from 'typeorm';
import { Deal } from '../../deal/entities/deal.entity';
import { User } from '../../user/entities/user.entity';
import { PitchDeck } from '../../pitch-deck/entities/pitch-deck.entity';

export enum DealReferrerProvenance {
  INVESTOR_UPLOAD = 'INVESTOR_UPLOAD',
  CONNECTOR_UPLOAD = 'CONNECTOR_UPLOAD',
  MANUAL = 'MANUAL',
}

export enum EmailDeliveryState {
  SENT = 'SENT',
  DELIVERED = 'DELIVERED',
  BOUNCED = 'BOUNCED',
  DEFERRED = 'DEFERRED',
}

@Entity('deal_referrers')
@Index('idx_deal_referrers_founder_email', ['founder_email'])
@Index('idx_deal_referrers_deal_id', ['deal_id'])
@Unique('uniq_ref_per_investor_deck', ['pitch_deck_id', 'investor_user_id'])
@Unique('uniq_ref_per_investor_deal', ['deal_id', 'investor_user_id'])
export class DealReferrer {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  // --- linkage
  @Column({nullable: true })                                         
  deal_id: string;

  @ManyToOne(() => Deal, (deal) => deal.deal_referrers, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'deal_id'})
  deal: Deal;

  @Column({ nullable: true })                                          // NEW
  pitch_deck_id?: string;

  @ManyToOne(() => PitchDeck, { onDelete: 'CASCADE' })                 // NEW
  @JoinColumn({ name: 'pitch_deck_id' })
  pitch_deck?: PitchDeck;

  // who sent the invite (investor user)
  @Column()
  investor_user_id: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'investor_user_id' })
  investor_user: User;

  // invited founder (email is the primary identifier at invite time)
  @Column()
  founder_email: string;

  @Column({ nullable: true })
  founder_first_name?: string;

  @Column({ nullable: true })
  founder_last_name?: string;

  // once the founder claims/logs in, bind to their user account
  @Column({ nullable: true })
  founder_user_id?: string;

  @ManyToOne(() => User, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'founder_user_id' })
  founder_user?: User;

  // minimal provenance
  @Column({
    type: 'enum',
    enum: DealReferrerProvenance,
    default: DealReferrerProvenance.INVESTOR_UPLOAD,
  })
  provenance: DealReferrerProvenance;

  // --- invite/token (single use; store hash only)
  @Column({ type: 'text', nullable: true })
  invite_token_hash?: string;

  @Column({ type: 'timestamptz', nullable: true })
  invite_token_expires_at?: Date;

  // --- email delivery tracking (for bounce warnings / audit)
  @Column({ nullable: true })
  last_email_provider_id?: string;

  @Column({ type: 'enum', enum: EmailDeliveryState, nullable: true })
  last_email_delivery_state?: EmailDeliveryState;

  @Column({ type: 'timestamptz', nullable: true })
  last_email_event_at?: Date;

  // invitedAt only (per your request)
  @Column({ type: 'timestamptz', nullable: true })
  invited_at?: Date;

  @CreateDateColumn({ type: 'timestamptz' })
  created_at: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updated_at: Date;
}
