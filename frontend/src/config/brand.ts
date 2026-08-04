// Single source of truth for product branding in the web app.
// Backend counterpart: backend/src/common/brand.ts — keep the two in sync.
//
// The silmaril.cc default is intentional: no Nexis domain is owned yet.
// Set VITE_SUPPORT_EMAIL / VITE_WEBSITE_URL to override.

export const BRAND = {
  name: 'Nexis',
  nameFull: 'Nexis AI',
  tagline: 'The central hub connecting parsing engines and application backends.',
  sidebarSubtitle: 'Portfolio Management',
  supportEmail: import.meta.env.VITE_SUPPORT_EMAIL || 'info@silmaril.cc',
  websiteUrl: import.meta.env.VITE_WEBSITE_URL || 'https://silmaril.cc',
  logoMark: '/logo1.png',
} as const;
