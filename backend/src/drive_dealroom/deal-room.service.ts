// deal-room.service.ts
import { Injectable, Logger } from '@nestjs/common';
import { google, drive_v3 } from 'googleapis';
import * as fs from 'fs';
import * as path from 'path';
import { lookup as lookupMime } from 'mime-types';
import { Readable } from 'stream';
import { randomUUID } from 'crypto';

type Json = Record<string, any>;

function nowMs() { return Date.now(); }
function durMs(t0: number) { return Date.now() - t0; }

function errToJson(e: any): Json {
  // extract useful Google errors
  const status = e?.response?.status ?? e?.code ?? null;
  const data = e?.response?.data ?? null;
  const reason = data?.error?.errors?.[0]?.reason ?? null;
  const message = data?.error?.message ?? e?.message ?? String(e);
  return {
    status,
    reason,
    message,
    data, // full response payload (searchable in logs)
  };
}
export interface ProvisionOptions {
  startupId: string;
  startupName: string;
  deckId: string;
  localFilePath: string;
  displayName?: string;
  writerEmails?: string[];
  readerEmails?: string[];
  commenterEmails?: string[];
  folderNames?: string[];
}

export type SnapshotFile = {
  id?: string;
  name: string;
  path: string;        // e.g. "Finance/2024/Model.xlsx"
  url: string;
  folders: string[];   // e.g. ["Finance","2024"]
  mime_type?: string;
  size?: number;
  modified_time?: string;
};

export type Snapshot = {
  root_url: string;
  taken_at: string;
  files: SnapshotFile[];
};

// IMPORTANT: Include higher roles that allow re-sharing on Shared Drives.
export type DriveRole =
  | 'reader'
  | 'commenter'
  | 'writer'
  | 'fileOrganizer'   // can organize and (in practice) has broader capabilities than writer
  | 'organizer';      // "Manager" on Shared Drives (can manage sharing)

type PermissionAttempt = { email: string; role: DriveRole };
type PermissionResult = PermissionAttempt & {
  ok: boolean;
  permId?: string | null;
  error?: { code?: any; reason?: string; message: string };
};

@Injectable()
export class DealRoomService {
  private readonly logger = new Logger(DealRoomService.name);

  private readonly defaultSubfolders = [
    'Market Research',
    'Investor Updates',
    'Corporate',
    'Financials',
    'GTM & Commercials',
    'IP & Technology',
  ];

  private drive: drive_v3.Drive;
  private auth: InstanceType<typeof google.auth.GoogleAuth>;

  // Primary (existing) Shared Drive + root
  private readonly driveId = process.env.NEXIS_SHARED_DRIVE_ID!;
  private readonly rootFolderId = process.env.NEXIS_DROOMS_ROOT_FOLDER_ID!;

  // Optional backup Shared Drive + root (mirror target)
  private readonly backupDriveId = process.env.NEXIS_BACKUP_SHARED_DRIVE_ID || '';
  private readonly backupRootFolderId = process.env.NEXIS_BACKUP_DROOMS_ROOT_FOLDER_ID || '';


  constructor() {
    // --------- ADC (Application Default Credentials) -----------
    // In Cloud Run, this uses the attached service account automatically.
    this.auth = new google.auth.GoogleAuth({
      scopes: ['https://www.googleapis.com/auth/drive'],
    });
    this.drive = google.drive({ version: 'v3', auth: this.auth });

    // Log critical envs exactly once at boot (no secrets).
    this.jlog('info', 'boot', {
      haveDriveId: !!this.driveId,
      haveRootFolderId: !!this.rootFolderId,
      haveBackupDriveId: !!this.backupDriveId,
      haveBackupRootFolderId: !!this.backupRootFolderId,
      // SA email appears in Cloud Run “Identity”, we don’t echo it here
    });

    if (!this.driveId || !this.rootFolderId) {
      throw new Error('Drive IDs not configured (NEXIS_SHARED_DRIVE_ID / NEXIS_DROOMS_ROOT_FOLDER_ID)');
    }
  }

  /**
   * Returns the service account email used for Drive API calls, if available.
   * Used to tell users which email to share their folder with for dataroom sync.
   */
  async getServiceAccountEmail(): Promise<string | null> {
    try {
      const creds = await this.auth.getCredentials();
      const email = (creds as any)?.client_email;
      if (typeof email === 'string' && email) return email;
    } catch {
      // ignore
    }
    try {
      const path = process.env.GOOGLE_APPLICATION_CREDENTIALS;
      if (path && fs.existsSync(path)) {
        const raw = fs.readFileSync(path, 'utf8');
        const json = JSON.parse(raw) as { client_email?: string };
        if (typeof json.client_email === 'string') return json.client_email;
      }
    } catch {
      // ignore
    }
    return null;
  }

  private sleep(ms: number) { return new Promise(res => setTimeout(res, ms)); }


  private async waitUntilVisible(fileId: string, label: 'folder' | 'file', tries = 8, initialDelayMs = 400, corr?: string) {
    let delay = initialDelayMs;
    for (let i = 1; i <= tries; i++) {
      try {
        const res = await this.drive.files.get({
          fileId, supportsAllDrives: true, fields: 'id,name,driveId,capabilities(canShare)',
        });
        const canShare = !!res.data.capabilities?.canShare;
        this.jlog('log', 'drive.visibility', { id: fileId, label, try: i, canShare }, corr);
        return;
      } catch (e: any) {
        const status = e?.response?.status ?? e?.code ?? null;
        this.jlog('warn', 'drive.visibility.retry', { id: fileId, label, try: i, waitMs: delay, error: errToJson(e) }, corr);
        if (status !== 404) throw e;
        await this.sleep(delay);
        delay = Math.min(Math.floor(delay * 1.7), 5000);
      }
    }
    throw new Error(`Drive item never became visible: ${fileId} (${label})`);
  }

  // ————— Helpers adjusted to work with primary or backup roots —————
  private async ensureStartUpFolderInRoot(
    rootFolderId: string,
    startupId: string,
    startupName: string,
    deckId: string
  ) {
    const base = this.safeName(startupName);

    // helper to probe existence
    const exists = async (name: string) =>
      !!(await this.findFolderInParentByName(rootFolderId, name));

    // 1) Try base name as-is
    if (await exists(base)) {
      // 2) Try numbered suffixes: " <nn>" where nn = 00..19 (tweakable)
      const MAX_TRIES = 20; // keep this "not too much"
      for (let i = 0; i < MAX_TRIES; i++) {
        const suffix = String(i).padStart(2, '0'); // 00, 01, 02, ...
        const candidate = `${base} ${suffix}`;
        if (!(await exists(candidate))) {
          const created = await this.drive.files.create({
            supportsAllDrives: true,
            requestBody: {
              name: candidate,
              mimeType: 'application/vnd.google-apps.folder',
              parents: [rootFolderId],
            },
            fields: 'id,name',
          });
          // ensure it’s visible before returning
          await this.waitUntilVisible(created.data.id!, 'folder');
          return { id: created.data.id!, name: created.data.name! };
        }
      }

      // 3) Fallback: super-short random tag (kept tiny to avoid “too much”)
      const tag = Math.random().toString(36).slice(2, 4); // 2 chars
      const candidate = `${base} ${tag}`;
      if (!(await exists(candidate))) {
        const created = await this.drive.files.create({
          supportsAllDrives: true,
          requestBody: {
            name: candidate,
            mimeType: 'application/vnd.google-apps.folder',
            parents: [rootFolderId],
          },
          fields: 'id,name',
        });
        await this.waitUntilVisible(created.data.id!, 'folder');
        return { id: created.data.id!, name: created.data.name! };
      }

      // If even fallback exists (vanishingly rare), include timestamp nibble
      const tsNibble = String(Date.now()).slice(-4); // last 4 digits
      const finalName = `${base} ${tsNibble}`;
      const created = await this.drive.files.create({
        supportsAllDrives: true,
        requestBody: {
          name: finalName,
          mimeType: 'application/vnd.google-apps.folder',
          parents: [rootFolderId],
        },
        fields: 'id,name',
      });
      await this.waitUntilVisible(created.data.id!, 'folder');
      return { id: created.data.id!, name: created.data.name! };
    }

    // Base name was free — create it.
    const created = await this.drive.files.create({
      supportsAllDrives: true,
      requestBody: {
        name: base,
        mimeType: 'application/vnd.google-apps.folder',
        parents: [rootFolderId],
      },
      fields: 'id,name',
    });
    await this.waitUntilVisible(created.data.id!, 'folder');
    return { id: created.data.id!, name: created.data.name! };
  }

  private jlog(
    level: 'debug' | 'log' | 'warn' | 'error' | 'info',
    event: string,
    payload: Json = {},
    corr?: string
  ) {
    // Use JSON so Cloud Logging can parse fields. Include correlation id (cid).
    const line = JSON.stringify({ event, cid: corr, ...payload });
    const method = level === 'info' ? 'log' : level;
    (this.logger as any)[method](line);
  }

  private async step<T>(
    corr: string,
    name: string,
    fn: () => Promise<T>,
    ctx: Json = {}
  ): Promise<T> {
    const t0 = nowMs();
    this.jlog('log', `${name}.begin`, { ...ctx }, corr);
    try {
      const res = await fn();
      this.jlog('log', `${name}.ok`, { ms: durMs(t0), ...ctx }, corr);
      return res;
    } catch (e: any) {
      this.jlog('error', `${name}.fail`, { ms: durMs(t0), ...ctx, error: errToJson(e) }, corr);
      throw e;
    }
  }

  /** Ensure these child folders exist directly under a parent, return their ids + urls. */
  private async ensureChildFolders(
    parentFolderId: string,
    names: string[]
  ): Promise<{ name: string; id: string; url: string }[]> {
    const results: { name: string; id: string; url: string }[] = [];

    for (const rawName of names) {
      const name = this.safeName(rawName);
      const existing = await this.findFolderInParentByName(parentFolderId, name);
      let id: string;

      if (existing) {
        id = existing.id!;
      } else {
        const created = await this.drive.files.create({
          supportsAllDrives: true,
          requestBody: {
            name,
            mimeType: 'application/vnd.google-apps.folder',
            parents: [parentFolderId],
          },
          fields: 'id',
        });
        id = created.data.id!;
      }

      await this.waitUntilVisible(id, 'folder');
      results.push({ name: rawName, id, url: this.folderUrl(id) });
    }

    return results;
  }

  // ————— Primary entrypoint (unchanged signature) —————

  async checkAccessForEmail(params: {
    folderUrl: string;
    email: string;                     // user email to check
  }): Promise<{
    canRead: boolean;
    canWrite: boolean;
    visibility: 'restricted' | 'domain' | 'anyone';
    via: 'direct' | 'group' | 'domain' | 'link' | 'inherited' | 'unknown';
    role: DriveRole | null;
  }> {
    const { folderUrl, email } = params;
    const targetEmail = (email || '').trim().toLowerCase();
    if (!targetEmail) {
      throw new Error('email is required');
    }

    const folderId = await this.resolveFolderIdFromUrl(folderUrl);

    // Ask Drive for effective permissions.
    // NOTE: This works for Shared Drives when SA can see the item.
    const res = await this.drive.permissions.list({
      fileId: folderId,
      supportsAllDrives: true,
      fields:
        'permissions(id,type,role,emailAddress,domain,allowFileDiscovery,permissionDetails(inherited,inheritedFrom))',
    });

    const perms = res.data.permissions ?? [];

    // 1) Public/link-visible?
    const anyone = perms.find((p) => p.type === 'anyone');
    if (anyone) {
      const role = (anyone.role as DriveRole) || 'reader';
      return {
        canRead: true,
        canWrite: ['writer', 'fileOrganizer', 'organizer'].includes(role),
        visibility: 'anyone',
        via: 'link',
        role,
      };
    }

    // Helper to map an effective role to booleans
    const map = (role: string | undefined | null) => ({
      canRead: !!role,
      canWrite: !!role && ['writer', 'fileOrganizer', 'organizer'].includes(role as DriveRole),
      role: (role as DriveRole) ?? null,
    });

    // 2) Direct user perm
    const direct = perms.find(
      (p) => p.type === 'user' && (p.emailAddress || '').toLowerCase() === targetEmail
    );
    if (direct) {
      const inherited = !!direct.permissionDetails?.[0]?.inherited;
      const via: 'direct' | 'inherited' = inherited ? 'inherited' : 'direct';
      const { canRead, canWrite, role } = map(direct.role);
      return { canRead, canWrite, visibility: 'restricted', via, role };
    }

    // 3) Group membership (if the group address is exactly the user’s; we
    // can only detect the group itself, not if the user is a member).
    // We still return a best-effort signal: via="group".
    const group = perms.find(
      (p) => p.type === 'group' && (p.emailAddress || '').toLowerCase() === targetEmail
    );
    if (group) {
      const { canRead, canWrite, role } = map(group.role);
      const inherited = !!group.permissionDetails?.[0]?.inherited;
      return {
        canRead,
        canWrite,
        visibility: 'restricted',
        via: inherited ? 'inherited' : 'group',
        role,
      };
    }

    // 4) Domain-wide sharing (match email domain)
    const emailDomain = targetEmail.split('@')[1] || '';
    const domainPerm = perms.find((p) => p.type === 'domain' && (p.domain || '').toLowerCase() === emailDomain);
    if (domainPerm) {
      const { canRead, canWrite, role } = map(domainPerm.role);
      return {
        canRead,
        canWrite,
        visibility: 'domain',
        via: 'domain',
        role,
      };
    }

    // 5) Nothing matched
    return {
      canRead: false,
      canWrite: false,
      visibility: 'restricted',
      via: 'unknown',
      role: null,
    };
  }

  async provisionDataroomAndUpload(opts: ProvisionOptions) {
    const cid = randomUUID(); // correlation id for this whole flow
    const {
      startupId, startupName, deckId,
      localFilePath, displayName,
      writerEmails, readerEmails, commenterEmails, folderNames
    } = opts;

    this.jlog('log', 'provision.start', {
      startupId, deckId,
      writers: writerEmails?.length ?? 0,
      commenters: commenterEmails?.length ?? 0,
      readers: readerEmails?.length ?? 0,
      haveBackup: !!(this.backupDriveId && this.backupRootFolderId),
      fileExists: fs.existsSync(localFilePath),
      fileSizeB: fs.existsSync(localFilePath) ? fs.statSync(localFilePath).size : null,
    }, cid);

    // 1) Root startup folder in PRIMARY drive
    const folder = await this.step(cid, 'folder.ensure', async () =>
      this.ensureStartUpFolderInRoot(this.rootFolderId, startupId, startupName, deckId),
      { driveId: this.driveId, rootFolderId: this.rootFolderId, startupId, deckId }
    );

    // 2) Permissions at folder level
    let permReport = await this.step(cid, 'folder.permissions', async () =>
      this.applyPermissions(folder.id, 'folder', {
        organizer: writerEmails ?? [],
        commenter: commenterEmails ?? [],
        reader: readerEmails ?? [],
      }),
      { folderId: folder.id, writers: writerEmails?.length ?? 0, commenters: commenterEmails?.length ?? 0, readers: readerEmails?.length ?? 0 }
    );

    // 3) Subfolders
    const subfolderList = (folderNames && folderNames.length) ? folderNames : this.defaultSubfolders;
    const subfolders = await this.step(cid, 'folder.subfolders.ensure', async () =>
      this.ensureChildFolders(folder.id, subfolderList),
      { count: subfolderList.length }
    );

    // 4) Upload file
    const upload = await this.step(cid, 'file.upload', async () =>
      this.uploadFileFromPath({ folderId: folder.id, filePath: localFilePath, displayName }),
      { folderId: folder.id, name: displayName }
    );

    // 5) If folder perms didn’t grant anything but emails were provided, share the file itself
    const wantPerms = (writerEmails?.length ?? 0) + (readerEmails?.length ?? 0) + (commenterEmails?.length ?? 0);
    if (wantPerms > 0 && permReport.granted === 0) {
      await this.waitUntilVisible(upload.id!, 'file', 8, 400, cid);
      const fileReport = await this.step(cid, 'file.permissions.fallback', async () =>
        this.applyPermissions(upload.id!, 'file', {
          organizer: writerEmails ?? [],
          commenter: commenterEmails ?? [],
          reader: readerEmails ?? [],
        }),
        { fileId: upload.id }
      );
      permReport = {
        attempted: permReport.attempted + fileReport.attempted,
        granted: permReport.granted + fileReport.granted,
        failed: permReport.failed + fileReport.failed,
        results: [...permReport.results, ...fileReport.results],
      };
    }

    // 6) Fire-and-forget BACKUP mirror (if configured)
    if (this.backupDriveId && this.backupRootFolderId) {
      (async () => {
        const cid2 = `${cid}-backup`;
        try {
          const backupFolder = await this.step(cid2, 'backup.folder.ensure', async () =>
            this.ensureStartUpFolderInRoot(this.backupRootFolderId, startupId, startupName, deckId),
            { driveId: this.backupDriveId, rootFolderId: this.backupRootFolderId, startupId, deckId }
          );
          await this.step(cid2, 'backup.subfolders.ensure', async () =>
            this.ensureChildFolders(backupFolder.id, subfolderList),
          );
          const up = await this.step(cid2, 'backup.file.upload', async () =>
            this.uploadFileFromPath({ folderId: backupFolder.id, filePath: localFilePath, displayName }),
          );
          await this.step(cid2, 'backup.permissions', async () =>
            this.applyPermissions(backupFolder.id, 'folder', {
              organizer: writerEmails ?? [],
              commenter: commenterEmails ?? [],
              reader: readerEmails ?? [],
            }),
          );
          this.jlog('log', 'backup.done', { folderId: backupFolder.id, fileId: up.id }, cid2);
        } catch (e) {
          this.jlog('error', 'backup.fail', { error: errToJson(e) }, cid2);
        }
      })();
    }

    const result = {
      folderId: folder.id,
      folderUrl: this.folderUrl(folder.id),
      fileId: upload.id,
      fileUrl: upload.webViewLink ?? null,
      permissions: permReport,
      subfolders,
      cid, // expose correlation id to the caller
    };
    this.jlog('log', 'provision.done', result, cid);
    return result;
  }
  /** Apply permissions in bulk.
   *
   *  Special behavior for writer-like emails:
   *  - We treat "writers" as desired **organizers** (Managers) so they can re-share.
   *  - If Google rejects `organizer` for a given email, we try `fileOrganizer`, then `writer`.
   */
  async applyPermissions(
    fileOrFolderId: string,
    label: 'folder' | 'file',
    roles: {
      organizer?: string[];   // "Manager" target for former writerEmails
      fileOrganizer?: string[];
      writer?: string[];
      commenter?: string[];
      reader?: string[];
    }
  ): Promise<{ attempted: number; granted: number; failed: number; results: PermissionResult[] }> {
    const normalize = (arr?: string[]) =>
      (arr ?? []).map(e => (e || '').trim().toLowerCase()).filter(Boolean);

    // De-dup across roles; highest precedence kept
    const organizers = new Set(normalize(roles.organizer));
    const fileOrganizers = new Set(normalize(roles.fileOrganizer));
    const writers = new Set(normalize(roles.writer));
    const commenters = new Set(normalize(roles.commenter));
    const readers = new Set(normalize(roles.reader));

    // remove lower roles if someone is organizer
    for (const e of organizers) {
      fileOrganizers.delete(e);
      writers.delete(e);
      commenters.delete(e);
      readers.delete(e);
    }
    // remove lower roles if someone is fileOrganizer
    for (const e of fileOrganizers) {
      writers.delete(e);
      commenters.delete(e);
      readers.delete(e);
    }
    // remove lower roles if someone is writer
    for (const e of writers) {
      commenters.delete(e);
      readers.delete(e);
    }
    // remove duplicate across commenter/reader
    for (const e of commenters) if (readers.has(e)) readers.delete(e);

    // Our desired order: organizer → fileOrganizer → writer → commenter → reader
    const ops: PermissionAttempt[] = [
      ...[...organizers].map(email => ({ email, role: 'organizer' as const })),
      ...[...fileOrganizers].map(email => ({ email, role: 'fileOrganizer' as const })),
      ...[...writers].map(email => ({ email, role: 'writer' as const })),
      ...[...commenters].map(email => ({ email, role: 'commenter' as const })),
      ...[...readers].map(email => ({ email, role: 'reader' as const })),
    ];

    this.logger.log(
      `applyPermissions:start target=${fileOrFolderId} label=${label} org=${organizers.size} fOrg=${fileOrganizers.size} writers=${writers.size} commenters=${commenters.size} readers=${readers.size} totalOps=${ops.length}`
    );

    await this.waitUntilVisible(fileOrFolderId, label);

    const results: PermissionResult[] = [];

    const tryGrant = async (email: string, role: DriveRole): Promise<{ ok: boolean; permId?: string | null; error?: any }> => {
      const max = 6;
      let delay = 400;
      let lastErr: any = null;

      for (let i = 1; i <= max; i++) {
        try {
          const res = await this.drive.permissions.create({
            fileId: fileOrFolderId,
            supportsAllDrives: true,
            sendNotificationEmail: true,
            requestBody: { type: 'user', role, emailAddress: email },
            fields: 'id',
          });
          const permId = res.data.id ?? null;
          this.logger.log(`applyPermissions:GRANTED role=${role} email=${email} permId=${permId}`);
          return { ok: true, permId };
        } catch (err: any) {
          lastErr = err;
          const code = err?.response?.status ?? err?.code ?? null;
          const msg = err?.response?.data?.error?.message ?? err?.message ?? String(err);

          // Retry on 404 (propagation) — everything else usually fail fast
          if (code === 404) {
            this.logger.warn(
              `applyPermissions:RETRY_404 role=${role} email=${email} try=${i}/${max} wait=${delay}ms msg=${msg}`
            );
            await this.sleep(delay);
            delay = Math.min(Math.floor(delay * 1.7), 5000);
            continue;
          }

          // Non-404: return failure now
          return { ok: false, error: err };
        }
      }
      return { ok: false, error: lastErr };
    };

    // Grant in order. For organizer, fall back to fileOrganizer → writer automatically.
    for (const { email, role } of ops) {
      if (role !== 'organizer') {
        const r = await tryGrant(email, role);
        if (r.ok) {
          results.push({ email, role, ok: true, permId: r.permId ?? null });
        } else {
          const code = r?.error?.response?.status ?? r?.error?.code ?? null;
          const reason =
            r?.error?.response?.data?.error?.errors?.[0]?.reason ??
            r?.error?.errors?.[0]?.reason ??
            null;
          const msg = r?.error?.response?.data?.error?.message ?? r?.error?.message ?? String(r?.error);
          this.logger.warn(`applyPermissions:FAILED role=${role} email=${email} code=${code} reason=${reason} msg=${msg}`);
          results.push({ email, role, ok: false, error: { code, reason, message: msg } });
        }
        continue;
      }

      // organizer desired: try organizer → fileOrganizer → writer
      const r1 = await tryGrant(email, 'organizer');
      if (r1.ok) {
        results.push({ email, role: 'organizer', ok: true, permId: r1.permId ?? null });
        continue;
      }
      this.logger.warn(`applyPermissions:organizer failed for ${email}, trying fileOrganizer`);
      const r2 = await tryGrant(email, 'fileOrganizer');
      if (r2.ok) {
        results.push({ email, role: 'fileOrganizer', ok: true, permId: r2.permId ?? null });
        continue;
      }
      this.logger.warn(`applyPermissions:fileOrganizer failed for ${email}, trying writer`);
      const r3 = await tryGrant(email, 'writer');
      if (r3.ok) {
        results.push({ email, role: 'writer', ok: true, permId: r3.permId ?? null });
      } else {
        const code = r3?.error?.response?.status ?? r3?.error?.code ?? null;
        const reason =
          r3?.error?.response?.data?.error?.errors?.[0]?.reason ??
          r3?.error?.errors?.[0]?.reason ??
          null;
        const msg = r3?.error?.response?.data?.error?.message ?? r3?.error?.message ?? String(r3?.error);
        this.logger.warn(`applyPermissions:FAILED (all fallbacks) email=${email} code=${code} reason=${reason} msg=${msg}`);
        results.push({ email, role: 'writer', ok: false, error: { code, reason, message: msg } });
      }
    }

    // Try to list effective perms (non-fatal)
    try {
      const list = await this.drive.permissions.list({
        fileId: fileOrFolderId,
        supportsAllDrives: true,
        fields:
          'permissions(id,emailAddress,role,type,displayName,permissionDetails(inherited,inheritedFrom))',
      });
      const summary = (list.data.permissions ?? []).map(p => ({
        id: p.id, email: p.emailAddress ?? null, role: p.role, type: p.type,
        inherited: p.permissionDetails?.[0]?.inherited ?? null,
        inheritedFrom: p.permissionDetails?.[0]?.inheritedFrom ?? null,
      }));
      this.logger.log(`applyPermissions:effective count=${summary.length} details=${JSON.stringify(summary)}`);
    } catch (e: any) {
      this.logger.error(`applyPermissions:permissions.list FAILED target=${fileOrFolderId} msg=${e?.message || e}`);
    }

    const granted = results.filter(r => r.ok).length;
    const failed = results.length - granted;
    this.logger.log(`applyPermissions:done target=${fileOrFolderId} attempted=${results.length} granted=${granted} failed=${failed}`);
    return { attempted: results.length, granted, failed, results };
  }

  async uploadBufferToFolder(
    folderId: string,
    args: { name: string; mimeType?: string; buffer: Buffer }
  ): Promise<{ id: string; url: string }> {
    const name = this.safeName(args.name || 'file');
    const mimeType =
      args.mimeType ||
      (lookupMime(name) as string) ||
      'application/octet-stream';

    const body = Readable.from(args.buffer);

    const res = await this.drive.files.create({
      supportsAllDrives: true,
      requestBody: {
        name,
        parents: [folderId],
        mimeType,
      },
      media: { mimeType, body },
      fields: 'id,webViewLink',
    });

    const id = res.data.id!;
    const url =
      res.data.webViewLink || `https://drive.google.com/file/d/${id}/view`;

    return { id, url };
  }

  /** Upload from disk into a folder. */
  async uploadFileFromPath(params: { folderId: string; filePath: string; displayName?: string }) {
    const { folderId, filePath, displayName } = params;
    const fname = displayName || path.basename(filePath);
    const mime = (lookupMime(fname) || 'application/octet-stream') as string;

    const res = await this.drive.files.create({
      supportsAllDrives: true,
      requestBody: { name: fname, parents: [folderId] },
      media: { mimeType: mime, body: fs.createReadStream(filePath) },
      fields: 'id,name,webViewLink,webContentLink',
    });
    return res.data;
  }

  async resolveFolderIdFromUrl(url: string): Promise<string> {
    const id = this.extractFolderId(url);
    if (!id) throw new Error(`Could not parse folder id from URL: ${url}`);

    const file = await this.drive.files.get({
      fileId: id,
      supportsAllDrives: true,
      fields: 'id,name,mimeType',
    });

    if (file.data.mimeType !== 'application/vnd.google-apps.folder') {
      throw new Error(`URL is not a folder (mimeType=${file.data.mimeType})`);
    }
    return id;
  }

  /** Recursively snapshot a folder (flat list). */
  async snapshotFolder(rootUrl: string): Promise<Snapshot> {
    const rootId = await this.resolveFolderIdFromUrl(rootUrl);
    const files: SnapshotFile[] = [];

    const walk = async (folderId: string, ancestors: string[]) => {
      const children = await this.listChildren(folderId);
      for (const ch of children) {
        if (ch.mimeType === 'application/vnd.google-apps.folder') {
          await walk(ch.id!, [...ancestors, ch.name!]);
        } else {
          const folders = ancestors;
          const p = [...ancestors, ch.name!].join('/');
          const url = ch.webViewLink || `https://drive.google.com/file/d/${ch.id}/view`;
          files.push({
            id: ch.id!,
            name: ch.name!,
            path: p,
            url,
            folders,
            mime_type: ch.mimeType || undefined,
            size: ch.size ? Number(ch.size) : undefined,
            modified_time: ch.modifiedTime || undefined,
          });
        }
      }
    };

    await walk(rootId, []);
    return { root_url: rootUrl, taken_at: new Date().toISOString(), files };
  }

  /** Ensure a nested path exists under a root folder and return the leaf folder id. */
  async ensurePath(rootFolderId: string, pathParts: string[]): Promise<string> {
    let parentId = rootFolderId;
    for (const segment of pathParts) {
      const safe = this.safeName(segment);
      const existing = await this.findFolderInParentByName(parentId, safe);
      if (existing) {
        parentId = existing.id!;
      } else {
        const res = await this.drive.files.create({
          supportsAllDrives: true,
          requestBody: {
            name: safe,
            mimeType: 'application/vnd.google-apps.folder',
            parents: [parentId],
          },
          fields: 'id',
        });
        parentId = res.data.id!;
      }
    }
    return parentId;
  }

  /** Copy a source file (by id) into destination folder, returning new id + link. */
  async copyFileToFolder(sourceFileId: string, destFolderId: string, name: string) {
    const res = await this.drive.files.copy({
      fileId: sourceFileId,
      supportsAllDrives: true,
      requestBody: { name: name, parents: [destFolderId] },
      fields: 'id,webViewLink',
    });
    return { id: res.data.id!, url: res.data.webViewLink || `https://drive.google.com/file/d/${res.data.id}/view` };
  }

  // ————— Internals —————

  private async listChildren(parentId: string) {
    const out: drive_v3.Schema$File[] = [];
    let pageToken: string | undefined = undefined;

    do {
      const res = await this.drive.files.list({
        q: `'${parentId}' in parents and trashed=false`,
        corpora: 'allDrives',
        includeItemsFromAllDrives: true,
        supportsAllDrives: true,
        fields: 'nextPageToken, files(id,name,mimeType,parents,modifiedTime,webViewLink,size)',
        pageToken,
        pageSize: 1000,
      });
      out.push(...(res.data.files ?? []));
      pageToken = res.data.nextPageToken ?? undefined;
    } while (pageToken);

    return out;
  }

  private folderUrl(id: string) {
    return `https://drive.google.com/drive/folders/${id}`;
  }

  private safeName(s: string) {
    return s
      .replace(/[\/\\<>:"|?*\u0000-\u001F]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 80);
  }

  /** Try to pull a folder id from common Drive URL formats. */
  private extractFolderId(url: string): string | null {
    try {
      const u = new URL(url);
      // /drive/folders/<id> or /drive/u/0/folders/<id>
      const m = u.pathname.match(/\/folders\/([a-zA-Z0-9_-]+)/);
      if (m) return m[1];
      // legacy open?id=<id>
      const id = u.searchParams.get('id');
      return id || null;
    } catch {
      return null;
    }
  }

  private async findFolderInParentByName(parentId: string, name: string) {
    const q = [
      `'${parentId}' in parents`,
      `name='${name.replace(/'/g, "\\'")}'`,
      "mimeType='application/vnd.google-apps.folder'",
      'trashed=false',
    ].join(' and ');

    const res = await this.drive.files.list({
      q,
      corpora: 'allDrives',                // <- search all drives
      includeItemsFromAllDrives: true,     // <- include shared drives
      supportsAllDrives: true,
      fields: 'files(id,name,driveId)',
      spaces: 'drive',
      pageSize: 10,
    });
    return res.data.files?.[0] ?? null;
  }
}
