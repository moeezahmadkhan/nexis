// utils/normalize.ts
export function lc(s?: string | null) { return (s ?? '').trim().toLowerCase(); }

export function normalizeEmail(e?: string | null) {
  return lc(e);
}

export function normalizeName(s?: string | null) {
  // trim, collapse spaces, lowercase, strip common suffixes
  const base = lc((s ?? '').replace(/\s+/g, ' ').trim());
  return base
    .replace(/\b(inc|inc\.|co|co\.|corp|corp\.|ltd|ltd\.|llc|gmbh|bv|pty|pvt|plc)\b/g, '')
    .replace(/[^\p{L}\p{N}\s]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeDomain(urlOrHost?: string | null): string {
  const raw = (urlOrHost ?? '').trim().toLowerCase();
  if (!raw) return '';
  try {
    const u = new URL(raw.match(/^https?:\/\//) ? raw : `https://${raw}`);
    return u.hostname.replace(/^www\./, '');
  } catch {
    return raw.replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0];
  }
}
