# LegacyBrand → Nexis: Rebrand, Redesign, and Infrastructure Rename

**Date:** 2026-08-04
**Status:** Approved design, ready for implementation planning

## Goal

Rename the product from LegacyBrand to Nexis, replace the visual design with a new
light-and-dark design language, and rename infrastructure identifiers — while
preserving every existing behavior. No feature is added, removed, or altered.

## Brand Definition

| Field | Value |
|---|---|
| Display name | Nexis |
| Long form | Nexis AI |
| Slug | `nexis` |
| Env prefix | `NEXIS_` |
| Concept | The central hub connecting parsing engines and application backends |
| Domain | None yet — see Deferred Decisions |

## Current State

Three services in one repository:

- `backend/` — NestJS API, port 8000
- `frontend/` — React 18 + Vite + TypeScript + Tailwind + shadcn/ui, port 8080
- `mlend/` — Python FastAPI ML service, port 5000

Deployed to Google Cloud Run under GCP project `legacybrand-prod`. Production
currently holds test data only.

Frontend size: 22 routes, 28 pages, ~30 feature components, 49 shadcn `ui/`
primitives, 25,684 lines across pages and components.

### Brand Surface

132 occurrences of "LegacyBrand" across 32 files, plus a separate `DEALX_`/`dealx`
identifier family inherited from an earlier name. These fall into three tiers.

**Tier 1 — user-visible text and assets. No functional coupling.**

- `frontend/index.html` — `<title>`, description, author, Open Graph tags
- `frontend/src/components/AppSidebar.tsx:241,245,259` — logo `title`, `alt`, wordmark
- `frontend/public/` — `logo.png`, `logo1.png`, `logo2.png`,
  `legacybrand_logo_wo_text.png`, `dealx.svg`, `og-image.png`, `favicon.ico`,
  `favicon-16x16.png`, `favicon-32x32.png`
- 13 further frontend files with brand text in copy: `Landing.tsx` (6),
  `Signup.tsx` (3), `HelpDocs.tsx` (3), `DataroomPanel.tsx` (3),
  `PublicProfile.tsx` (2), `Onboarding.tsx` (2), `NewDeal.tsx` (2),
  `UserManagement.tsx` (2), `ThirdPartyInviteDialog.tsx` (2),
  `AnalyticsComingSoon.tsx` (2), `UnverifiedDecks.tsx` (1), `Login.tsx` (1),
  `BuildConnectionFromEmailPage.tsx` (1)
- `backend/src/mailer/mailer.service.ts` — 47 occurrences across ~10 inline HTML
  email templates. Each template repeats a `from:` display name, an `<img alt>`,
  a footer link label, and its own hardcoded light palette
  (`#F9F9F3`, `#0E301C`, `#16A34A`, `#98A2B3`, `#344054`, `#667085`)
- `backend/src/main.ts:47` — Swagger `setTitle('LegacyBrand API')`
- `README.md`, `docs/`, `scripts/start.sh`, `scripts/stop.sh` — comments and echo lines

**Tier 2 — coupled to live external state.**

- `backend/src/stats/stats.service.ts:604,606,685,689,853,854` — a Google Sheet
  tab named `'LegacyBrand Dump'`, and generated `VLOOKUP` formulas that reference
  `'LegacyBrand Dump'!$A:$ZZ`. Renaming the tab orphans every generated formula in
  the AngelSchool sheet.
- `backend/src/main.ts:25` and `backend/cors.json` — CORS allowlist entry
  `https://legacybrand.cc`
- `backend/src/pitch-deck/pitch-deck.service.ts:1338` — support address
  `info@legacybrand.cc` in a user-facing error message
- `frontend/src/pages/NewDeal.tsx:1756`,
  `frontend/src/components/analytics/AnalyticsComingSoon.tsx:33` — the same
  address in `mailto:` links

**Tier 3 — infrastructure identifiers.**

- GCP: project `legacybrand-prod`, Artifact Registry `legacybrand-repo`, Cloud Run
  services `legacybrand-backend` / `legacybrand-frontend` / `legacybrand-mlend`,
  Cloud SQL instance `legacybrand-db`, bucket `legacybrand-prod-uploads`,
  service account `legacybrand-prod-sa@legacybrand-prod.iam.gserviceaccount.com`
- Database: `dealx_user`, `dealx_db`, `dealx_prod`, `legacybrand_user`
- Environment variables and matching GCP Secret Manager names:
  `DEALX_SHARED_DRIVE_ID`, `DEALX_DROOMS_ROOT_FOLDER_ID`,
  `DEALX_BACKUP_SHARED_DRIVE_ID`, `DEALX_BACKUP_DROOMS_ROOT_FOLDER_ID`.
  Read at `backend/src/drive_dealroom/deal-room.service.ts:89-94`.
- `docker-compose.yml` — `POSTGRES_DB: dealx_db`, `POSTGRES_USER: dealx_user`,
  `DATABASE_URL`, `pg_isready` healthcheck

### Theme State

The application is dark-only and has a latent rendering inconsistency:

- `tailwind.config.ts` sets `darkMode: "media"`
- `src/index.css` defines a single `:root` block containing dark values, plus
  `color-scheme: dark`
- `next-themes` is a dependency, but no `ThemeProvider` is mounted anywhere.
  `src/components/ui/sonner.tsx:7` calls `useTheme()` with no provider above it.
- 51 `dark:` variants exist in components. Under `darkMode: "media"` they apply
  only when the operating system reports a dark preference — but the `:root`
  variables are dark unconditionally. A user on a light-OS machine therefore
  sees dark surfaces with the `dark:` rules inactive.

`tailwind.config.ts` also hardcodes 18 semantic colors as literal hex values:
`background`, `foreground`, `card`, `primary`, `muted`, `border`,
`sidebar-accent`, `tag-bg`, `tag-text`, `badge-bg`, `badge-text`, `amber`,
`amber-bg`, `blue`, `blue-bg`, `violet`, `violet-bg`, `accent-purple`. Literal
hex cannot respond to a theme change. These must become CSS-variable references
before light mode is achievable.

A further 39 arbitrary-value hex classes bypass the token system entirely.
24 of them are `[#234F3E]`. They cluster in `pages/Deals.tsx` (11),
`components/ui/button.tsx` (5), `components/CompanySummaryCard.tsx` (5),
`pages/PublicProfile.tsx` (3).

## Architecture

### Brand Configuration Modules

The root problem is 132 scattered literals, not the name. Two new modules become
the single source of truth:

**`frontend/src/config/brand.ts`**

```ts
export const BRAND = {
  name: 'Nexis',
  nameFull: 'Nexis AI',
  tagline: '...',
  supportEmail: import.meta.env.VITE_SUPPORT_EMAIL ?? 'info@legacybrand.cc',
  websiteUrl: import.meta.env.VITE_WEBSITE_URL ?? '',
  logoMark: '/brand/nexis-mark.svg',
  logoWordmark: '/brand/nexis-wordmark.svg',
} as const;
```

**`backend/src/common/brand.ts`** — the same shape, sourced from `process.env`,
consumed by `mailer.service.ts` and the Swagger `DocumentBuilder`.

Every brand literal is replaced by a reference to these modules. After this
change, a future rename touches two files.

The mailer additionally gets `backend/src/mailer/email-theme.ts`, holding the
email palette and a shared header/footer partial, so the ~10 templates stop
repeating six hardcoded hex values each.

### Theme System

1. `tailwind.config.ts`: `darkMode: "media"` → `"class"`
2. `src/index.css`: split the single `:root` into `:root` (light values) and
   `.dark` (dark values). Every token gets a value in both blocks. Remove the
   unconditional `color-scheme: dark`.
3. `tailwind.config.ts`: replace all 18 literal hex color values with
   `hsl(var(--token))` references, adding the corresponding variables to both
   `:root` and `.dark`.
4. Mount `next-themes` `ThemeProvider` in `src/App.tsx` above `TooltipProvider`,
   with `attribute="class"` and `defaultTheme="dark"` to preserve today's
   appearance as the default. This also repairs the dead `useTheme()` in
   `ui/sonner.tsx`.
5. Add a theme toggle to `AppSidebar` and to the auth-page header.
6. Delete all 39 arbitrary hex classes, mapping each to a semantic token.
7. Re-audit the 51 `dark:` variants under class-based semantics; many become
   redundant once tokens carry both themes and should be removed rather than kept.

### Behavior Contracts

Redesign is the only phase that can regress behavior, so each page is documented
before it is touched. For page `X`, write `docs/nexis/contracts/X.md` covering:

- Route path and parameters
- Every API call: method, path, request shape, response usage
- Component state and derived values
- Every user-triggered action and its effect
- Role and permission gates
- Loading, empty, and error states
- Known edge cases

The redesign is reviewed line-by-line against the contract before merge. The
contract is written from the existing code, not from memory.

### Decomposition of Oversized Files

Four files are too large to redesign safely in place and are split as part of
their own redesign step — not as separate refactoring:

- `pages/NewDeal.tsx` — 2,388 lines
- `components/Editors.tsx` — 1,928 lines
- `pages/DealDetail.tsx` — 1,611 lines
- `pages/Signup.tsx` — 1,483 lines

Each splits along its existing internal section boundaries, with state and data
fetching hoisted into a hook per file. No behavior change accompanies the split;
the contract for the page governs both the split and the redesign.

## Phases

Each phase leaves the application working and is independently shippable.

### P0 — Repository cutover

Create `moeezahmadkhan/nexis` (private), add it as a second remote, push `main`.
The existing `QuidsAI/legacybrand-ai` remote is retained as `origin` so the old
repository stays intact as a fallback. All subsequent work targets the new remote.

### P1 — Brand text

Add both `brand.ts` modules and `email-theme.ts`. Replace all Tier 1 brand
literals with references. Update `index.html` metadata, Swagger title, README,
and script echo lines. Strings only — no visual or functional change.

### P2 — Brand assets

Replace logo, favicon, and Open Graph assets. Remove the orphaned
`dealx.svg`, `logo2.png`, and `legacybrand_logo_wo_text.png`. Note that
`AppSidebar.tsx:244` is the only component reference to a logo file, and
`index.html:21` the only reference to `og-image.png`.

**After P1 and P2 the product is fully rebranded and behaves identically.**
This is the recommended point to ship before any redesign begins.

### P3 — Theme foundation

The seven steps under Theme System above. Verified by confirming the application
renders identically to today in dark mode, and renders legibly with correct
contrast in light mode.

### P4 — Design language

Define the new palette (both modes), type scale, spacing, radii, and elevation
in `index.css` and `tailwind.config.ts`. Restyle the shared primitives: button,
card, input, select, badge, table, dialog, tabs, sidebar. Page layouts are
untouched in this phase; the new look propagates through tokens and primitives.

### P5 — Page redesign

Contract-first, one page at a time, in this order:

1. `Login`, `Signup`, `ForgotPassword`, `ResetPassword` — small, self-contained
2. `Landing` — public, no authenticated state
3. `Deals` — highest traffic, 11 hex escapes to clear
4. `DealDetail` — split required
5. `Dashboard`, `MyDeals`, `Explore`
6. `NewDeal` — largest and riskiest, split required
7. `Profile`, `PublicProfile`, `ConnectionsPage`
8. Remaining pages: `Stats`, `UserManagement`, `UnverifiedDecks`,
   `AdminDashboard`, `AdminSectorSuggestions`, `UploadPitchDeck`, `Onboarding`,
   `HelpDocs`, `DealCompleteness`, `NotFound`

### P6 — Infrastructure rename

| Current | Nexis |
|---|---|
| GCP project `legacybrand-prod` | `nexis-prod` |
| Artifact Registry `legacybrand-repo` | `nexis-repo` |
| Cloud Run `legacybrand-backend` | `nexis-core` |
| Cloud Run `legacybrand-mlend` | `nexis-ml-service` |
| Cloud Run `legacybrand-frontend` | `nexis-web` |
| Cloud SQL `legacybrand-db` | `nexis-db` |
| Bucket `legacybrand-prod-uploads` | `nexis-storage` |
| Service account `legacybrand-prod-sa@…` | `nexis-prod-sa@nexis-prod.iam…` |
| DB `dealx_db` / `dealx_user` | `nexis_db_dev` / `nexis_user` |
| `DEALX_SHARED_DRIVE_ID` | `NEXIS_SHARED_DRIVE_ID` |
| `DEALX_DROOMS_ROOT_FOLDER_ID` | `NEXIS_DROOMS_ROOT_FOLDER_ID` |
| `DEALX_BACKUP_SHARED_DRIVE_ID` | `NEXIS_BACKUP_SHARED_DRIVE_ID` |
| `DEALX_BACKUP_DROOMS_ROOT_FOLDER_ID` | `NEXIS_BACKUP_DROOMS_ROOT_FOLDER_ID` |
| Sheet tab `'LegacyBrand Dump'` | `'Nexis Dump'` |

Environment variables are read with a fallback during the transition —
`process.env.NEXIS_SHARED_DRIVE_ID ?? process.env.DEALX_SHARED_DRIVE_ID` — so a
partially migrated environment still boots. The fallback is removed once all
environments carry the new names.

GCP resources cannot be renamed in place; a new project is created and the stack
redeployed. Because production holds test data only, no staged cutover or
downtime window is required. The migration is delivered as executable scripts
under `scripts/` and run by the user when ready; nothing in this phase touches
live infrastructure during implementation.

The Google Sheet tab rename requires rewriting the generated `VLOOKUP` formulas
that reference the old tab name. `stats.service.ts:854` generates these, so
re-running the sync after the rename regenerates them correctly; any manually
authored formulas in the sheet must be repointed by hand.

## Testing

No automated test suite currently covers the frontend. Verification is therefore
explicit per phase:

- **P1, P2** — grep for the string `LegacyBrand` (case-insensitive) returns hits
  only in Tier 2 and Tier 3 locations; application builds and starts; a visual
  pass over the sidebar, login, landing, and one transactional email.
- **P3** — dark mode renders identically to the pre-change baseline (screenshot
  comparison per major page); light mode passes WCAG AA contrast on text and
  interactive elements; `grep -roE "\[#[0-9A-Fa-f]{3,8}\]"` over `src/` returns zero.
- **P4** — every shadcn primitive renders correctly in both modes.
- **P5** — each page's behavior contract is walked manually against the
  redesigned page before merge.
- **P6** — the stack builds and starts from `docker-compose.yml` with the new
  database name; the backend boots with only `NEXIS_*` variables set; a deal-room
  operation succeeds against Drive.

## Deferred Decisions

**Domain.** No domain is owned yet. `legacybrand.cc` remains the live value in
`backend/src/main.ts:25`, `backend/cors.json`, and the `info@legacybrand.cc`
addresses. These are parameterized through `ALLOWED_ORIGINS`, `FRONTEND_URL`,
and `SUPPORT_EMAIL` — all already read from the environment in
`mailer.service.ts:62-64` and `main.ts:22-25` — so switching to a Nexis domain
later is an environment change, not a code change. The hardcoded literals at
`pitch-deck.service.ts:1338`, `NewDeal.tsx:1756`, and `AnalyticsComingSoon.tsx:33`
are moved behind the brand modules in P1 so they become configurable too.

## Out of Scope

- Any change to application features, business logic, API contracts, or data model
- Refactoring unrelated to the files being redesigned
- Adding automated tests where none exist today
- Migrating production data (production holds test data only)
