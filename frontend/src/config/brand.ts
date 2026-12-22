// Single source of truth for product branding in the web app.
// Backend counterpart: backend/src/common/brand.ts — keep the two in sync.
//
// nexis.example.com is a placeholder: no Nexis domain is owned yet.
// Set VITE_SUPPORT_EMAIL / VITE_WEBSITE_URL to override.

export const BRAND = {
  name: 'Nexis',
  nameFull: 'Nexis AI',
  tagline: 'The central hub connecting parsing engines and application backends.',
  sidebarSubtitle: 'Portfolio Management',
  supportEmail: import.meta.env.VITE_SUPPORT_EMAIL || 'info@nexis.example.com',
  websiteUrl: import.meta.env.VITE_WEBSITE_URL || 'https://nexis.example.com',
  logoMark: '/logo1.png',
} as const;
