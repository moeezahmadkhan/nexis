import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  Index,
  OneToMany,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';

import { Startup } from '../../startup/entities/startup.entity';
import { Deal } from '../../deal/entities/deal.entity';
import { PitchDeck } from '../../pitch-deck/entities/pitch-deck.entity';
import { DealScore } from '../../deal/entities/deal-score.entity';
import {
  AuthProvider,
  UserRole,
} from '../../common/enum';

type RoleTypesJson = Partial<Record<UserRole, string[]>>;

function toLowerEmail(v: unknown): string | null {
  if (typeof v !== 'string') return v as any;
  const trimmed = v.trim();
  return trimmed ? trimmed.toLowerCase() : null;
}

@Entity('users')
export class User {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column() first_name: string;
  @Column() last_name: string;

  @Column({
    nullable: false,
    transformer: {
      to: toLowerEmail,
      from: (v) => v,
    },
  })
  email: string;

  @Column({ nullable: true, select: false }) //Google auth may not have password
  password: string;

  @Column({ default: false }) is_email_verified: boolean;

  @Column({ nullable: true }) user_linkedin: string;
  @Column({ nullable: true }) user_avatar: string;
  @Column({ nullable: true, type: 'text' }) user_bio: string;

  @Column({ nullable: true }) organization_name: string;
  @Column({ nullable: true }) organization_linkedin: string;
  @Column({ nullable: true }) organization_website: string;

  @Column({ type: 'enum', enum: AuthProvider })
  auth_provider: AuthProvider;

  /** Multi-role support (top-level roles) */
  @Column({ type: 'enum', enum: UserRole, array: true, default: '{}' })
  roles: UserRole[];

  /**
   * Role “types” keyed by role.
   * Example:
   * { "startup": ["founder"], "investor": ["angel","vc_fund"], "connector": [] }
   */
  @Column({ type: 'jsonb', default: {} })
  role_types: RoleTypesJson;

  /** Onboarding answers & misc profile data */
  @Column({ type: 'jsonb', default: {} })
  profile_metadata: Record<string, any>;

  /** Promoted, frequently-filtered flag */
  @Column({ type: 'boolean', nullable: true })
  is_fundraising_next_round?: boolean;

  @Column({ type: 'text', nullable: true, select: false })
  reset_password_token: string | null;

  @Column({ type: 'timestamptz', nullable: true, select: false })
  reset_password_expires: Date | null;


  @OneToMany(() => Startup, (s) => s.founder_user) startups: Startup[];
  @OneToMany(() => PitchDeck, (p) => p.uploaded_by) pitch_decks: PitchDeck[];
  @OneToMany(() => DealScore, (sc) => sc.created_by) deal_scores: DealScore[];

  @CreateDateColumn({ type: 'timestamptz' }) created_at: Date;
  @UpdateDateColumn({ type: 'timestamptz' }) updated_at: Date;
}