/**
 * Google sign-in: signed OAuth state, the app (recruitkr://) flow bound by a
 * PKCE-style verifier, one-time codes in Mongo, and Google's email_verified.
 * Run with: npm test
 */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { afterEach, describe, it } from 'node:test';

process.env.MONGODB_URI ||= 'mongodb://localhost/test';
process.env.JWT_ACCESS_SECRET ||= 'a'.repeat(40);
process.env.JWT_REFRESH_SECRET ||= 'b'.repeat(40);
process.env.IMAGEKIT_PUBLIC_KEY ||= 'public_test_key';
process.env.IMAGEKIT_PRIVATE_KEY ||= 'private_test_key';
process.env.IMAGEKIT_URL_ENDPOINT ||= 'https://ik.imagekit.io/test';
process.env.BCRYPT_OR_ARGON2_PEPPER ||= 'pepper'.repeat(4);
process.env.GOOGLE_OAUTH_CLIENT_ID ||= 'test-client-id.apps.googleusercontent.com';
process.env.GOOGLE_OAUTH_CLIENT_SECRET ||= 'test-client-secret';
process.env.FRONTEND_URL ||= 'https://www.recruitkr.com';

const { signOAuthState, verifyOAuthState } = await import('../src/utils/oauth.js');
const { googleStart, googleCallback, oauthExchange, oauthStateSecret } =
  await import('../src/controllers/auth.controller.js');
const { OAuthCode } = await import('../src/models/OAuthCode.js');
const { User } = await import('../src/models/User.js');
const { CandidateProfile } = await import('../src/models/CandidateProfile.js');

const SECRET = 'state-secret';
const sha256 = (v) => crypto.createHash('sha256').update(v).digest('hex');
const VERIFIER = 'f'.repeat(64);
const CHALLENGE = sha256(VERIFIER);

// Minimal Express doubles. `run` resolves with whatever the handler did.
const run = (handler, req) =>
  new Promise((resolve) => {
    const res = {
      cookies: [],
      cookie(name) {
        this.cookies.push(name);
        return this;
      },
      clearCookie() {
        return this;
      },
      redirect(url) {
        resolve({ redirect: url, res: this });
      },
      status(code) {
        this.statusCode = code;
        return this;
      },
      json(body) {
        resolve({ status: this.statusCode, body, res: this });
      },
    };
    handler({ query: {}, body: {}, cookies: {}, ...req }, res, (error) => resolve({ error, res }));
  });

const stateFromGoogleUrl = (url) => new URL(url).searchParams.get('state');

const stubs = [];
const stub = (obj, key, value) => {
  stubs.push([obj, key, obj[key]]);
  obj[key] = value;
};
afterEach(() => {
  while (stubs.length) {
    const [obj, key, value] = stubs.pop();
    obj[key] = value;
  }
});

// Google's token + userinfo endpoints.
const stubGoogle = (profile) =>
  stub(globalThis, 'fetch', async (url) => ({
    ok: true,
    json: async () => (String(url).includes('token') ? { access_token: 'google-at' } : profile),
  }));

// Stand-in for a mongoose query: chainable and awaitable.
const chain = (value) => ({
  select: () => chain(value),
  lean: () => chain(value),
  exec: async () => value,
  then: (resolve) => resolve(value),
});

describe('signOAuthState / verifyOAuthState', () => {
  it('round-trips a payload', () => {
    const state = signOAuthState({ role: 'candidate', app: true, challenge: CHALLENGE }, SECRET);
    const parsed = verifyOAuthState(state, SECRET);
    assert.equal(parsed.role, 'candidate');
    assert.equal(parsed.app, true);
    assert.equal(parsed.challenge, CHALLENGE);
  });

  it('rejects a tampered payload', () => {
    const state = signOAuthState({ role: 'candidate' }, SECRET);
    const [, sig] = state.split('.');
    const forged = `${Buffer.from(JSON.stringify({ role: 'client', exp: Date.now() + 1e6 })).toString('base64url')}.${sig}`;
    assert.equal(verifyOAuthState(forged, SECRET), null);
  });

  it('rejects an expired state, the old unsigned format, and garbage', () => {
    const old = signOAuthState({ role: 'candidate' }, SECRET, Date.now() - 11 * 60 * 1000);
    assert.equal(verifyOAuthState(old, SECRET), null);
    const unsigned = Buffer.from(JSON.stringify({ role: 'candidate' })).toString('base64url');
    assert.equal(verifyOAuthState(unsigned, SECRET), null);
    assert.equal(verifyOAuthState('', SECRET), null);
    assert.equal(verifyOAuthState('a.b.c', SECRET), null);
  });
});

describe('googleStart', () => {
  it('app flow without a valid challenge is a 400', async () => {
    const { error } = await run(googleStart, { query: { app: '1', challenge: 'short' } });
    assert.equal(error?.statusCode, 400);
  });

  it('app flow signs app + challenge into state and forces the candidate role', async () => {
    const { redirect } = await run(googleStart, {
      query: { app: '1', challenge: CHALLENGE, role: 'client' },
    });
    assert.ok(redirect.startsWith('https://accounts.google.com/'));
    const parsed = verifyOAuthState(stateFromGoogleUrl(redirect), oauthStateSecret());
    assert.equal(parsed.app, true);
    assert.equal(parsed.challenge, CHALLENGE);
    assert.equal(parsed.role, 'candidate');
  });
});

describe('googleCallback', () => {
  const appState = async () =>
    stateFromGoogleUrl(
      (await run(googleStart, { query: { app: '1', challenge: CHALLENGE } })).redirect,
    );

  it('an unsigned or tampered state goes to the website error page', async () => {
    const unsigned = Buffer.from(JSON.stringify({ role: 'candidate' })).toString('base64url');
    const { redirect } = await run(googleCallback, { query: { code: 'c', state: unsigned } });
    assert.match(redirect, /^https:\/\/www\.recruitkr\.com\/login\?oauth=error&reason=failed/);
  });

  it('app flow: cancelling at Google returns to the app', async () => {
    const { redirect } = await run(googleCallback, {
      query: { error: 'access_denied', state: await appState() },
    });
    assert.equal(redirect, 'recruitkr://oauth?error=cancelled');
  });

  it('refuses a Google email that Google has not verified', async () => {
    stubGoogle({ email: 'a@b.com', sub: 'g1', email_verified: false });
    const { redirect } = await run(googleCallback, {
      query: { code: 'c', state: await appState() },
    });
    assert.equal(redirect, 'recruitkr://oauth?error=profile');
  });

  it('app flow success: stores a challenge-bound code, redirects to the app, sets no cookies', async () => {
    stubGoogle({ email: 'a@b.com', sub: 'g1', email_verified: true });
    const user = { id: 'u1', role: 'candidate', authProvider: 'google', save: async () => {} };
    stub(User, 'findOne', () => chain(user));
    stub(CandidateProfile, 'findOne', () => chain({ _id: 'p1' }));
    let stored;
    stub(OAuthCode, 'create', async (doc) => {
      stored = doc;
      return doc;
    });

    const { redirect, res } = await run(googleCallback, {
      query: { code: 'c', state: await appState() },
    });
    assert.ok(redirect.startsWith('recruitkr://oauth?code='), redirect);
    const code = redirect.slice('recruitkr://oauth?code='.length);
    assert.match(code, /^[a-f0-9]{64}$/);
    assert.equal(stored.codeHash, sha256(code));
    assert.equal(stored.challenge, CHALLENGE);
    assert.equal(stored.userId, 'u1');
    assert.ok(stored.accessToken && stored.refreshToken);
    assert.deepEqual(res.cookies, []);
  });

  it('website flow success is unchanged: cookies, /login?oauth=success&code=, code stored without a challenge', async () => {
    stubGoogle({ email: 'a@b.com', sub: 'g1', email_verified: true });
    const user = { id: 'u1', role: 'candidate', authProvider: 'google', save: async () => {} };
    stub(User, 'findOne', () => chain(user));
    stub(CandidateProfile, 'findOne', () => chain({ _id: 'p1' }));
    let stored;
    stub(OAuthCode, 'create', async (doc) => {
      stored = doc;
      return doc;
    });
    const webState = stateFromGoogleUrl(
      (await run(googleStart, { query: { redirect: '/jobs' } })).redirect,
    );

    const { redirect, res } = await run(googleCallback, { query: { code: 'c', state: webState } });
    const url = new URL(redirect);
    assert.equal(url.origin + url.pathname, 'https://www.recruitkr.com/login');
    assert.equal(url.searchParams.get('oauth'), 'success');
    assert.equal(url.searchParams.get('redirect'), '/jobs');
    assert.equal(stored.codeHash, sha256(url.searchParams.get('code')));
    assert.equal(stored.challenge, null);
    assert.deepEqual(res.cookies.sort(), ['accessToken', 'refreshToken']);
  });

  it("a new Google candidate's profile starts with the name Google gave", async () => {
    stubGoogle({ email: 'new@b.com', sub: 'g2', email_verified: true, name: '  Aryan Sharma ' });
    stub(User, 'findOne', () => chain(null));
    stub(User, 'create', async (doc) => ({ id: 'u2', ...doc, save: async () => {} }));
    stub(CandidateProfile, 'findOne', () => chain(null));
    let created;
    stub(CandidateProfile, 'create', async (doc) => {
      created = doc;
      return doc;
    });
    stub(OAuthCode, 'create', async (doc) => doc);

    const { redirect } = await run(googleCallback, { query: { code: 'c', state: await appState() } });
    assert.ok(redirect.startsWith('recruitkr://oauth?code='), redirect);
    assert.equal(created.fullName, 'Aryan Sharma');
    assert.equal(created.email, 'new@b.com');
  });

  it("an existing profile gets Google's name only where the name is empty", async () => {
    stubGoogle({ email: 'a@b.com', sub: 'g1', email_verified: true, name: 'Aryan Sharma' });
    const user = { id: 'u1', role: 'candidate', authProvider: 'google', save: async () => {} };
    stub(User, 'findOne', () => chain(user));
    stub(CandidateProfile, 'findOne', () => chain({ _id: 'p1' }));
    let update;
    stub(CandidateProfile, 'updateOne', (filter, change) => {
      update = { filter, change };
      return chain({ modifiedCount: 1 });
    });
    stub(OAuthCode, 'create', async (doc) => doc);

    await run(googleCallback, { query: { code: 'c', state: await appState() } });
    // The filter is what keeps a name the candidate typed from being overwritten.
    assert.deepEqual(update.filter, { userId: 'u1', fullName: { $in: [null, ''] } });
    assert.deepEqual(update.change, { $set: { fullName: 'Aryan Sharma' } });
  });
});

describe('oauthExchange', () => {
  const entry = { userId: 'u1', accessToken: 'at', refreshToken: 'rt' };

  it('app code: looks up by code hash AND the verifier hash, and returns tokens', async () => {
    let filter;
    stub(OAuthCode, 'findOneAndDelete', (f) => {
      filter = f;
      return chain(entry);
    });
    stub(User, 'findById', () => chain({ _id: 'u1', email: 'a@b.com', role: 'candidate' }));
    const code = '1'.repeat(64);
    const { status, body } = await run(oauthExchange, { body: { code, verifier: VERIFIER } });
    assert.equal(filter.codeHash, sha256(code));
    assert.equal(filter.challenge, CHALLENGE);
    assert.ok(filter.expiresAt.$gt instanceof Date);
    assert.equal(status, 200);
    assert.equal(body.data.accessToken, 'at');
    assert.equal(body.data.refreshToken, 'rt');
  });

  it('web code (no verifier) only matches codes stored without a challenge', async () => {
    let filter;
    stub(OAuthCode, 'findOneAndDelete', (f) => {
      filter = f;
      return chain(null);
    });
    const { error } = await run(oauthExchange, { body: { code: '1'.repeat(64) } });
    assert.equal(filter.challenge, null);
    assert.equal(error?.statusCode, 401);
  });

  it('rejects malformed input without touching the database', async () => {
    stub(OAuthCode, 'findOneAndDelete', () => {
      throw new Error('should not query');
    });
    const { error } = await run(oauthExchange, { body: { code: { $ne: null } } });
    assert.equal(error?.statusCode, 401);
    const bad = await run(oauthExchange, { body: { code: '1'.repeat(64), verifier: 'x' } });
    assert.equal(bad.error?.statusCode, 401);
  });
});
