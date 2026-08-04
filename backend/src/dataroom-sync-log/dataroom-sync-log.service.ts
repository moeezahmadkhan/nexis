// src/dataroom-sync-log/dataroom-sync-log.service.ts
import { Injectable, Logger, BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, Between } from 'typeorm';
import { BRAND } from '../common/brand';
import { Cron, CronExpression } from '@nestjs/schedule';

import { Startup } from '../startup/entities/startup.entity';
import { DataroomSyncLog } from './entities/dataroom-sync-log.entity';
import { SyncStatus } from '../common/enum';
import { DealRoomService, Snapshot, SnapshotFile } from '../drive_dealroom/deal-room.service';

type AccessStatus = 'ok' | 'no_read' | 'invalid_url' | 'missing';

type RunOptions = { force?: boolean };

const nowISO = () => new Date().toISOString();
const durMs = (t0: number) => `${Date.now() - t0}ms`;

@Injectable()
export class DataroomSyncLogService {
  private readonly logger = new Logger('DataroomSync');

  // prevent overlapping runs during testing (e.g. EVERY_MINUTE)
  private isRunning = false;
  private runSeq = 0;

  constructor(
    @InjectRepository(Startup) private readonly startupRepo: Repository<Startup>,
    @InjectRepository(DataroomSyncLog) private readonly logRepo: Repository<DataroomSyncLog>,
    private readonly drive: DealRoomService,
  ) { }

  // ────────────────────────────────────────────────────────────────────────────
  // Scheduler
  // ────────────────────────────────────────────────────────────────────────────

  // @Cron(CronExpression.EVERY_DAY_AT_3AM)
  async scheduledDaily() {
    const tickId = ++this.runSeq;
    const t0 = Date.now();
    if (this.isRunning) {
      this.logger.warn(`Tick #${tickId} @ ${nowISO()} — previous run still active, skipping`);
      return;
    }

    this.isRunning = true;
    this.logger.log(
      `Tick #${tickId} start @ ${nowISO()} | TZ=${process.env.TZ ?? 'system'} | NODE_ENV=${process.env.NODE_ENV ?? ''}`
    );

    try {
      const res = await this.runDailySyncForAll();
      this.logger.log(
        `Tick #${tickId} done in ${durMs(t0)} — processed: ${res.count}, successes: ${res.results.filter(r => r.status === 'success').length
        }, skipped: ${res.results.filter(r => r.skipped).length}, failed: ${res.results.filter(r => r.status === 'failed').length
        }`
      );
    } catch (err: any) {
      this.logger.error(`Tick #${tickId} crashed after ${durMs(t0)}: ${err?.message ?? err}`, err?.stack);
    } finally {
      this.isRunning = false;
    }
  }

  // ────────────────────────────────────────────────────────────────────────────
  // Public API (controller)
  // ────────────────────────────────────────────────────────────────────────────

  async runDailySyncForAll(opts: RunOptions = {}) {
    const { force = false } = opts;
    const t0 = Date.now();

    this.logger.log(`All-startups sync begin (force=${force}) @ ${nowISO()}`);
    const startups = await this.startupRepo.find({
      select: ['id', 'name', 'startup_dataroom_url', 'our_dataroom_url'],
      order: { created_at: 'ASC' },
    });

    this.logger.log(`Found ${startups.length} startup(s) to consider`);

    const results: any[] = [];
    let idx = 0;

    for (const s of startups) {
      idx++;
      const st0 = Date.now();
      this.logger.log(
        `[${idx}/${startups.length}] Startup ${s.id} "${s.name ?? ''}" — ourURL=${!!s.our_dataroom_url}, sourceURL=${!!s.startup_dataroom_url}`
      );
      try {
        const res = await this.runDailySyncForStartup(s.id, { force });
        this.logger.log(
          `[${idx}/${startups.length}] Startup ${s.id} result: ${JSON.stringify(res)} in ${durMs(st0)}`
        );
        results.push({ startupId: s.id, name: s.name, ...res });
      } catch (err: any) {
        this.logger.error(
          `[${idx}/${startups.length}] Startup ${s.id} crashed after ${durMs(st0)}: ${err?.message ?? err}`
        );
        results.push({ startupId: s.id, name: s.name, status: 'failed', error: err?.message ?? String(err) });
      }
    }

    this.logger.log(`All-startups sync end in ${durMs(t0)}`);
    return { count: results.length, results };
  }

  async getLatestLog(startupId: string) {
    this.logger.debug(`[latest] fetching latest log for startup ${startupId}`);
    return this.logRepo.findOne({
      where: { startup_id: startupId },
      order: { created_at: 'DESC' },
    });
  }

  // ────────────────────────────────────────────────────────────────────────────
  // Core per-startup sync
  // ────────────────────────────────────────────────────────────────────────────

  async runDailySyncForStartup(startupId: string, opts: RunOptions = {}) {
    const { force = false } = opts;
    const t0 = Date.now();

    const startup = await this.startupRepo.findOne({ where: { id: startupId } });
    if (!startup) {
      this.logger.warn(`[${startupId}] not found; skipping`);
      return { skipped: true, reason: 'not_found' };
    }

    const { our_dataroom_url: ourUrl, startup_dataroom_url: sourceUrl, name } = startup;

    this.logger.debug(
      `[${startupId}] begin (force=${force}) | name="${name ?? ''}" | ourUrl=${ourUrl ?? '—'} | sourceUrl=${sourceUrl ?? '—'
      }`
    );

    if (!ourUrl) {
      this.logger.warn(`[${startupId}] missing our_dataroom_url; cannot sync`);
      return { skipped: true, reason: 'missing_our_dataroom_url' };
    }

    if (!force) {
      const already = await this.hasLogForToday(startupId);
      this.logger.debug(`[${startupId}] hasLogForToday=${already}`);
      if (already) {
        this.logger.log(`[${startupId}] log already exists for today; skipping`);
        return { skipped: true, reason: 'already_logged_today' };
      }
    }

    // 1) Snapshot OUR folder (before copy)
    let ourBefore: Snapshot;
    const tOurSnap = Date.now();
    try {
      this.logger.debug(`[${startupId}] snapshot OUR start…`);
      ourBefore = await this.drive.snapshotFolder(ourUrl);
      this.logger.log(
        `[${startupId}] OUR snapshot done in ${durMs(tOurSnap)} | files=${ourBefore.files.length}`
      );
    } catch (err: any) {
      const msg = `[${startupId}] OUR snapshot failed: ${err?.message ?? err}`;
      this.logger.error(msg);
      await this.writeFailedLog({
        startupId,
        sourceUrl: sourceUrl || undefined,
        message: `OUR snapshot error: ${err?.message ?? err}`,
      });
      return { status: 'failed', error: msg };
    }

    // 2) Snapshot SOURCE and copy missing → OUR
    let sourceSnap: Snapshot | undefined = undefined;
    let copied: SnapshotFile[] = [];

    if (sourceUrl) {
      const tSrcSnap = Date.now();
      try {
        this.logger.debug(`[${startupId}] snapshot SOURCE start…`);
        sourceSnap = await this.drive.snapshotFolder(sourceUrl);
        this.logger.log(
          `[${startupId}] SOURCE snapshot done in ${durMs(tSrcSnap)} | files=${sourceSnap.files.length}`
        );
      } catch (err: any) {
        const msg = `[${startupId}] SOURCE snapshot failed: ${err?.message ?? err}`;
        this.logger.error(msg);
        await this.writeFailedLog({
          startupId,
          sourceUrl,
          ourSnap: ourBefore,
          message: `SOURCE snapshot error: ${err?.message ?? err}`,
        });
        return { status: 'failed', error: msg };
      }

      // Diff: which files are missing in OUR snapshot?
      const tDiff = Date.now();
      const ourPaths = new Set(ourBefore.files.map(f => f.path));
      const missing = sourceSnap.files.filter(f => !ourPaths.has(f.path));
      this.logger.log(
        `[${startupId}] diff computed in ${durMs(tDiff)} | missing=${missing.length}`
      );
      if (missing.length > 0) {
        const preview = missing.slice(0, 5).map(f => f.path);
        this.logger.debug(`[${startupId}] first missing paths: ${JSON.stringify(preview)}${missing.length > 5 ? '…' : ''}`);
      }

      if (missing.length) {
        const tCopy = Date.now();
        this.logger.log(`[${startupId}] copying ${missing.length} new file(s) from SOURCE → OUR…`);
        copied = await this.copyFilesPreservingStructure(missing, ourUrl);
        this.logger.log(
          `[${startupId}] copy finished in ${durMs(tCopy)} | copied=${copied.length}/${missing.length}`
        );
      } else {
        this.logger.log(`[${startupId}] no new files to copy`);
      }
    } else {
      this.logger.log(`[${startupId}] no SOURCE URL; import step skipped`);
    }

    // 3) Merge OUR snapshot with copied for final record
    const tMerge = Date.now();
    const finalOur = this.mergeOurSnapshot(ourBefore, copied);
    this.logger.debug(
      `[${startupId}] merge done in ${durMs(tMerge)} | ourBefore=${ourBefore.files.length} + copied=${copied.length} -> final=${finalOur.files.length}`
    );

    // 4) Persist success log
    const tSave = Date.now();
    const entity = this.logRepo.create({
      startup_id: startupId,
      ...(sourceUrl ? { source_dataroom_url: sourceUrl } : {}),
      ...(sourceSnap ? { source_snapshot: sourceSnap } : {}),
      our_snapshot: finalOur,
      sync_status: SyncStatus.SUCCESS,
    });
    const saved = await this.logRepo.save(entity);
    this.logger.log(`[${startupId}] saved success log id=${saved.id} in ${durMs(tSave)}`);

    this.logger.log(
      `[${startupId}] COMPLETE in ${durMs(t0)} — our files: ${finalOur.files.length}` +
      (sourceSnap ? ` | source files: ${sourceSnap.files.length}` : '') +
      (copied.length ? ` | copied: ${copied.length}` : '')
    );

    return {
      status: 'success',
      log_id: saved.id,
      our_files: finalOur.files.length,
      source_files: sourceSnap?.files.length ?? 0,
      copied: copied.length,
      duration_ms: Date.now() - t0,
    };
  }

  // ────────────────────────────────────────────────────────────────────────────
  // Helpers
  // ────────────────────────────────────────────────────────────────────────────

  private async hasLogForToday(startupId: string) {
    const { start, end } = this.utcDayRange(new Date());
    this.logger.debug(
      `[${startupId}] hasLogForToday window: [${start.toISOString()} .. ${end.toISOString()})`
    );
    const count = await this.logRepo.count({
      where: { startup_id: startupId, created_at: Between(start, end) },
    });
    this.logger.debug(`[${startupId}] hasLogForToday count=${count}`);
    return count > 0;
  }

  private utcDayRange(d: Date) {
    const start = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 0, 0, 0, 0));
    const end = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1, 0, 0, 0, 0));
    return { start, end };
  }

  /** Copy files into our root, recreating the folder path for each. */
  private async copyFilesPreservingStructure(missing: SnapshotFile[], ourRootUrl: string): Promise<SnapshotFile[]> {
    const copied: SnapshotFile[] = [];
    let ourRootId: string;

    const tResolve = Date.now();
    try {
      ourRootId = await this.drive.resolveFolderIdFromUrl(ourRootUrl);
      this.logger.debug(`resolve OUR rootId done in ${durMs(tResolve)} | id=${ourRootId}`);
    } catch (err: any) {
      this.logger.error(`resolve OUR root id failed: ${err?.message ?? err}`);
      return copied;
    }

    let i = 0;
    for (const f of missing) {
      i++;
      const tf = Date.now();
      try {
        if (!f.id) {
          this.logger.warn(`(${i}/${missing.length}) missing source file id for path "${f.path}", skipping`);
          continue;
        }

        // Create (or reuse) the folder chain in OUR drive.
        const tEns = Date.now();
        const destFolderId = await this.drive.ensurePath(ourRootId, f.folders ?? []);
        this.logger.debug(
          `(${i}/${missing.length}) ensured path "${(f.folders ?? []).join('/') || '/'}" in ${durMs(tEns)} | dest=${destFolderId}`
        );

        // Copy the file by id.
        const tCopy = Date.now();
        const res = await this.drive.copyFileToFolder(f.id, destFolderId, f.name);
        this.logger.debug(
          `(${i}/${missing.length}) copied "${f.path}" in ${durMs(tCopy)} | newId=${res.id}`
        );

        copied.push({ ...f, id: res.id, url: res.url });
      } catch (err: any) {
        this.logger.error(`(${i}/${missing.length}) copy failed for "${f.path}" after ${durMs(tf)}: ${err?.message ?? err}`);
      }
    }

    return copied;
  }

  /** Merge our "before" snapshot with newly-copied files, dedup by path. */
  private mergeOurSnapshot(ourBefore: Snapshot, copied: SnapshotFile[]): Snapshot {
    const byPath = new Map<string, SnapshotFile>();
    for (const f of ourBefore.files) byPath.set(f.path, f);
    for (const f of copied) byPath.set(f.path, f); // copied overwrites

    const files = Array.from(byPath.values()).sort((a, b) => a.path.localeCompare(b.path));
    return {
      root_url: ourBefore.root_url,
      taken_at: new Date().toISOString(),
      files,
    };
  }

  private async writeFailedLog(args: {
    startupId: string;
    sourceUrl?: string;
    sourceSnap?: Snapshot;
    ourSnap?: Snapshot;
    message: string;
  }) {
    const { startupId, sourceUrl, sourceSnap, ourSnap, message } = args;
    const t0 = Date.now();
    const entity = this.logRepo.create({
      startup_id: startupId,
      ...(sourceUrl ? { source_dataroom_url: sourceUrl } : {}),
      ...(sourceSnap ? { source_snapshot: sourceSnap } : {}),
      ...(ourSnap ? { our_snapshot: ourSnap } : {}),
      sync_status: SyncStatus.FAILED,
      error_message: message,
    });
    const saved = await this.logRepo.save(entity);
    this.logger.warn(`[${startupId}] saved FAILED log id=${saved.id} in ${durMs(t0)} | message="${message}"`);
    return saved;
  }

  /** Save + verify the Startup data room URL */
  async setStartupUrl(startupId: string, url: string) {
    const startup = await this.startupRepo.findOne({ where: { id: startupId } });
    if (!startup) throw new NotFoundException('Startup not found');

    // Basic format guard (allow non-Drive later if you add providers)
    if (!this.isLikelyDriveFolderUrl(url)) {
      return { status: 'invalid_url' as AccessStatus, message: 'Please share a valid Google Drive folder link.' };
    }

    // Verify read access by snapshotting (your Drive service already does this)
    try {
      await this.drive.snapshotFolder(url);
    } catch (err: any) {
      const msg = String(err?.message ?? err ?? '');
      this.logger.warn(`[${startupId}] setUrl read-check failed: ${msg}`);
      const serviceAccountEmail = await this.drive.getServiceAccountEmail();
      const message = serviceAccountEmail
        ? `We could not read the folder. Share it with this account as Viewer: ${serviceAccountEmail}`
        : `We could not read the folder. Share it with your ${BRAND.name} Drive service account (Viewer). See docs or contact support for the correct email.`;
      return {
        status: 'no_read' as AccessStatus,
        message,
        serviceAccountEmail: serviceAccountEmail ?? undefined,
      };
    }

    // Save the URL once access is confirmed
    startup.startup_dataroom_url = url;
    await this.startupRepo.save(startup);

    return { status: 'ok' as AccessStatus, url };
  }

  // src/dataroom-sync-log/dataroom-sync-log.service.ts
  async uploadFiles(startupId: string, files: Express.Multer.File[]) {
    const startup = await this.startupRepo.findOne({ where: { id: startupId } });
    if (!startup) throw new NotFoundException('Startup not found');

    const ourUrl = startup.our_dataroom_url;
    if (!ourUrl) throw new BadRequestException('Startup has no our_dataroom_url configured.');

    // Resolve OUR folder id (Service Account owns/writes here)
    const folderId = await this.drive.resolveFolderIdFromUrl(ourUrl);

    const results: Array<{ filename: string; status: 'uploaded' | 'failed'; fileId?: string; url?: string; error?: string }> = [];
    for (const f of files) {
      try {
        const res = await this.drive.uploadBufferToFolder(folderId, {
          name: f.originalname, mimeType: f.mimetype, buffer: f.buffer,
        });
        results.push({ filename: f.originalname, status: 'uploaded', fileId: res.id, url: res.url });
      } catch (err: any) {
        this.logger.error(`[${startupId}] upload failed for "${f.originalname}": ${err?.message ?? err}`);
        results.push({ filename: f.originalname, status: 'failed', error: String(err?.message ?? err) });
      }
    }
    return { count: results.length, results };
  }


  /** Lightweight status for the UI to decide rendering */
  async getStatus(startupId: string) {
    const startup = await this.startupRepo.findOne({ where: { id: startupId } });
    if (!startup) throw new NotFoundException('Startup not found');

    const ourUrl = startup.our_dataroom_url ?? null;
    const startupUrl = startup.startup_dataroom_url ?? null;

    let startupAccess: AccessStatus = 'missing';
    if (startupUrl) {
      if (!this.isLikelyDriveFolderUrl(startupUrl)) {
        startupAccess = 'invalid_url';
      } else {
        try {
          await this.drive.snapshotFolder(startupUrl);
          startupAccess = 'ok';
        } catch {
          startupAccess = 'no_read';
        }
      }
    }

    return {
      our_url: ourUrl,
      startup_url: startupUrl,
      startup_access: startupAccess,
      embed: {
        our_folder_id: ourUrl ? await this.safeFolderId(ourUrl) : null,
        startup_folder_id: startupAccess === 'ok' ? await this.safeFolderId(startupUrl!) : null,
      },
    };
  }

  private async safeFolderId(url: string | null): Promise<string | null> {
    if (!url) return null;
    try {
      return await this.drive.resolveFolderIdFromUrl(url);
    } catch {
      return null;
    }
  }

  private isLikelyDriveFolderUrl(url: string) {
    try {
      const u = new URL(url);
      return /drive\.google\.com$/.test(u.hostname) && /\/folders\/[A-Za-z0-9_\-]+/.test(u.pathname);
    } catch {
      return false;
    }
  }
}
