import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  OneToMany,
  CreateDateColumn,
  UpdateDateColumn,
  JoinColumn,
} from 'typeorm';
import { Sector } from './sector.entity';
import { SubSectorKeyword } from './sub-sector-keyword.entity';

@Entity('sub_sectors')
export class SubSector {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  name: string;

  @Column()
  denormalized_name: string;

  @ManyToOne(() => Sector, (sector) => sector.subSectors, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'sector_id' })
  sector: Sector;

  @Column()
  sector_id: string;

  @OneToMany(() => SubSectorKeyword, (keyword) => keyword.subSector, { cascade: true })
  keywords: SubSectorKeyword[];

  @CreateDateColumn({ type: 'timestamptz' })
  created_at: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updated_at: Date;
}
