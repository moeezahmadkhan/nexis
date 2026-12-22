# Nexis Brand Rename (Phases P1–P2) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace every user-visible occurrence of the LegacyBrand brand with Nexis, routed through two new brand-configuration modules, changing no application behavior.

**Architecture:** The 132 brand literals scattered across 32 files are collapsed into two single-source-of-truth modules — `frontend/src/config/brand.ts` and `backend/src/common/brand.ts`. A third module, `backend/src/mailer/email-theme.ts`, holds the email palette and shared header/footer markup that the nine HTML email templates currently duplicate. Every brand literal then becomes a reference. After this plan, a future rename touches three files.

**Tech Stack:** NestJS 11 + TypeScript + Jest (backend), React 18 + Vite + TypeScript + Tailwind + shadcn/ui (frontend), Python FastAPI (mlend — not touched by this plan).

## Global Constraints

- Display name is exactly `Nexis`. Long form is exactly `Nexis AI`. Slug is `nexis`.
- No behavior change. No feature added, removed, or altered. No API contract, route, or data-model change.
- The domain `legacybrand.cc` and the address `info@legacybrand.cc` stay as **values** — no Nexis domain is owned yet. They move behind configuration but their current values are preserved as defaults.
- Do not touch Tier 3 infrastructure identifiers in this plan: `DEALX_*` env vars, `dealx_db`, `dealx_user`, GCP project/service/bucket names. Those are phase P6.
- Do not touch the Google Sheet tab name `'LegacyBrand Dump'` in `backend/src/stats/stats.service.ts`. That is phase P6 and requires a formula migration.
- Do not change colors, layout, spacing, or component structure. Visual redesign is phases P3–P5.
- The frontend has **no test runner installed**. Frontend verification is by `grep`, TypeScript compile, and production build — not by unit test. Do not add a test runner in this plan.
- The backend has Jest configured (`npm test` in `backend/`). Backend modules in this plan are written test-first.
- `docs/` is listed in `.gitignore:9` but many docs are already tracked. Use `git add -f` for files under `docs/`.
- Work on branch `feat/nexis-brand-rename`, branched from `main`. Push to the `nexis` remote.

---

### Task 1: Backend brand configuration module

Creates the backend single source of truth. Everything in Tasks 2–4 consumes it.

**Files:**
- Create: `backend/src/common/brand.ts`
- Test: `backend/src/common/brand.spec.ts`

**Interfaces:**
- Consumes: nothing.
- Produces: `export const BRAND` with the readonly shape
  `{ name: string; nameFull: string; tagline: string; supportEmail: string; websiteUrl: string; logoUrl: string; fromAddress: string }`,
  and `export function buildFrom(mailUser: string | undefined): string`.

- [ ] **Step 1: Write the failing test**

Create `backend/src/common/brand.spec.ts`:

```ts
describe('BRAND', () => {
  const OLD_ENV = process.env;

  beforeEach(() => {
    jest.resetModules();
    process.env = { ...OLD_ENV };
  });

  afterAll(() => {
    process.env = OLD_ENV;
  });

  it('exposes the Nexis display names', async () => {
    const { BRAND } = await import('./brand');
    expect(BRAND.name).toBe('Nexis');
    expect(BRAND.nameFull).toBe('Nexis AI');
  });

  it('exposes the tagline used in email footers', async () => {
    const { BRAND } = await import('./brand');
    expect(BRAND.tagline).toBe('Structured startup deals for faster diligence');
  });

  it('falls back to the current support address when SUPPORT_EMAIL is unset', async () => {
    delete process.env.SUPPORT_EMAIL;
    const { BRAND } = await import('./brand');
    expect(BRAND.supportEmail).toBe('info@legacybrand.cc');
  });

  it('prefers SUPPORT_EMAIL when it is set', async () => {
    process.env.SUPPORT_EMAIL = 'hello@example.com';
    const { BRAND } = await import('./brand');
    expect(BRAND.supportEmail).toBe('hello@example.com');
  });

  it('falls back to the current website when FRONTEND_URL is unset', async () => {
    delete process.env.FRONTEND_URL;
    const { BRAND } = await import('./brand');
    expect(BRAND.websiteUrl).toBe('https://legacybrand.cc');
  });

  it('builds an RFC-shaped From header from the mail user', async () => {
    const { buildFrom } = await import('./brand');
    expect(buildFrom('bot@example.com')).toBe('"Nexis" <bot@example.com>');
  });

  it('builds a From header with an empty address when the mail user is unset', async () => {
    const { buildFrom } = await import('./brand');
    expect(buildFrom(undefined)).toBe('"Nexis" <>');
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

```bash
cd backend && npm test -- brand.spec
```

Expected: FAIL — `Cannot find module './brand'`.

- [ ] **Step 3: Write the implementation**

Create `backend/src/common/brand.ts`:

```ts
// Single source of truth for product branding on the backend.
// Renaming the product should require editing this file and its
// frontend counterpart (frontend/src/config/brand.ts) — nothing else.
//
// The legacybrand.cc defaults are intentional: no Nexis domain is owned yet.
// Set SUPPORT_EMAIL / FRONTEND_URL in the environment to override them.

export const BRAND = {
  name: 'Nexis',
  nameFull: 'Nexis AI',
  tagline: 'Structured startup deals for faster diligence',
  supportEmail: process.env.SUPPORT_EMAIL || 'info@legacybrand.cc',
  websiteUrl: process.env.FRONTEND_URL || 'https://legacybrand.cc',
  logoUrl: process.env.APP_LOGO_URL || '',
} as const;

/** Builds the nodemailer `from` header, e.g. `"Nexis" <bot@example.com>`. */
export function buildFrom(mailUser: string | undefined): string {
  return `"${BRAND.name}" <${mailUser ?? ''}>`;
}
```

- [ ] **Step 4: Run the test to verify it passes**

```bash
cd backend && npm test -- brand.spec
```

Expected: PASS, 7 tests.

- [ ] **Step 5: Commit**

```bash
git add backend/src/common/brand.ts backend/src/common/brand.spec.ts
git commit -m "feat(brand): add backend brand configuration module

Single source of truth for product name, tagline, support address, and
website URL. Support address and website fall back to the current
legacybrand.cc values because no Nexis domain is owned yet; both are
overridable via SUPPORT_EMAIL and FRONTEND_URL.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>"
```

---

### Task 2: Email theme and shared template partials

The nine HTML email templates in `mailer.service.ts` each repeat the same palette hex values, the same logo header block, and the same footer block. This task extracts them so Task 3 becomes a mechanical substitution.

**Files:**
- Create: `backend/src/mailer/email-theme.ts`
- Test: `backend/src/mailer/email-theme.spec.ts`

**Interfaces:**
- Consumes: `BRAND` from `backend/src/common/brand.ts` (Task 1).
- Produces:
  - `export const EMAIL_THEME` with readonly keys `pageBg`, `cardBg`, `cardBorder`, `heading`, `body`, `bodySubtle`, `bodyMuted`, `footer`, `button`, `buttonText`, `fontStack`, `cardRadius`.
  - `export function emailHeader(): string`
  - `export function emailFooter(): string`
  - `export function plainTextFooter(): string[]`

- [ ] **Step 1: Write the failing test**

Create `backend/src/mailer/email-theme.spec.ts`:

```ts
import { EMAIL_THEME, emailHeader, emailFooter, plainTextFooter } from './email-theme';
import { BRAND } from '../common/brand';

describe('EMAIL_THEME', () => {
  it('preserves the existing email palette values', () => {
    expect(EMAIL_THEME.pageBg).toBe('#F9F9F3');
    expect(EMAIL_THEME.cardBg).toBe('#ffffff');
    expect(EMAIL_THEME.cardBorder).toBe('#E6E8EC');
    expect(EMAIL_THEME.heading).toBe('#0E301C');
    expect(EMAIL_THEME.body).toBe('#344054');
    expect(EMAIL_THEME.bodySubtle).toBe('#475467');
    expect(EMAIL_THEME.bodyMuted).toBe('#667085');
    expect(EMAIL_THEME.footer).toBe('#98A2B3');
    expect(EMAIL_THEME.button).toBe('#16A34A');
    expect(EMAIL_THEME.buttonText).toBe('#ffffff');
  });

  it('preserves the existing font stack and card radius', () => {
    expect(EMAIL_THEME.fontStack).toBe('Inter,Segoe UI,Arial,sans-serif');
    expect(EMAIL_THEME.cardRadius).toBe('14px');
  });
});

describe('emailHeader', () => {
  it('renders the logo image with the brand name as alt text', () => {
    const html = emailHeader();
    expect(html).toContain(`alt="${BRAND.name}"`);
    expect(html).toContain('height:24px');
  });

  it('does not mention the old brand', () => {
    expect(emailHeader().toLowerCase()).not.toContain('legacybrand');
  });
});

describe('emailFooter', () => {
  it('links the website using the brand name as the label', () => {
    const html = emailFooter();
    expect(html).toContain(`>${BRAND.name}</a>`);
    expect(html).toContain(BRAND.websiteUrl);
  });

  it('includes the tagline', () => {
    expect(emailFooter()).toContain(BRAND.tagline);
  });

  it('does not mention the old brand name', () => {
    expect(emailFooter()).not.toContain('LegacyBrand');
  });
});

describe('plainTextFooter', () => {
  it('returns the website URL and the branded tagline line', () => {
    expect(plainTextFooter()).toEqual([
      BRAND.websiteUrl,
      `${BRAND.name} • ${BRAND.tagline}`,
    ]);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

```bash
cd backend && npm test -- email-theme.spec
```

Expected: FAIL — `Cannot find module './email-theme'`.

- [ ] **Step 3: Write the implementation**

Create `backend/src/mailer/email-theme.ts`:

```ts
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
```

- [ ] **Step 4: Run the test to verify it passes**

```bash
cd backend && npm test -- email-theme.spec
```

Expected: PASS, 7 tests.

- [ ] **Step 5: Commit**

```bash
git add backend/src/mailer/email-theme.ts backend/src/mailer/email-theme.spec.ts
git commit -m "feat(brand): extract shared email theme and template partials

The nine HTML email templates each duplicated the same six palette hex
values, logo header, and footer. Extracting them makes the brand
substitution in mailer.service.ts mechanical and keeps the rendered
output byte-identical apart from the brand name.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>"
```

---

### Task 3: Apply brand and theme to the mailer templates

`backend/src/mailer/mailer.service.ts` is 1,243 lines with 47 brand occurrences across 18 methods, nine of which render full HTML.

**Files:**
- Modify: `backend/src/mailer/mailer.service.ts`
- Test: `backend/src/mailer/mailer.service.spec.ts` (create)

**Interfaces:**
- Consumes: `BRAND`, `buildFrom` (Task 1); `EMAIL_THEME`, `emailHeader`, `emailFooter`, `plainTextFooter` (Task 2).
- Produces: nothing new. Method signatures are unchanged.

- [ ] **Step 1: Write the failing test**

Create `backend/src/mailer/mailer.service.spec.ts`. This test captures the outgoing mail options instead of sending, so it asserts on real rendered output:

```ts
import { MailerService } from './mailer.service';

describe('MailerService branding', () => {
  let service: MailerService;
  let sent: any[];

  beforeEach(() => {
    process.env.NODE_ENV = 'test';
    // Set both so the domain assertions below test configurability
    // rather than the legacybrand.cc fallback.
    process.env.SUPPORT_EMAIL = 'hello@example.com';
    process.env.FRONTEND_URL = 'https://example.com';
    process.env.APP_LOGO_URL = 'https://example.com/logo.png';
    service = new MailerService();
    sent = [];
    // Replace the transport so nothing leaves the process.
    (service as any).transporter = {
      sendMail: async (opts: any) => {
        sent.push(opts);
        return { messageId: 'test' };
      },
    };
  });

  it('sends the founder invite from the Nexis display name', async () => {
    await service.sendFounderInvite({
      toEmail: 'founder@example.com',
      startupName: 'Acme',
      signupUrl: 'https://example.com/signup',
    });
    expect(sent).toHaveLength(1);
    expect(sent[0].from).toContain('"Nexis"');
  });

  it('names Nexis in the founder invite subject', async () => {
    await service.sendFounderInvite({
      toEmail: 'founder@example.com',
      startupName: 'Acme',
      signupUrl: 'https://example.com/signup',
    });
    expect(sent[0].subject).toBe('An investor has nominated Acme to join Nexis');
  });

  it('leaves no trace of the old brand in the founder invite', async () => {
    await service.sendFounderInvite({
      toEmail: 'founder@example.com',
      startupName: 'Acme',
      signupUrl: 'https://example.com/signup',
    });
    const blob = JSON.stringify(sent[0]);
    expect(blob.toLowerCase()).not.toContain('legacybrand.cc');
    expect(blob).not.toContain('LegacyBrand');
  });

  it('leaves no trace of the old brand in the password reset email', async () => {
    await service.sendPasswordResetEmail('user@example.com', 'https://example.com/reset');
    const blob = JSON.stringify(sent[0]);
    expect(blob).not.toContain('LegacyBrand');
  });

  it('leaves no trace of the old brand in the co-founder invite', async () => {
    await service.sendCoFounderInvite({
      toEmail: 'cofounder@example.com',
      founderName: 'Dana',
      coFounderName: 'Sam',
      startupName: 'Acme',
      signupUrl: 'https://example.com/signup',
    });
    const blob = JSON.stringify(sent[0]);
    expect(blob).not.toContain('LegacyBrand');
  });
});
```

The exact signature of `sendCoFounderInvite` is
`{ toEmail: string; founderName: string; coFounderName: string; startupName: string; signupUrl?: string }`
(`mailer.service.ts:955-961`). `sendPasswordResetEmail` takes two positional
arguments, `(toEmail: string, resetUrl: string)` (`mailer.service.ts:622`).

- [ ] **Step 2: Run the test to verify it fails**

```bash
cd backend && npm test -- mailer.service.spec
```

Expected: FAIL — subject reads `...to join LegacyBrand`, `from` reads `"LegacyBrand"`.

- [ ] **Step 3: Add the imports**

At the top of `backend/src/mailer/mailer.service.ts`, after the existing imports on lines 1–6, add:

```ts
import { BRAND, buildFrom } from '../common/brand';
import { EMAIL_THEME, emailHeader, emailFooter, plainTextFooter } from './email-theme';
```

- [ ] **Step 4: Replace the nine `from` headers**

There are exactly nine occurrences of the pattern below. Replace each:

```ts
// before
from: `"LegacyBrand" <${process.env.MAIL_USER}>`,
// after
from: buildFrom(process.env.MAIL_USER),
```

Verify the count first and after:

```bash
grep -c 'buildFrom(process.env.MAIL_USER)' backend/src/mailer/mailer.service.ts   # expect 9
grep -c '"LegacyBrand"' backend/src/mailer/mailer.service.ts                          # expect 0
```

- [ ] **Step 5: Replace the nine logo header blocks**

Nine occurrences of the pattern below. Replace each:

```ts
// before
<img src="${LOGO_URL}" alt="LegacyBrand" style="height:24px;display:block" />
// after
${emailHeader()}
```

Then remove the now-unused `const LOGO_URL = process.env.APP_LOGO_URL;` declaration from each method that no longer references it. Leave `SUPPORT_EMAIL` and `WEBSITE_URL` declarations in place for now — Step 6 handles them.

- [ ] **Step 6: Replace the eight HTML footers and the plaintext footers**

Eight occurrences of the HTML footer. Replace each:

```ts
// before
<a href="${WEBSITE_URL}" style="color:#98A2B3;text-decoration:none;">LegacyBrand</a> • Structured startup deals for faster diligence
// after
${emailFooter()}
```

In each plaintext array, replace the trailing pair:

```ts
// before
WEBSITE_URL,
"LegacyBrand • Structured startup deals for faster diligence",
// after
...plainTextFooter(),
```

Then replace the per-method local declarations:

```ts
// before
const SUPPORT_EMAIL = process.env.SUPPORT_EMAIL;
const WEBSITE_URL = process.env.FRONTEND_URL;
// after
const SUPPORT_EMAIL = BRAND.supportEmail;
const WEBSITE_URL = BRAND.websiteUrl;
```

This changes behavior in one intentional way: an unset `SUPPORT_EMAIL` previously rendered the literal string `undefined` into emails, and now renders `info@legacybrand.cc`. That is a bug fix, not a regression.

- [ ] **Step 7: Replace the remaining prose occurrences**

Search for what is left and replace each with `${BRAND.name}`:

```bash
grep -n 'LegacyBrand' backend/src/mailer/mailer.service.ts
```

Expected remaining hits are subject lines and body copy, for example:

```ts
// before
const subject = `An investor has nominated ${safeStartup} to join LegacyBrand`;
// after
const subject = `An investor has nominated ${safeStartup} to join ${BRAND.name}`;
```

```ts
// before
`An investor is using LegacyBrand for due diligence on ${startupTrim}. We’ve created your deal page and just need a few details.`,
// after
`An investor is using ${BRAND.name} for due diligence on ${startupTrim}. We’ve created your deal page and just need a few details.`,
```

- [ ] **Step 8: Replace the remaining inline palette hex with theme references**

Within the nine templates, replace each literal with its theme key:

| Literal | Replacement |
|---|---|
| `#F9F9F3` | `${EMAIL_THEME.pageBg}` |
| `#E6E8EC` | `${EMAIL_THEME.cardBorder}` |
| `#0E301C` | `${EMAIL_THEME.heading}` |
| `#344054` | `${EMAIL_THEME.body}` |
| `#475467` | `${EMAIL_THEME.bodySubtle}` |
| `#667085` | `${EMAIL_THEME.bodyMuted}` |
| `#98A2B3` | `${EMAIL_THEME.footer}` |
| `#16A34A` | `${EMAIL_THEME.button}` |
| `Inter,Segoe UI,Arial,sans-serif` | `${EMAIL_THEME.fontStack}` |

Occurrence counts to expect, so you can confirm you caught them all:
`#F9F9F3` 9, `#E6E8EC` 13, `#0E301C` 33, `#344054` 11, `#475467` 3,
`#667085` 9, `#98A2B3` 16, `#16A34A` 18.

Leave `#ffffff` (18 occurrences) as a literal. It appears both as the card
background and as button text, and collapsing both to one key would assert a
relationship the design does not have. Substituting it is optional; if you do,
use `${EMAIL_THEME.cardBg}` only on card backgrounds and
`${EMAIL_THEME.buttonText}` only on button text.

- [ ] **Step 9: Run the tests to verify they pass**

```bash
cd backend && npm test -- mailer.service.spec email-theme.spec brand.spec
```

Expected: PASS, all three suites.

- [ ] **Step 10: Verify no brand literal survives and the project compiles**

```bash
grep -ci legacybrand backend/src/mailer/mailer.service.ts   # expect 0
cd backend && npx tsc --noEmit
```

Expected: `0`, then a clean compile.

- [ ] **Step 11: Commit**

```bash
git add backend/src/mailer/mailer.service.ts backend/src/mailer/mailer.service.spec.ts
git commit -m "feat(brand): route mailer templates through brand and email theme

Replaces 47 brand literals across 18 methods with BRAND references, the
nine duplicated logo headers with emailHeader(), and the eight duplicated
footers with emailFooter().

Fixes an existing defect: an unset SUPPORT_EMAIL rendered the literal
string 'undefined' into outgoing emails. It now falls back to a real
address.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>"
```

---

### Task 4: Remaining backend brand literals

**Files:**
- Modify: `backend/src/main.ts:47`
- Modify: `backend/src/pitch-deck/pitch-deck.service.ts:1338`
- Modify: `backend/src/common/country-names.ts:3` (comment)
- Modify: `backend/scripts/batch-extract-decks.ts`, `backend/scripts/test-email-triggers.ts`, `backend/test-mail.js`

**Interfaces:**
- Consumes: `BRAND` from `backend/src/common/brand.ts` (Task 1).
- Produces: nothing.

Note: `backend/src/stats/stats.service.ts` and `backend/cors.json` are **excluded** — they are Tier 2/3 and belong to phase P6.

- [ ] **Step 1: Update the Swagger title**

In `backend/src/main.ts`, add `import { BRAND } from './common/brand';` to the imports, then at line 47:

```ts
// before
.setTitle('LegacyBrand API')
// after
.setTitle(`${BRAND.name} API`)
```

Leave line 25 (`'https://legacybrand.cc'` CORS fallback) alone — that is a live value, phase P6.

- [ ] **Step 2: Update the support address in the user-facing error**

In `backend/src/pitch-deck/pitch-deck.service.ts`, add `import { BRAND } from '../common/brand';`, then at line 1338:

```ts
// before
'You are already associated with another startup. Managing multiple startups is not supported yet. Please reach out to the support team (info@legacybrand.cc) for any assistance.',
// after
`You are already associated with another startup. Managing multiple startups is not supported yet. Please reach out to the support team (${BRAND.supportEmail}) for any assistance.`,
```

Note the change from single quotes to a template literal.

- [ ] **Step 3: Update comments and scripts**

Replace the word `LegacyBrand` with `Nexis` in:
- `backend/src/common/country-names.ts:3` — comment text only
- `backend/scripts/batch-extract-decks.ts` — 2 occurrences
- `backend/scripts/test-email-triggers.ts` — 1 occurrence
- `backend/test-mail.js` — 2 occurrences

These are comments and log strings. Do not introduce a `BRAND` import into the standalone scripts; a literal is correct there.

- [ ] **Step 4: Verify**

```bash
cd backend
grep -rni legacybrand src/ scripts/ test-mail.js | grep -v 'stats.service.ts' | grep -v 'main.ts:25'
npx tsc --noEmit
npm test
```

Expected: the grep returns nothing, the compile is clean, and all tests pass.

- [ ] **Step 5: Commit**

```bash
git add backend/src/main.ts backend/src/pitch-deck/pitch-deck.service.ts \
        backend/src/common/country-names.ts backend/scripts backend/test-mail.js
git commit -m "feat(brand): rename remaining backend brand literals to Nexis

Covers the Swagger title, the support address in the multi-startup error,
and comments in scripts. Deliberately leaves stats.service.ts and the
CORS fallback in main.ts untouched — those are live external identifiers
handled in phase P6.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>"
```

---

### Task 5: Frontend brand configuration module

**Files:**
- Create: `frontend/src/config/brand.ts`

**Interfaces:**
- Consumes: nothing.
- Produces: `export const BRAND` with the readonly shape
  `{ name: string; nameFull: string; tagline: string; sidebarSubtitle: string; supportEmail: string; websiteUrl: string; logoMark: string }`.

There is no test runner in the frontend, so this task is verified by compile and by usage in Tasks 6–7.

- [ ] **Step 1: Create the module**

Create `frontend/src/config/brand.ts`:

```ts
// Single source of truth for product branding in the web app.
// Backend counterpart: backend/src/common/brand.ts — keep the two in sync.
//
// The legacybrand.cc default is intentional: no Nexis domain is owned yet.
// Set VITE_SUPPORT_EMAIL / VITE_WEBSITE_URL to override.

export const BRAND = {
  name: 'Nexis',
  nameFull: 'Nexis AI',
  tagline: 'The central hub connecting parsing engines and application backends.',
  sidebarSubtitle: 'Portfolio Management',
  supportEmail: import.meta.env.VITE_SUPPORT_EMAIL || 'info@legacybrand.cc',
  websiteUrl: import.meta.env.VITE_WEBSITE_URL || 'https://legacybrand.cc',
  logoMark: '/logo1.png',
} as const;
```

`logoMark` points at the existing file. Task 8 swaps the asset behind it without touching any component.

- [ ] **Step 2: Verify it compiles**

```bash
cd frontend && npx tsc --noEmit
```

Expected: clean.

- [ ] **Step 3: Commit**

```bash
git add frontend/src/config/brand.ts
git commit -m "feat(brand): add frontend brand configuration module

Mirrors backend/src/common/brand.ts. Support address and website fall
back to the current legacybrand.cc values because no Nexis domain is owned
yet; both are overridable via VITE_SUPPORT_EMAIL and VITE_WEBSITE_URL.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>"
```

---

### Task 6: Application shell — document head and sidebar

The two surfaces a user sees on every page.

**Files:**
- Modify: `frontend/index.html:12-22`
- Modify: `frontend/src/components/AppSidebar.tsx:241,245,259,261`

**Interfaces:**
- Consumes: `BRAND` from `frontend/src/config/brand.ts` (Task 5).
- Produces: nothing.

- [ ] **Step 1: Update the document head**

`index.html` is static and cannot import `BRAND`. Replace lines 12–22 of `frontend/index.html`:

```html
  <!-- Title & description -->
  <title>Nexis</title>
  <meta name="description" content="Nexis — The ultimate AI-powered deal sourcing and evaluation platform." />
  <meta name="author" content="Nexis" />

  <!-- Open Graph -->
  <meta property="og:title" content="Nexis" />
  <meta property="og:description" content="The ultimate AI-powered deal sourcing and evaluation platform." />
  <meta property="og:type" content="website" />
  <meta property="og:image" content="/og-image.png" />
```

- [ ] **Step 2: Update the sidebar brand block**

In `frontend/src/components/AppSidebar.tsx`, add to the imports:

```ts
import { BRAND } from "@/config/brand";
```

Then replace lines 237–262 (the collapsed and expanded branches) with:

```tsx
    <button
      onClick={() => navigate("/")}
      className="w-8 h-8 rounded-lg flex items-center justify-center mx-auto"
      aria-label="Go to landing page"
      title={BRAND.name}
    >
      <img
        src={BRAND.logoMark}
        alt={BRAND.name}
        className="h-5 w-auto"
        loading="eager"
        decoding="async"
      />
    </button>
  ) : (
    // EXPANDED: show text only
    <>
      <button
        onClick={() => navigate("/")}
        className="text-sm font-semibold tracking-[0.22em] uppercase text-foreground/80 hover:text-foreground transition-colors text-left"
        aria-label="Go to landing page"
      >
        {BRAND.name}
      </button>
      <p className="text-[10px] text-muted-foreground leading-tight">{BRAND.sidebarSubtitle}</p>
    </>
  )}
```

Every class name is preserved verbatim. Only the four brand values change.

- [ ] **Step 3: Verify**

```bash
cd frontend
grep -i legacybrand index.html src/components/AppSidebar.tsx
npx tsc --noEmit
npm run build
```

Expected: the grep returns nothing, the compile is clean, the build succeeds.

- [ ] **Step 4: Visually confirm the shell**

```bash
cd frontend && npm run dev
```

Open `http://localhost:8080`, log in, and confirm: the browser tab reads `Nexis`; the expanded sidebar reads `NEXIS` over `Portfolio Management`; collapsing the sidebar still shows the logo mark with a `Nexis` tooltip. Nothing has moved or changed size.

- [ ] **Step 5: Commit**

```bash
git add frontend/index.html frontend/src/components/AppSidebar.tsx
git commit -m "feat(brand): rename application shell to Nexis

Document title, description, and Open Graph tags, plus the sidebar
wordmark, logo alt text, and tooltip. All class names and layout are
preserved verbatim — this is a text change only.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>"
```

---

### Task 7: Frontend page and component copy

Thirteen files carrying brand text in user-facing copy.

**Files:**
- Modify: `frontend/src/pages/Landing.tsx:17,32,53,147,239,254`
- Modify: `frontend/src/pages/Signup.tsx:765,800,814`
- Modify: `frontend/src/pages/HelpDocs.tsx:31,151,395`
- Modify: `frontend/src/components/DataroomPanel.tsx:142,368,381`
- Modify: `frontend/src/pages/PublicProfile.tsx:176,260`
- Modify: `frontend/src/pages/Onboarding.tsx:72,98`
- Modify: `frontend/src/pages/NewDeal.tsx:1192,1756`
- Modify: `frontend/src/pages/UserManagement.tsx:32,37`
- Modify: `frontend/src/components/ThirdPartyInviteDialog.tsx:65,67`
- Modify: `frontend/src/components/analytics/AnalyticsComingSoon.tsx:27,33`
- Modify: `frontend/src/pages/UnverifiedDecks.tsx:178`
- Modify: `frontend/src/pages/Login.tsx:122`
- Modify: `frontend/src/pages/BuildConnectionFromEmailPage.tsx:101`

**Interfaces:**
- Consumes: `BRAND` from `frontend/src/config/brand.ts` (Task 5).
- Produces: nothing.

- [ ] **Step 1: Add the import to each of the thirteen files**

```ts
import { BRAND } from "@/config/brand";
```

- [ ] **Step 2: Replace the copy in each file**

Every replacement below converts a plain string to a template literal or a JSX expression. Preserve all surrounding markup and class names exactly.

`Landing.tsx`:

```tsx
// line 17
`${BRAND.name} helps founders & investors 10x connections, find winning startups and get deals done.`
// line 32
`Curated dealflow from ${BRAND.name} (or bring your own pipeline). Our AI synthesizes every deal so you can focus on being a great investor.`
// line 53 — class list unchanged
<h1 className="text-xl font-bold tracking-[0.18em] uppercase text-[#4DB88A]">{BRAND.name}</h1>
// line 147
Whether you’re fundraising or looking for your next deal, {BRAND.name} gets you to faster outcomes.
// line 239
Join startups and investors using {BRAND.name} to move faster together.
// line 254
<p>&copy; 2025 {BRAND.name}. All rights reserved.</p>
```

`Signup.tsx`:

```tsx
// line 765
toast({ title: "All set!", description: `Welcome to ${BRAND.name}` });
// line 800 — class list unchanged
<Link to="/" className="text-xl font-bold tracking-[0.18em] uppercase text-[#4DB88A]">{BRAND.name}</Link>
// line 814
<h1 className="text-4xl font-bold text-foreground mb-4">Join {BRAND.name}</h1>
```

`HelpDocs.tsx`:

```tsx
// line 31
title: `Getting Started with ${BRAND.name}`,
// line 151
Find answers, get support, and learn how to make the most of {BRAND.name}
// line 395 — this is a placeholder address, not a live mailbox
{BRAND.supportEmail}
```

`DataroomPanel.tsx`:

```tsx
// line 142
: (res.message ?? `We can't read that folder. Share it with the ${BRAND.name} Drive service account (Viewer).`)
// line 368
<CardTitle>Sync your dataroom with {BRAND.name}</CardTitle>
// line 381
Already have your own dataroom? Add the link here and we’ll sync daily to your private {BRAND.name} drive. This helps investors with a smooth due diligence process.
```

`PublicProfile.tsx`:

```tsx
// line 176
{user.user_bio || `No biography provided. This user is a dedicated member of the ${BRAND.name} community.`}
// line 260
You are actively connected with this member on {BRAND.name}.
```

`Onboarding.tsx`:

```tsx
// line 72
title: `Welcome to ${BRAND.name}!`,
// line 98
<h1 className="text-3xl font-bold">Welcome to {BRAND.name}</h1>
```

`NewDeal.tsx`:

```tsx
// line 1192
title = `Founder already on ${BRAND.name}`;
// line 1756
{' '}If this is unexpected, contact <a className="underline" href={`mailto:${BRAND.supportEmail}`}>{BRAND.supportEmail}</a>.
```

`UserManagement.tsx` — these are seed/mock rows, not live data:

```tsx
// line 32
email: "admin@nexis.com",
// line 37
company: BRAND.name,
```

`ThirdPartyInviteDialog.tsx`:

```tsx
// line 65
const subject = encodeURIComponent(`Please accept your ${BRAND.name} founder invite`);
// line 67
`Hi,\n\nYou already have a pending founder invite on ${BRAND.name}. Please open your invite email and accept it to continue verification.\n\nIf you cannot find it, please check Spam/Promotions as well.\n`
```

`AnalyticsComingSoon.tsx`:

```tsx
// line 27
We're designing the analytics experience for {BRAND.name} and would love your feedback or ideas.
// line 33
onClick={() => window.location.href = `mailto:${BRAND.supportEmail}`}
```

`UnverifiedDecks.tsx`:

```tsx
// line 178
title: `Founder already on ${BRAND.name}`,
```

`Login.tsx`:

```tsx
// line 122
<CardDescription>Sign in to your {BRAND.name} account</CardDescription>
```

`BuildConnectionFromEmailPage.tsx`:

```tsx
// line 101
We’ve sent a connection request in {BRAND.name}. You can manage it from your Connections page.
```

- [ ] **Step 3: Verify no brand literal survives**

```bash
cd frontend && grep -rni legacybrand src/
```

Expected: no output. If `config/brand.ts` shows up, that is the intended `legacybrand.cc` fallback — confirm the hit is only on that line and only in that file.

- [ ] **Step 4: Verify the build**

```bash
cd frontend && npx tsc --noEmit && npm run build
```

Expected: clean compile, successful build.

- [ ] **Step 5: Visually confirm the changed surfaces**

```bash
cd frontend && npm run dev
```

Walk: `/` (landing hero, footer, features), `/login` (card description), `/signup` (wordmark, heading, and the success toast after a signup), `/onboarding` (heading), `/deals/new` (support link in the duplicate-founder notice), and a deal's dataroom panel. Confirm every string reads Nexis and no layout shifted.

- [ ] **Step 6: Commit**

```bash
git add frontend/src
git commit -m "feat(brand): rename frontend copy to Nexis

Routes all thirteen files carrying brand text through the BRAND config
module. Support addresses become configurable rather than hardcoded.
All markup and class names are preserved verbatim.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>"
```

---

### Task 8: Brand assets

**Files:**
- Create: `frontend/public/logo1.png` (replace), `frontend/public/logo.png` (replace), `frontend/public/og-image.png` (replace), `frontend/public/favicon.ico` (replace), `frontend/public/favicon-16x16.png` (replace), `frontend/public/favicon-32x32.png` (replace)
- Delete: `frontend/public/dealx.svg`, `frontend/public/logo2.png`, `frontend/public/legacybrand_logo_wo_text.png`

**Interfaces:**
- Consumes: `BRAND.logoMark` from Task 5 — the only component reference to a logo file.
- Produces: nothing.

**Blocking input:** this task cannot start until Nexis logo artwork exists. If artwork is not ready, skip to Task 9 and return here later. Everything else in this plan is independent of it.

- [ ] **Step 1: Confirm which assets are actually referenced**

```bash
cd frontend
grep -rn "logo1.png\|logo.png\|logo2.png\|legacybrand_logo_wo_text\|dealx.svg\|og-image" src/ index.html
```

Expected: exactly two hits — `src/config/brand.ts` (`/logo1.png`) and `index.html` (`/og-image.png`). Everything else in `public/` is orphaned.

- [ ] **Step 2: Delete the orphaned assets**

```bash
cd frontend/public && rm dealx.svg logo2.png legacybrand_logo_wo_text.png
```

These total 2.4 MB and nothing references them. `dealx.svg` is 197 KB of dead weight from the pre-LegacyBrand name.

- [ ] **Step 3: Replace the referenced assets**

Drop the Nexis artwork in at the same paths and filenames, so no code changes:
- `logo1.png` — sidebar mark, rendered at 20 px tall. Supply at 2× (40 px) minimum.
- `logo.png` — full logo, currently unreferenced but kept for future use.
- `og-image.png` — 1200×630 social card.
- `favicon.ico`, `favicon-16x16.png`, `favicon-32x32.png`.

Note `index.html` has no `<link rel="icon">` tag; the browser picks up `/favicon.ico` by convention. That is existing behavior — do not add tags in this plan.

- [ ] **Step 4: Verify**

```bash
cd frontend && npm run build && npm run dev
```

Confirm in the browser: the tab icon is the Nexis favicon, and the collapsed sidebar shows the Nexis mark at the same size as before.

- [ ] **Step 5: Commit**

```bash
git add frontend/public
git commit -m "feat(brand): replace LegacyBrand logo and favicon assets with Nexis

Also removes three orphaned assets totalling 2.4 MB: dealx.svg (from the
pre-LegacyBrand name), logo2.png, and legacybrand_logo_wo_text.png. Nothing in
src/ or index.html referenced any of them.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>"
```

---

### Task 9: Repository documentation and shell scripts

**Files:**
- Modify: `README.md`
- Modify: `scripts/start.sh:3`, `scripts/stop.sh:3,6`
- Modify: `docs/GCP-VM-SETUP-FOR-LEGACYBRAND.md` and other `docs/` files containing the old name

**Interfaces:**
- Consumes: nothing.
- Produces: nothing.

Note: `scripts/deploy-frontend.sh`, `scripts/quick-update.sh`, `scripts/prod-config-template.sh`, `scripts/setup-and-deploy.sh`, `scripts/setup-and-deploy-exceptdb.sh`, and `scripts/run-rewrite-pitch-deck-urls.sh` are **excluded** — they contain live GCP and database identifiers and belong to phase P6.

- [ ] **Step 1: Update the README**

Replace the heading and prose occurrences of `LegacyBrand` with `Nexis`. Leave every command, port, path, database name (`dealx_user`, `dealx_db`), and URL exactly as written — those are still accurate.

Add a short section documenting the new configuration surface:

```markdown
### Branding configuration

Product branding lives in two modules:

- `frontend/src/config/brand.ts`
- `backend/src/common/brand.ts`

Support address and website URL are read from the environment and fall back
to the current values, because no Nexis domain is owned yet:

| Variable | Side | Falls back to |
|---|---|---|
| `VITE_SUPPORT_EMAIL` | frontend | `info@legacybrand.cc` |
| `VITE_WEBSITE_URL` | frontend | `https://legacybrand.cc` |
| `SUPPORT_EMAIL` | backend | `info@legacybrand.cc` |
| `FRONTEND_URL` | backend | `https://legacybrand.cc` |
| `APP_LOGO_URL` | backend | `''` (email logo) |
```

- [ ] **Step 2: Update the start and stop script banners**

```bash
# scripts/start.sh:3 and scripts/stop.sh:3 — comment
# Nexis Startup Script   /   # Nexis Stop Script
# scripts/stop.sh:6 — echo
echo "🛑 Stopping Nexis services..."
```

- [ ] **Step 3: Update the docs directory**

```bash
grep -rli legacybrand docs/
```

Replace prose occurrences with `Nexis`. Do **not** rewrite GCP project names, service names, bucket names, or hostnames inside those documents — they describe infrastructure that still carries the old identifiers until P6. Rename `docs/GCP-VM-SETUP-FOR-LEGACYBRAND.md` to `docs/GCP-VM-SETUP-FOR-NEXIS.md` with `git mv`.

Leave `docs/superpowers/specs/2026-08-04-nexis-rebrand-design.md` untouched — it documents the old names deliberately.

- [ ] **Step 4: Verify the excluded set is exactly what you expect**

```bash
grep -rli legacybrand --exclude-dir=node_modules --exclude-dir=.git . 
```

Expected remaining files, and nothing else:
- `backend/src/stats/stats.service.ts` — sheet tab name, P6
- `backend/src/main.ts` — CORS fallback URL, P6
- `backend/cors.json` — CORS origin, P6
- `frontend/src/config/brand.ts` and `backend/src/common/brand.ts` — domain fallbacks, deferred
- `scripts/deploy-frontend.sh`, `scripts/quick-update.sh`, `scripts/prod-config-template.sh`, `scripts/run-rewrite-pitch-deck-urls.sh` — GCP identifiers, P6
- `docs/superpowers/specs/2026-08-04-nexis-rebrand-design.md` — the spec itself

Any file outside this list is a miss. Go back and fix it.

- [ ] **Step 5: Commit**

```bash
git add -f README.md scripts/start.sh scripts/stop.sh docs/
git commit -m "docs(brand): rename documentation and dev scripts to Nexis

Documents the new brand configuration modules and the environment
variables that override the domain fallbacks. Deployment scripts are
deliberately untouched — they carry live GCP identifiers renamed in
phase P6.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>"
```

---

### Task 10: Full-stack verification and merge

**Files:** none modified.

**Interfaces:**
- Consumes: everything from Tasks 1–9.
- Produces: a merged `main` on the `nexis` remote.

- [ ] **Step 1: Run the backend test suite**

```bash
cd backend && npm test
```

Expected: PASS, including the three new suites from Tasks 1–3.

- [ ] **Step 2: Build both applications**

```bash
cd backend && npx tsc --noEmit
cd ../frontend && npx tsc --noEmit && npm run build
```

Expected: all clean.

- [ ] **Step 3: Start the full stack and smoke-test**

Follow the README order — mlend on 5000, backend on 8000, frontend on 8080. Then walk:

1. `/login` — card description reads Nexis; log in successfully
2. `/deals` — the list loads with data
3. Sidebar — wordmark reads NEXIS; collapse and expand it
4. `/deals/new` — the form loads and submits
5. Open a deal — the detail page and dataroom panel render
6. Trigger a password reset and confirm the received email is Nexis-branded, its logo renders, and its footer links correctly

Anything that behaved a certain way before must behave identically now. This plan changed no logic.

- [ ] **Step 4: Confirm the brand surface is clean**

```bash
grep -rli legacybrand --exclude-dir=node_modules --exclude-dir=.git --exclude-dir=dist .
```

Expected: only the P6-deferred list from Task 9 Step 4.

- [ ] **Step 5: Merge and push**

```bash
git checkout main
git merge --no-ff feat/nexis-brand-rename
git push nexis main
```

- [ ] **Step 6: Tag the milestone**

```bash
git tag -a v-nexis-p1p2 -m "Nexis brand rename complete (phases P1-P2)"
git push nexis v-nexis-p1p2
```

---

## What This Plan Does Not Cover

Each of the following gets its own plan, written after this one ships:

- **P3 — Theme foundation.** `darkMode: "media"` to `"class"`, splitting `index.css` `:root` into light and dark blocks, converting the 18 literal-hex colors in `tailwind.config.ts` to CSS-variable references, mounting the missing `next-themes` `ThemeProvider`, adding a theme toggle, clearing the 39 arbitrary hex classes, and re-auditing the 51 `dark:` variants.
- **P4 — Design language.** New palette in both modes, type scale, spacing, radii, elevation, and restyling the shared shadcn primitives.
- **P5 — Page redesign.** Behavior-contract-first redesign of 28 pages, including splitting `NewDeal.tsx` (2,388 lines), `Editors.tsx` (1,928), `DealDetail.tsx` (1,611), and `Signup.tsx` (1,483).
- **P6 — Infrastructure rename.** `DEALX_*` to `NEXIS_*`, `dealx_db` to `nexis_db_dev`, the GCP project and service rename, and the `'LegacyBrand Dump'` sheet tab migration.
