/* eslint-disable @typescript-eslint/no-require-imports */
// BRAND resolves its env-backed values once, at module load. In the running
// app that is correct — the environment is set before Nest boots. Here it
// means the environment must be set BEFORE mailer.service is required, so
// each test resets the module registry and re-requires rather than using a
// top-level import.

describe('MailerService branding', () => {
  const OLD_ENV = process.env;
  let service: any;
  let sent: any[];

  beforeEach(() => {
    jest.resetModules();
    process.env = { ...OLD_ENV };
    process.env.NODE_ENV = 'test';
    // Set these so the domain assertions below test configurability
    // rather than the nexis.example.com fallback.
    process.env.SUPPORT_EMAIL = 'hello@example.com';
    process.env.FRONTEND_URL = 'https://example.com';
    process.env.APP_LOGO_URL = 'https://example.com/logo.png';
    process.env.MAIL_USER = 'bot@example.com';

    const { MailerService } = require('./mailer.service');
    service = new MailerService();
    sent = [];
    // Replace the transport so nothing leaves the process.
    service.transporter = {
      sendMail: async (opts: any) => {
        sent.push(opts);
        return { messageId: 'test' };
      },
    };
  });

  afterAll(() => {
    process.env = OLD_ENV;
  });

  const founderInvite = () =>
    service.sendFounderInvite({
      toEmail: 'founder@example.com',
      startupName: 'Acme',
      signupUrl: 'https://example.com/signup',
    });

  it('sends the founder invite from the Nexis display name', async () => {
    await founderInvite();
    expect(sent).toHaveLength(1);
    expect(sent[0].from).toBe('"Nexis" <bot@example.com>');
  });

  it('names Nexis in the founder invite subject', async () => {
    await founderInvite();
    expect(sent[0].subject).toBe('An investor has nominated Acme to join Nexis');
  });

  it('leaves no trace of the old brand in the founder invite', async () => {
    await founderInvite();
    expect(JSON.stringify(sent[0]).toLowerCase()).not.toContain('dealx');
  });

  it('leaves no trace of the old brand in the password reset email', async () => {
    await service.sendPasswordResetEmail('user@example.com', 'https://example.com/reset');
    expect(JSON.stringify(sent[0]).toLowerCase()).not.toContain('dealx');
  });

  it('leaves no trace of the old brand in the co-founder invite', async () => {
    await service.sendCoFounderInvite({
      toEmail: 'cofounder@example.com',
      founderName: 'Dana',
      coFounderName: 'Sam',
      startupName: 'Acme',
      signupUrl: 'https://example.com/signup',
    });
    expect(JSON.stringify(sent[0]).toLowerCase()).not.toContain('dealx');
  });

  it('names Nexis, not the older DealX brand, in the deck verification email', async () => {
    await service.sendPitchDeckUploadedVerification('founder@example.com', 'Dana', 'Acme');
    expect(sent[0].subject).toBe('Verify your pitch deck to go live on Nexis');
    expect(JSON.stringify(sent[0])).not.toContain('DealX');
  });

  it('names Nexis, not the older DealX brand, in the deal-live email', async () => {
    await service.sendDealLive('founder@example.com', 'Dana', 'Acme', 'deal-1');
    expect(sent[0].subject).toBe('🚀 Your startup is now live on Nexis');
    expect(JSON.stringify(sent[0])).not.toContain('DealX');
  });

  it('names Nexis, not the older DealX brand, in the invite-investors reminder', async () => {
    await service.sendInviteInvestorsReminder('founder@example.com', 'Dana', 'deal-1');
    expect(JSON.stringify(sent[0])).not.toContain('DealX');
  });

  it('renders the configured support address rather than a hardcoded one', async () => {
    await founderInvite();
    const blob = JSON.stringify(sent[0]);
    expect(blob).toContain('hello@example.com');
  });

  it('never renders the literal string undefined into an email', async () => {
    // Regression guard: SUPPORT_EMAIL and FRONTEND_URL were read straight
    // from process.env, so an unset variable rendered "undefined" to users.
    await founderInvite();
    expect(JSON.stringify(sent[0])).not.toContain('undefined');
  });

  it('still renders a real support address when SUPPORT_EMAIL is unset', async () => {
    jest.resetModules();
    delete process.env.SUPPORT_EMAIL;
    const { MailerService } = require('./mailer.service');
    const fallbackService: any = new MailerService();
    const captured: any[] = [];
    fallbackService.transporter = {
      sendMail: async (opts: any) => {
        captured.push(opts);
        return { messageId: 'test' };
      },
    };
    await fallbackService.sendFounderInvite({
      toEmail: 'founder@example.com',
      startupName: 'Acme',
      signupUrl: 'https://example.com/signup',
    });
    expect(JSON.stringify(captured[0])).not.toContain('undefined');
    expect(JSON.stringify(captured[0])).toContain('info@nexis.example.com');
  });
});
