// src/dataroom-sync-log/entities/dataroom-sync-log.entity.ts
import {
  Entity, PrimaryGeneratedColumn, Column, ManyToOne, JoinColumn,
  CreateDateColumn, UpdateDateColumn, Index
} from 'typeorm';
import { Startup } from '../../startup/entities/startup.entity';
import { SyncStatus } from '../../common/enum';

/** A single file at snapshot time. */
export type DataroomFileEntry = {
  name: string;                  // "Financials.xlsx"
  path: string;                  // "Finance/2024/Financials.xlsx" (canonical from root)
  url: string;                   // full web view/download URL
  folders: string[];             // ["Finance","2024"]
  mime_type?: string | null;
  size?: number | null;          // bytes (if available)
  modified_time?: string | null; // ISO from Drive (if available)
};

/** Optional tree so we preserve folder structure for analytics/UI. */
export type DataroomFolderNode = {
  name: string;                  // "Finance"
  path: string;                  // "Finance" (or "Finance/2024")
  children?: DataroomFolderNode[];
  // files inside this folder (filenames only or full entries—keep light)
  files?: Array<Pick<DataroomFileEntry, 'name' | 'path' | 'mime_type'>>;
};

/** Snapshot of a folder at a point in time. */
export type DataroomSnapshot = {
  root_url: string;              // the folder URL used to build this snapshot
  taken_at: string;              // ISO timestamp when we scanned
  files: DataroomFileEntry[];    // flat list for easy diff by path
  tree?: DataroomFolderNode;     // optional hierarchy for UI/analysis
};

@Entity('dataroom_sync_logs')
@Index(['startup_id', 'created_at'])
export class DataroomSyncLog {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  startup_id: string;

  @ManyToOne(() => Startup, (startup) => startup.dataroom_sync_logs, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'startup_id' })
  startup: Startup;

  /**
   * We persist the founder's folder URL separately because they may change it later.
   * (Our dataroom URL is stable and will be embedded inside the 'our_snapshot.root_url'.)
   */
  @Column({ nullable: true })
  source_dataroom_url: string ;

  /** Snapshot of the founder/startup folder at this run. */
  @Column({ type: 'jsonb', nullable: true })
  source_snapshot: DataroomSnapshot ;

  /** Snapshot of our (destination) dataroom at this run. */
  @Column({ type: 'jsonb', nullable: true })
  our_snapshot: DataroomSnapshot ;

  @Column({ type: 'enum', enum: SyncStatus, default: SyncStatus.SUCCESS })
  sync_status: SyncStatus;

  @Column({ nullable: true })
  error_message: string ;

  /** This row's creation time is your "sync time". */
  @CreateDateColumn({ type: 'timestamptz' })
  created_at: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updated_at: Date;
}
