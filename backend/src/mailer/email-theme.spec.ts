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
    expect(emailHeader().toLowerCase()).not.toContain('silmaril');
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

  it('uses the theme footer colour rather than a hardcoded hex', () => {
    expect(emailFooter()).toContain(`color:${EMAIL_THEME.footer}`);
  });

  it('does not mention the old brand name', () => {
    expect(emailFooter()).not.toContain('Silmaril');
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
