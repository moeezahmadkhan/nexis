// Shared presentation for transactional emails.
//
// Email clients do not support CSS variables or external stylesheets, so
// these values are inlined at render time rather than tokenised the way the
// web app is. The values below are the ones the templates already used —
// this extraction is deliberately not a restyle.

import { BRAND } from '../common/brand';

export const EMAIL_THEME = {
  pageBg: '#F9F9F3',
  cardBg: '#ffffff',
  cardBorder: '#E6E8EC',
  heading: '#0E301C',
  body: '#344054',
  bodySubtle: '#475467',
  bodyMuted: '#667085',
  footer: '#98A2B3',
  button: '#16A34A',
  buttonText: '#ffffff',
  fontStack: 'Inter,Segoe UI,Arial,sans-serif',
  cardRadius: '14px',
} as const;

/** Logo row that opens every HTML email card. */
export function emailHeader(): string {
  return `<img src="${BRAND.logoUrl}" alt="${BRAND.name}" style="height:24px;display:block" />`;
}

/** Website link and tagline that closes every HTML email. */
export function emailFooter(): string {
  return `<a href="${BRAND.websiteUrl}" style="color:${EMAIL_THEME.footer};text-decoration:none;">${BRAND.name}</a> • ${BRAND.tagline}`;
}

/** The two trailing lines of every plaintext email body. */
export function plainTextFooter(): string[] {
  return [BRAND.websiteUrl, `${BRAND.name} • ${BRAND.tagline}`];
}
