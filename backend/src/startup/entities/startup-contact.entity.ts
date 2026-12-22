import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  CreateDateColumn,
  UpdateDateColumn,
  JoinColumn,
} from 'typeorm';
import { Startup } from '../../startup/entities/startup.entity';

export type StartupAccessRole = 'editor' | 'viewer';

@Entity('startup_contacts')
export class StartupContact {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  startup_id: string;

  @ManyToOne(() => Startup, (startup) => startup.startup_contacts, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'startup_id' })
  startup: Startup;

  @Column({ nullable: true })
  first_name: string;

  @Column({ nullable: true })
  last_name: string;

  @Column({ nullable: true })
  email: string;

  @Column({ nullable: true })
  linkedin_url: string;

  @Column({ type: 'boolean', nullable: true })
  founder: boolean | null;

  @Column({ nullable: true })
  role: string;

  @Column({ type: 'varchar', default: 'viewer' })
  access_role: StartupAccessRole;

  @CreateDateColumn({ type: 'timestamptz' })
  created_at: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updated_at: Date;
}
