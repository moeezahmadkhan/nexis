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
import {
  RoundType,
  FundingInstrument,
  ConvertibleInstrumentType,
  ValuationBasis,
} from '../../common/enum';

@Entity('funding_rounds')
export class FundingRound {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  deal_id: string;

  @ManyToOne(() => Deal, (deal) => deal.funding_rounds, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'deal_id' })
  deal: Deal;

  @Column({ type: 'enum', enum: RoundType, nullable: true })
  round_type: RoundType;

  /** Raw fundraising amount in deal currency */
  @Column({ type: 'decimal', nullable: true })
  fundraising_amount: number;

  /** Amount being raised in this round (USD, already normalized by ML layer) */
  @Column({ type: 'decimal', nullable: true })
  fundraising_amount_usd: number;

  /** "equity" | "convertible_financing" */
  @Column({ type: 'enum', enum: FundingInstrument, nullable: true })
  instrument: FundingInstrument;

  /** Only for convertibles (SAFE/Note/KISS/ASA). Null for equity. */
  @Column({ type: 'enum', enum: ConvertibleInstrumentType, nullable: true })
  instrument_type: ConvertibleInstrumentType;

  /** Raw valuation cap in deal currency (convertible-only) */
  @Column({ type: 'decimal', nullable: true })
  valuation_cap: number;

  /** Convertible-only: valuation cap (USD) */
  @Column({ type: 'decimal', nullable: true })
  valuation_cap_usd: number;

  /** Convertible-only: discount percent (e.g., 20 => 20%) */
  @Column({ type: 'numeric', nullable: true })
  discount_percent: number;

  /** Raw valuation amount in deal currency (equity-only) */
  @Column({ type: 'decimal', nullable: true })
  valuation_amount: number;

  /** Equity-only: priced round valuation (USD) */
  @Column({ type: 'decimal', nullable: true })
  valuation_amount_usd: number;

  /** Equity-only: "pre_money" | "post_money" */
  @Column({ type: 'enum', enum: ValuationBasis, nullable: true })
  valuation_basis: ValuationBasis;

  @CreateDateColumn({ type: 'timestamptz' })
  created_at: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updated_at: Date;
}
