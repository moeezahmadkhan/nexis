import * as crypto from 'crypto';

export interface EmailConnectionTokenPayload {
  founderUserId: string;
  investorUserId: string;
  dealId: string;
  action: 'saved' | 'high_score';
  exp: number; // epoch seconds
}

const DEFAULT_TTL_SECONDS = 7 * 24 * 60 * 60; // 7 days

function getSecret(): string {
  const secret = process.env.EMAIL_TOKEN_SECRET || process.env.JWT_SECRET;
  if (!secret) {
    throw new Error('EMAIL_TOKEN_SECRET (or JWT_SECRET) is not configured');
  }
  return secret;
}

export function signEmailConnectionToken(
  payload: Omit<EmailConnectionTokenPayload, 'exp'>,
  ttlSeconds: number = DEFAULT_TTL_SECONDS,
): string {
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const body: EmailConnectionTokenPayload = { ...payload, exp };
  const json = JSON.stringify(body);
  const base = Buffer.from(json, 'utf8').toString('base64url');
  const hmac = crypto
    .createHmac('sha256', getSecret())
    .update(base)
    .digest('base64url');
  return `${base}.${hmac}`;
}

export function verifyEmailConnectionToken(token: string): EmailConnectionTokenPayload {
  const [base, sig] = token.split('.');
  if (!base || !sig) {
    throw new Error('Invalid token format');
  }

  const expectedSig = crypto
    .createHmac('sha256', getSecret())
    .update(base)
    .digest('base64url');

  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expectedSig))) {
    throw new Error('Invalid token signature');
  }

  const json = Buffer.from(base, 'base64url').toString('utf8');
  const payload = JSON.parse(json) as EmailConnectionTokenPayload;

  const now = Math.floor(Date.now() / 1000);
  if (payload.exp && payload.exp < now) {
    throw new Error('Token has expired');
  }

  return payload;
}

