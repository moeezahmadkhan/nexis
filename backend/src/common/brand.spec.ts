/* eslint-disable @typescript-eslint/no-require-imports */
// BRAND reads process.env at module load, so each test re-requires the module
// after jest.resetModules() to pick up that test's environment. Dynamic
// `await import()` cannot be used here: ts-jest compiles to CommonJS and Jest
// rejects the import callback without --experimental-vm-modules.

describe('BRAND', () => {
  const OLD_ENV = process.env;

  const loadBrand = (): typeof import('./brand') => require('./brand');

  beforeEach(() => {
    jest.resetModules();
    process.env = { ...OLD_ENV };
  });

  afterAll(() => {
    process.env = OLD_ENV;
  });

  it('exposes the Nexis display names', () => {
    const { BRAND } = loadBrand();
    expect(BRAND.name).toBe('Nexis');
    expect(BRAND.nameFull).toBe('Nexis AI');
  });

  it('exposes the tagline used in email footers', () => {
    const { BRAND } = loadBrand();
    expect(BRAND.tagline).toBe('Structured startup deals for faster diligence');
  });

  it('falls back to the current support address when SUPPORT_EMAIL is unset', () => {
    delete process.env.SUPPORT_EMAIL;
    const { BRAND } = loadBrand();
    expect(BRAND.supportEmail).toBe('info@nexis.example.com');
  });

  it('prefers SUPPORT_EMAIL when it is set', () => {
    process.env.SUPPORT_EMAIL = 'hello@example.com';
    const { BRAND } = loadBrand();
    expect(BRAND.supportEmail).toBe('hello@example.com');
  });

  it('falls back to the current website when FRONTEND_URL is unset', () => {
    delete process.env.FRONTEND_URL;
    const { BRAND } = loadBrand();
    expect(BRAND.websiteUrl).toBe('https://nexis.example.com');
  });

  it('prefers FRONTEND_URL when it is set', () => {
    process.env.FRONTEND_URL = 'https://example.com';
    const { BRAND } = loadBrand();
    expect(BRAND.websiteUrl).toBe('https://example.com');
  });

  it('defaults the email logo URL to an empty string when APP_LOGO_URL is unset', () => {
    delete process.env.APP_LOGO_URL;
    const { BRAND } = loadBrand();
    expect(BRAND.logoUrl).toBe('');
  });

  it('builds an RFC-shaped From header from the mail user', () => {
    const { buildFrom } = loadBrand();
    expect(buildFrom('bot@example.com')).toBe('"Nexis" <bot@example.com>');
  });

  it('builds a From header with an empty address when the mail user is unset', () => {
    const { buildFrom } = loadBrand();
    expect(buildFrom(undefined)).toBe('"Nexis" <>');
  });
});
