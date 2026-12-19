import crypto from 'node:crypto';

const STATE_TTL_MS = 10 * 60 * 1000;

const hmac = (data, secret) => crypto.createHmac('sha256', secret).update(data).digest('base64url');

/** OAuth `state`: base64url JSON + HMAC, valid for 10 minutes, so it can't be forged or replayed later. */
export const signOAuthState = (payload, secret, now = Date.now()) => {
  const body = Buffer.from(
    JSON.stringify({ ...payload, exp: now + STATE_TTL_MS }),
    'utf8',
  ).toString('base64url');
  return `${body}.${hmac(body, secret)}`;
};

/** The payload, or null if the state is missing, tampered with, unsigned or expired. */
export const verifyOAuthState = (state, secret, now = Date.now()) => {
  if (typeof state !== 'string') return null;
  const parts = state.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  const expected = Buffer.from(hmac(body, secret));
  const given = Buffer.from(sig);
  if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    return typeof payload?.exp === 'number' && payload.exp > now ? payload : null;
  } catch {
    return null;
  }
};
