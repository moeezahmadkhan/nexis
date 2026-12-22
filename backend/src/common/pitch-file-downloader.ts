import axios, { AxiosInstance, AxiosResponse } from 'axios';

export type PitchExt = 'pdf' | 'ppt' | 'pptx';
export type PitchType = 'pdf' | 'ppt' | 'pptx';

export interface DownloadOpts {
  maxMB?: number;              // default 100
  forceFilename?: string | null;
  axiosInstance?: AxiosInstance; // for testing/DI
  userAgent?: string;
}

export interface DownloadSummary {
  ok: true;
  filename: string;
  ext: PitchExt;               // 'pdf' | 'ppt' | 'pptx'
  type: PitchType;             // same as ext
  contentType: string | null;
  provider: 'drive' | 'dropbox' | 'onedrive' | 'generic';
  normalizedUrl: string;
  bytes: Buffer;
  sizeBytes: number;
  sizeMB: number;
}

const DEFAULT_UA =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36';

export class PitchDownloadError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PitchDownloadError';
  }
}

function normalizeDropbox(u: URL): { url: string; filenameHint?: string } {
  // Reject folders early: /sh/ or /scl/fo/ are folder links
  if (/^\/(sh|scl\/fo)\//.test(u.pathname)) {
    // surface a clear error higher up if you prefer
    return { url: u.toString(), filenameHint: lastPathSegment(u) };
  }

  // Start from original path; normalize scl/fi → s (file links)
  let path = u.pathname.replace(/^\/scl\/fi\//, '/s/');

  // Build direct host URL and **copy over important params**
  const direct = new URL(`https://dl.dropboxusercontent.com${path}`);

  // carry through rlkey / st / preview toggles if present
  for (const [k, v] of u.searchParams.entries()) {
    if (k === 'dl' || k === 'raw' || k === 'rlkey' || k === 'st') {
      direct.searchParams.set(k, v);
    }
  }

  // ensure one of dl=1 or raw=1 is present; default to dl=1
  if (!direct.searchParams.has('dl') && !direct.searchParams.has('raw')) {
    direct.searchParams.set('dl', '1');
  }

  return { url: direct.toString(), filenameHint: lastPathSegment(u) };
}

export function normalizeShareLink(raw: string): { url: string; provider: DownloadSummary['provider']; filenameHint?: string } {
  let u: URL | null = null;
  try { u = new URL(raw); } catch { return { url: raw, provider: 'generic' }; }
  const host = u.hostname.toLowerCase();

  // Google Drive file link → uc?export=download&id=<id>
  if (host.endsWith('drive.google.com')) {
    console.log('drive link detected');
    const fileId = extractDriveFileId(u);
    if (fileId) {
      const dl = new URL('https://drive.google.com/uc');
      dl.searchParams.set('export', 'download');
      dl.searchParams.set('id', String(fileId));
      return { url: dl.toString(), provider: 'drive', filenameHint: lastPathSegment(u) };
    }
    return { url: raw, provider: 'drive' };
  }

  // Dropbox → force download
  if (host.endsWith('dropbox.com')) {
    const { url: direct, filenameHint } = normalizeDropbox(u);
    return { url: direct, provider: 'dropbox', filenameHint };
  }

  // OneDrive / 1drv.ms / SharePoint
  if (host.includes('onedrive.live.com') || host === '1drv.ms' || host.endsWith('.sharepoint.com')) {
    const clone = new URL(u.toString());
    clone.searchParams.set('download', '1');
    return { url: clone.toString(), provider: 'onedrive', filenameHint: lastPathSegment(u) };
  }

  return { url: raw, provider: 'generic', filenameHint: lastPathSegment(u) };
}

function extractDriveFileId(u: URL): string | null {
  const m = u.pathname.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
  if (m) return m[1];
  return u.searchParams.get('id') || null;
}

function lastPathSegment(u: URL): string | undefined {
  const seg = u.pathname.split('/').filter(Boolean).pop();
  if (!seg) return undefined;
  try { return decodeURIComponent(seg); } catch { return seg; }
}

function sniffFileType(buf: Buffer): { ext: PitchExt; type: PitchType } | null {
  // PDF
  if (buf.slice(0, 5).toString('ascii') === '%PDF-') return { ext: 'pdf', type: 'pdf' };

  // PPT (OLE)
  const ole = [0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1];
  let isOle = true;
  for (let i = 0; i < ole.length; i++) if (buf[i] !== ole[i]) { isOle = false; break; }
  if (isOle) return { ext: 'ppt', type: 'ppt' };

  // PPTX (zip w/ ppt/)
  const isPk = buf[0] === 0x50 && buf[1] === 0x4B;
  if (isPk) {
    const scanLen = Math.min(buf.length, 2 * 1024 * 1024);
    const hay = buf.slice(0, scanLen).toString('latin1');
    if (hay.includes('ppt/')) return { ext: 'pptx', type: 'pptx' };
  }
  return null;
}

function extFromMime(mime?: string | null): PitchExt | null {
  const m = (mime || '').toLowerCase().split(';')[0].trim();
  if (m === 'application/pdf') return 'pdf';
  if (m === 'application/vnd.ms-powerpoint') return 'ppt';
  if (m === 'application/vnd.openxmlformats-officedocument.presentationml.presentation') return 'pptx';
  return null;
}

function detectFileTypeByName(name?: string, mime?: string | null): PitchExt | null {
  const lower = (name || '').toLowerCase();
  if (lower.endsWith('.pdf')) return 'pdf';
  if (lower.endsWith('.ppt')) return 'ppt';
  if (lower.endsWith('.pptx')) return 'pptx';
  return extFromMime(mime);
}

function dispositionFilename(header?: string | null): string | null {
  if (!header) return null;
  const mStar = header.match(/filename\*\s*=\s*([^']+)''([^;]+)/i);
  if (mStar && mStar[2]) { try { return decodeURIComponent(mStar[2]); } catch { return mStar[2]; } }
  const m = header.match(/filename\s*=\s*"?([^";]+)"?/i);
  return m?.[1] || null;
}

function ensureExt(name: string, ext: PitchExt): string {
  const base = name.replace(/\.+$/, '');
  if (base.toLowerCase().endsWith('.' + ext)) return base;
  const clean = base.replace(/\.(pdf|pptx?|zip|docx?|xlsx?)$/i, '');
  return `${clean}.${ext}`;
}

function safeFilename(s?: string | null): string {
  return (s || 'file')
    .replace(/[\/\\<>:"|?*\u0000-\u001F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
}

function guessNameFromUrl(u: string): string | null {
  try {
    const url = new URL(u);
    const seg = url.pathname.split('/').filter(Boolean).pop();
    return seg ? decodeURIComponent(seg) : null;
  } catch { return null; }
}

async function httpGetArrayBuffer(
  url: string,
  maxBytes: number,
  axiosInstance?: AxiosInstance,
  headers: Record<string, string> = {},
  cookieJar: string[] = [],
): Promise<AxiosResponse<ArrayBuffer>> {
  const client = axiosInstance || axios;
  const cookieHeader = cookieJar.length ? { Cookie: cookieJar.join('; ') } : {};
  return client.get(url, {
    responseType: 'arraybuffer',
    maxRedirects: 5,
    timeout: 180000,
    validateStatus: (s) => s >= 200 && s < 400,
    headers: { 'User-Agent': headers['User-Agent'] || DEFAULT_UA, Accept: '*/*', 'Accept-Language': 'en-US,en;q=0.9', Referer: url, ...headers, ...cookieHeader },
    maxContentLength: maxBytes,
  });
}

/** Google Drive confirm-token dance for large/public files */
async function downloadFromGoogleDriveDirect(
  dlUrl: string,
  maxBytes: number,
  axiosInstance?: AxiosInstance
): Promise<{ bytes: Buffer; headers: Record<string, string> }> {
  const cookies: string[] = [];
  let res = await httpGetArrayBuffer(dlUrl, maxBytes, axiosInstance, {}, cookies);
  const setCookie = (res.headers['set-cookie'] as string[] | undefined) || [];
  if (setCookie.length) cookies.push(...setCookie.map((c) => c.split(';')[0]));

  const contentType = String(res.headers['content-type'] || '').toLowerCase();
  if (contentType.includes('text/html')) {
    const html = Buffer.from(res.data).toString('utf8');
    const tokenMatch =
      html.match(/confirm=([0-9A-Za-z_]+)&/i) ||
      html.match(/name="confirm"\s+value="([0-9A-Za-z_]+)"/i);
    const token = tokenMatch?.[1];
    if (!token) {
      throw new PitchDownloadError('Google Drive link isn’t directly downloadable (private/folder).');
    }
    const joiner = dlUrl.includes('?') ? '&' : '?';
    const retryUrl = `${dlUrl}${joiner}confirm=${token}`;
    res = await httpGetArrayBuffer(retryUrl, maxBytes, axiosInstance, {}, cookies);
  }
  const bytes = Buffer.from(res.data);
  if (bytes.byteLength > maxBytes) {
    throw new PitchDownloadError(`File exceeds limit.`);
  }
  // Normalize header keys to simple record<string,string>
  const headers: Record<string, string> = {};
  for (const [k, v] of Object.entries(res.headers)) headers[k.toLowerCase()] = Array.isArray(v) ? v[0] : String(v);
  return { bytes, headers };
}

export async function downloadPitchFile(
  rawUrl: string,
  opts: DownloadOpts = {},
): Promise<DownloadSummary> {
  const maxMB = opts.maxMB ?? 100;
  const MAX_BYTES = maxMB * 1024 * 1024;
  const { url, provider, filenameHint } = normalizeShareLink(rawUrl);

  let bytes: Buffer;
  let headers: Record<string, string> = {};

  try {
    if (provider === 'drive') {
      const out = await downloadFromGoogleDriveDirect(url, MAX_BYTES, opts.axiosInstance);
      bytes = out.bytes;
      headers = out.headers;

    } else {
      const res = await httpGetArrayBuffer(url, MAX_BYTES, opts.axiosInstance, { 'User-Agent': opts.userAgent || DEFAULT_UA });
      bytes = Buffer.from(res.data);
      const hdrs: Record<string, string> = {};
      for (const [k, v] of Object.entries(res.headers)) hdrs[k.toLowerCase()] = Array.isArray(v) ? v[0] : String(v);
      headers = hdrs;
    }
  } catch (e: any) {
    const msg = e?.message || String(e);
    throw new PitchDownloadError(
      msg.includes('directly downloadable')
        ? msg
        : `Failed to download. The link may be private, a folder, or not a direct file: ${msg}`
    );
  }

  const contentType = (headers['content-type'] || '').toLowerCase();
  const contentDisp = headers['content-disposition'] || '';
  const headerName = dispositionFilename(contentDisp);
  const nameGuess = opts.forceFilename || headerName || filenameHint || guessNameFromUrl(url) || 'deck';

  // Sniff bytes first
  const head = bytes.slice(0, 16).toString('ascii');
  console.debug('[downloadPitchFile] size=%d CT=%s first16=%s', bytes.length, contentType, head);

  const sniff = sniffFileType(bytes);
  let finalExt: PitchExt | null = sniff?.ext ?? extFromMime(contentType) ?? detectFileTypeByName(nameGuess, contentType);

  // after first GET and before sniffing:
  if (provider === 'dropbox' && contentType.includes('text/html')) {
    const flip = new URL(url);
    if (flip.searchParams.get('dl') === '1') {
      flip.searchParams.delete('dl'); flip.searchParams.set('raw', '1');
    } else {
      flip.searchParams.delete('raw'); flip.searchParams.set('dl', '1');
    }
    const retry = await httpGetArrayBuffer(flip.toString(), MAX_BYTES, opts.axiosInstance, { 'User-Agent': opts.userAgent || DEFAULT_UA });
    bytes = Buffer.from(retry.data);
    headers = Object.fromEntries(Object.entries(retry.headers).map(([k, v]) => [k.toLowerCase(), Array.isArray(v) ? v[0] : String(v)]));
  }


  if (!sniff && !finalExt) {
    if (contentType.includes('text/html')) {
      throw new PitchDownloadError('The URL returned HTML (likely a folder/permission wall), not a file.');
    }
    throw new PitchDownloadError('Unsupported or unknown file type. Only PDF, PPT, or PPTX are allowed.');
  }
  if (sniff?.ext) finalExt = sniff.ext;

  const safeName = ensureExt(safeFilename(nameGuess), finalExt!);

  if (!sniff) {
    // If we didn't positively sniff the type, reject.
    throw new PitchDownloadError(
      'Downloaded file did not match a supported format by content. Only real PDF, PPT, or PPTX files are allowed.'
    );
  }

  if (finalExt === 'pptx' || finalExt === 'ppt' || finalExt === 'pdf') {
    return {
      ok: true,
      filename: safeName,
      ext: finalExt!,
      type: finalExt!,
      contentType: contentType || null,
      provider,
      normalizedUrl: url,
      bytes,
      sizeBytes: bytes.length,
      sizeMB: +(bytes.length / 1024 / 1024).toFixed(2),
    };
  }

  throw new PitchDownloadError('Unsupported file type after inspection. Only PDF, PPT, or PPTX are allowed.');
}
