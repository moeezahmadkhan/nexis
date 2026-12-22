// Single source of truth for product branding on the backend.
// Renaming the product should require editing this file and its
// frontend counterpart (frontend/src/config/brand.ts) — nothing else.
//
// nexis.example.com is a placeholder: no Nexis domain is owned yet.
// Set SUPPORT_EMAIL / FRONTEND_URL in the environment to override them.

export const BRAND = {
  name: 'Nexis',
  nameFull: 'Nexis AI',
  tagline: 'Structured startup deals for faster diligence',
  supportEmail: process.env.SUPPORT_EMAIL || 'info@nexis.example.com',
  websiteUrl: process.env.FRONTEND_URL || 'https://nexis.example.com',
  logoUrl: process.env.APP_LOGO_URL || '',
} as const;

/** Builds the nodemailer `from` header, e.g. `"Nexis" <bot@example.com>`. */
export function buildFrom(mailUser: string | undefined): string {
  return `"${BRAND.name}" <${mailUser ?? ''}>`;
}
