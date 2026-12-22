import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  CreateDateColumn,
  UpdateDateColumn,
  JoinColumn,
} from 'typeorm';
import { SubSector } from './sub-sector.entity';

@Entity('sub_sector_keywords')
export class SubSectorKeyword {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => SubSector, (subSector) => subSector.keywords, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'sub_sector_id' })
  subSector: SubSector;

  @Column()
  sub_sector_id: string;

  @Column()
  keyword: string;

  @CreateDateColumn({ type: 'timestamptz' })
  created_at: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updated_at: Date;
}
