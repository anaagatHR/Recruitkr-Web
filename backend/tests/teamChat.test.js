/**
 * Candidate <-> RecruitKr team chat (mobile app) and in-app account deletion:
 * the OS shared-secret guard, the staff reply/read routes, the team-thread
 * find-or-create, staffName serialization, the OS webhook, DELETE /users/me
 * validation, and CORS for Origin-less (native app) requests.
 * Models are stubbed in memory; no database is needed. Run with: npm test
 */
import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';

process.env.MONGODB_URI ||= 'mongodb://localhost/test';
process.env.JWT_ACCESS_SECRET ||= 'a'.repeat(40);
process.env.JWT_REFRESH_SECRET ||= 'b'.repeat(40);
process.env.IMAGEKIT_PUBLIC_KEY ||= 'public_test_key';
process.env.IMAGEKIT_PRIVATE_KEY ||= 'private_test_key';
process.env.IMAGEKIT_URL_ENDPOINT ||= 'https://ik.imagekit.io/test';
process.env.BCRYPT_OR_ARGON2_PEPPER ||= 'pepper'.repeat(4);
process.env.RK_INTERNAL_SECRET = 'test-internal-secret-0123456789';
process.env.OS_API_URL = 'https://os-api.example.test';

const express = (await import('express')).default;
const mongoose = (await import('mongoose')).default;
const { env } = await import('../src/config/env.js');
const { errorHandler } = await import('../src/middlewares/errorHandler.js');
const { secretsMatch } = await import('../src/middlewares/internalAuth.js');
const { default: internalRoutes } = await import('../src/routes/internal.routes.js');
const { default: messageRoutes } = await import('../src/routes/message.routes.js');
const { default: userRoutes } = await import('../src/routes/user.routes.js');
const { serializeMessage } = await import('../src/controllers/message.controller.js');
const teamChat = await import('../src/services/teamChat.service.js');
const { signAccessToken } = await import('../src/utils/jwt.js');
const { hashPassword } = await import('../src/utils/security.js');
const { User } = await import('../src/models/User.js');
const { Conversation } = await import('../src/models/Conversation.js');
const { Message } = await import('../src/models/Message.js');
const { CandidateProfile } = await import('../src/models/CandidateProfile.js');
const { Resume } = await import('../src/models/Resume.js');
const { CandidateFile } = await import('../src/models/CandidateFile.js');
const { Application } = await import('../src/models/Application.js');

const SECRET = process.env.RK_INTERNAL_SECRET;
const oid = () => new mongoose.Types.ObjectId().toString();

/** A query-ish chain: .select/.lean/.sort/.limit are no-ops, .exec/.lean/await resolve the value. */
const chain = (value) => {
  const c = {
    select: () => c,
    sort: () => c,
    limit: () => c,
    lean: () => c,
    exec: async () => value,
    then: (resolve, reject) => Promise.resolve(value).then(resolve, reject),
  };
  return c;
};

/** Replace static model methods for one test; restore() puts them back. */
const stubs = [];
const stub = (model, name, impl) => {
  stubs.push([model, name, model[name]]);
  model[name] = impl;
};
const restoreStubs = () => {
  while (stubs.length) {
    const [model, name, original] = stubs.pop();
    model[name] = original;
  }
};

const listen = async (mount) => {
  const app = express();
  app.use(express.json());
  mount(app);
  app.use(errorHandler);
  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  return { server, base: `http://127.0.0.1:${server.address().port}` };
};

describe('internal secret guard', () => {
  let ctx;
  before(async () => {
    ctx = await listen((app) => app.use('/api/v1/internal', internalRoutes));
  });
  after(() => {
    ctx.server.close();
    env.RK_INTERNAL_SECRET = SECRET;
  });
  beforeEach(() => {
    env.RK_INTERNAL_SECRET = SECRET;
    restoreStubs();
  });

  const post = (path, headers = {}, body = { body: 'Hello' }) =>
    fetch(`${ctx.base}/api/v1/internal${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
    });

  it('rejects a missing secret with 401', async () => {
    const res = await post(`/team-chat/${oid()}/messages`);
    assert.equal(res.status, 401);
  });

  it('rejects a wrong secret with 401', async () => {
    const res = await post(`/team-chat/${oid()}/read`, { 'x-internal-secret': 'nope' });
    assert.equal(res.status, 401);
    const res2 = await post(`/team-chat/${oid()}/read`, { 'x-internal-secret': `${SECRET}x` });
    assert.equal(res2.status, 401);
  });

  it('answers 503 when RK_INTERNAL_SECRET is unset', async () => {
    env.RK_INTERNAL_SECRET = undefined;
    const res = await post(`/team-chat/${oid()}/messages`, { 'x-internal-secret': SECRET });
    assert.equal(res.status, 503);
  });

  it('secretsMatch is exact', () => {
    assert.equal(secretsMatch(SECRET, SECRET), true);
    assert.equal(secretsMatch('', SECRET), false);
    assert.equal(secretsMatch(undefined, SECRET), false);
    assert.equal(secretsMatch(SECRET, undefined), false);
    assert.equal(secretsMatch(SECRET.slice(0, -1), SECRET), false);
  });

  it('404s a conversation that is not a team thread', async () => {
    teamChat.resetTeamUserCache();
    const teamId = oid();
    stub(User, 'findOne', () => chain({ _id: teamId }));
    stub(Conversation, 'findById', () => chain({ _id: oid(), candidateId: oid(), clientId: oid() }));
    const res = await post(`/team-chat/${oid()}/messages`, { 'x-internal-secret': SECRET });
    assert.equal(res.status, 404);
    const bad = await post('/team-chat/not-an-id/messages', { 'x-internal-secret': SECRET });
    assert.equal(bad.status, 404);
  });

  it('validates the body length (1-2000)', async () => {
    const empty = await post(`/team-chat/${oid()}/messages`, { 'x-internal-secret': SECRET }, { body: '  ' });
    assert.equal(empty.status, 400);
    const long = await post(
      `/team-chat/${oid()}/messages`,
      { 'x-internal-secret': SECRET },
      { body: 'x'.repeat(2001) },
    );
    assert.equal(long.status, 400);
  });

  it('posts a staff reply as the team account and updates the counters', async () => {
    teamChat.resetTeamUserCache();
    const teamId = oid();
    const convId = oid();
    const conv = {
      _id: new mongoose.Types.ObjectId(convId),
      candidateId: new mongoose.Types.ObjectId(),
      clientId: new mongoose.Types.ObjectId(teamId),
      unreadForCandidate: 2,
      unreadForClient: 5,
      saved: 0,
      save: async () => {
        conv.saved += 1;
      },
    };
    let created;
    stub(User, 'findOne', () => chain({ _id: teamId }));
    stub(Conversation, 'findById', () => chain(conv));
    stub(Message, 'create', async (doc) => {
      created = { ...doc, _id: new mongoose.Types.ObjectId(), createdAt: new Date() };
      return created;
    });

    const res = await post(
      `/team-chat/${convId}/messages`,
      { 'x-internal-secret': SECRET },
      { body: ' Hi there ', staffName: 'Asha', staffId: 'u-7' },
    );
    assert.equal(res.status, 201);
    const json = await res.json();
    assert.equal(json.success, true);
    assert.equal(json.data.body, 'Hi there');
    assert.equal(json.data.senderRole, 'client');
    assert.equal(json.data.staffName, 'Asha');
    assert.equal(created.senderId, teamId);
    assert.deepEqual(created.meta, { staffName: 'Asha', staffId: 'u-7', source: 'os' });
    assert.equal(conv.lastMessage, 'Hi there');
    assert.equal(conv.lastSenderRole, 'client');
    assert.equal(conv.unreadForCandidate, 3);
    assert.equal(conv.unreadForClient, 0);
    assert.equal(conv.saved, 1);
  });

  it('marks the candidate messages read', async () => {
    teamChat.resetTeamUserCache();
    const teamId = oid();
    const conv = {
      _id: new mongoose.Types.ObjectId(),
      candidateId: new mongoose.Types.ObjectId(),
      clientId: new mongoose.Types.ObjectId(teamId),
      unreadForClient: 3,
      save: async () => {},
    };
    let filter;
    stub(User, 'findOne', () => chain({ _id: teamId }));
    stub(Conversation, 'findById', () => chain(conv));
    stub(Message, 'updateMany', (f) => {
      filter = f;
      return chain({ modifiedCount: 3 });
    });
    const res = await post(`/team-chat/${conv._id}/read`, { 'x-internal-secret': SECRET }, {});
    assert.equal(res.status, 200);
    assert.deepEqual((await res.json()).data, { updated: 3 });
    assert.equal(filter.senderRole, 'candidate');
    assert.equal(filter.readAt, null);
    assert.equal(conv.unreadForClient, 0);
  });
});

describe('serializeMessage staffName', () => {
  const base = {
    _id: new mongoose.Types.ObjectId(),
    conversationId: new mongoose.Types.ObjectId(),
    senderId: new mongoose.Types.ObjectId(),
    senderRole: 'client',
    body: 'hi',
    createdAt: new Date(),
  };
  it('carries meta.staffName', () => {
    assert.equal(serializeMessage({ ...base, meta: { staffName: 'Ravi' } }, 'x').staffName, 'Ravi');
  });
  it("is '' without it", () => {
    assert.equal(serializeMessage({ ...base, meta: null }, 'x').staffName, '');
    assert.equal(serializeMessage({ ...base, meta: { mode: 'video' } }, 'x').staffName, '');
  });
});

describe('ensureTeamThread (find-or-create)', () => {
  const realFetch = globalThis.fetch;
  after(() => {
    globalThis.fetch = realFetch;
    restoreStubs();
  });

  it('creates one thread and one welcome message, however often it is called', async () => {
    restoreStubs();
    teamChat.resetTeamUserCache();
    const candidateId = oid();
    const users = [];
    const conversations = [];
    const messages = [];
    const webhooks = [];
    globalThis.fetch = async (url, init) => {
      webhooks.push({ url, init });
      return { ok: true, status: 200 };
    };

    const makeConv = (doc) => {
      const conv = { _id: new mongoose.Types.ObjectId(), systemSeeded: false, unreadForCandidate: 0, ...doc };
      conv.save = async () => conv;
      return conv;
    };
    const matches = (doc, filter) =>
      Object.entries(filter).every(([key, value]) => String(doc[key] ?? null) === String(value ?? null));

    stub(User, 'findOne', (filter) =>
      chain(users.find((u) => (filter.isTeamAccount ? u.isTeamAccount : u.email === filter.email)) || null),
    );
    stub(User, 'create', async (doc) => {
      const user = { ...doc, _id: new mongoose.Types.ObjectId() };
      users.push(user);
      return user;
    });
    stub(User, 'findById', () => chain({ email: 'cand@example.com', mobile: '9999999999' }));
    stub(CandidateProfile, 'findOne', () => chain({ fullName: 'Priya Sharma' }));
    stub(Resume, 'findOne', () => chain({ resumeType: 'uploaded', resumeUrl: 'https://files/r.pdf' }));
    stub(Conversation, 'findOne', (filter) => chain(conversations.find((c) => matches(c, filter)) || null));
    stub(Conversation, 'create', async (doc) => {
      const conv = makeConv(doc);
      conversations.push(conv);
      return conv;
    });
    stub(Conversation, 'findOneAndUpdate', (filter, update) => {
      const conv = conversations.find((c) => String(c._id) === String(filter._id) && c.systemSeeded !== true);
      if (conv) Object.assign(conv, update.$set);
      return chain(conv || null);
    });
    stub(Conversation, 'findByIdAndUpdate', (id, update) => {
      const conv = conversations.find((c) => String(c._id) === String(id));
      Object.assign(conv, update.$set);
      conv.unreadForCandidate += update.$inc.unreadForCandidate;
      return chain(conv);
    });
    stub(Message, 'create', async (doc) => {
      const msg = { ...doc, _id: new mongoose.Types.ObjectId(), createdAt: new Date() };
      messages.push(msg);
      return msg;
    });

    const first = await teamChat.ensureTeamThread(candidateId);
    const second = await teamChat.ensureTeamThread(candidateId);
    await new Promise((resolve) => setImmediate(resolve));

    assert.equal(first.created, true);
    assert.equal(second.created, false);
    assert.equal(users.length, 1);
    assert.equal(users[0].isTeamAccount, true);
    assert.equal(users[0].role, 'client');
    assert.equal(users[0].email, 'team-chat@recruitkr.com');
    assert.ok(users[0].passwordHash.startsWith('$2'));
    assert.equal(conversations.length, 1);
    assert.equal(String(conversations[0].clientId), String(users[0]._id));
    assert.equal(conversations[0].applicationId, null);
    assert.equal(conversations[0].companyName, 'RecruitKr');
    assert.equal(conversations[0].candidateName, 'Priya Sharma');
    assert.equal(conversations[0].candidateSnapshot.resumeUrl, 'https://files/r.pdf');
    assert.equal(messages.length, 1);
    assert.equal(messages[0].senderRole, 'client');
    assert.deepEqual(messages[0].meta, { staffName: 'RecruitKr Team', source: 'welcome' });
    assert.match(messages[0].body, /^Hi Priya, this is your direct line to the RecruitKr team\./);
    assert.equal(conversations[0].lastSenderRole, 'client');

    assert.equal(webhooks.length, 1);
    assert.equal(webhooks[0].url, 'https://os-api.example.test/api/public/candidate-chat-event');
    assert.equal(webhooks[0].init.headers['x-internal-secret'], SECRET);
    const payload = JSON.parse(webhooks[0].init.body);
    assert.equal(payload.kind, 'thread-created');
    assert.equal(payload.preview, '');
    assert.equal(payload.candidateId, candidateId);
  });
});

describe('notifyOsCandidateChat', () => {
  after(() => {
    env.RK_INTERNAL_SECRET = SECRET;
  });

  it('is skipped when the secret is unset', async () => {
    env.RK_INTERNAL_SECRET = undefined;
    let called = false;
    const sent = await teamChat.notifyOsCandidateChat({ kind: 'message' }, {
      fetchImpl: async () => {
        called = true;
      },
    });
    assert.equal(sent, false);
    assert.equal(called, false);
    env.RK_INTERNAL_SECRET = SECRET;
  });

  it('never throws when the OS is down', async () => {
    const sent = await teamChat.notifyOsCandidateChat({ kind: 'message' }, {
      fetchImpl: async () => {
        throw new Error('ECONNREFUSED');
      },
    });
    assert.equal(sent, false);
  });

  it('welcome text falls back to "there" without a name', () => {
    assert.match(teamChat.buildWelcomeText(''), /^Hi there, /);
  });
});

describe('GET /conversations/team role', () => {
  let ctx;
  before(async () => {
    ctx = await listen((app) => app.use('/api/v1/conversations', messageRoutes));
  });
  after(() => {
    ctx.server.close();
    restoreStubs();
  });

  it('is candidate-only', async () => {
    const clientId = oid();
    stub(User, 'findById', () => chain({ id: clientId, role: 'client' }));
    const res = await fetch(`${ctx.base}/api/v1/conversations/team`, {
      headers: { Authorization: `Bearer ${signAccessToken({ userId: clientId, role: 'client' })}` },
    });
    assert.equal(res.status, 403);
  });

  it('a candidate message in the team thread fires the OS webhook', async () => {
    const realFetch = globalThis.fetch;
    teamChat.resetTeamUserCache();
    const teamId = oid();
    const candidateId = oid();
    const conv = {
      _id: new mongoose.Types.ObjectId(),
      candidateId: new mongoose.Types.ObjectId(candidateId),
      clientId: new mongoose.Types.ObjectId(teamId),
      candidateName: 'Priya Sharma',
      applicationId: null,
      unreadForClient: 0,
      save: async () => {},
    };
    stub(User, 'findById', () => chain({ id: candidateId, role: 'candidate' }));
    stub(User, 'findOne', () => chain({ _id: teamId }));
    stub(Conversation, 'findById', () => chain(conv));
    stub(Message, 'create', async (doc) => ({ ...doc, _id: new mongoose.Types.ObjectId(), createdAt: new Date() }));
    const hooks = [];
    try {
      const token = signAccessToken({ userId: candidateId, role: 'candidate' });
      // The webhook goes through the global fetch; the test's own call is bound first.
      const send = realFetch.bind(globalThis);
      globalThis.fetch = async (url, init) => {
        hooks.push({ url, body: JSON.parse(init.body) });
        return { ok: true, status: 200 };
      };
      const res = await send(`${ctx.base}/api/v1/conversations/${conv._id}/messages`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ body: 'Any jobs in Pune?' }),
      });
      assert.equal(res.status, 201);
      await new Promise((resolve) => setImmediate(resolve));
    } finally {
      globalThis.fetch = realFetch;
    }
    assert.equal(hooks.length, 1);
    assert.equal(hooks[0].body.kind, 'message');
    assert.equal(hooks[0].body.preview, 'Any jobs in Pune?');
    assert.equal(hooks[0].body.candidateName, 'Priya Sharma');
    assert.equal(hooks[0].body.conversationId, String(conv._id));
    assert.equal(conv.unreadForClient, 1);
  });
});

describe('DELETE /users/me', () => {
  let ctx;
  let passwordHash;
  before(async () => {
    passwordHash = await hashPassword('correct-horse');
    ctx = await listen((app) => app.use('/api/v1/users', userRoutes));
  });
  after(() => ctx.server.close());
  beforeEach(() => restoreStubs());

  const asUser = ({ role = 'candidate', authProvider = 'local' } = {}) => {
    const id = oid();
    // requireAuth's lookup and the controller's lookup both go through findById.
    stub(User, 'findById', () => chain({ id, role, passwordHash, authProvider }));
    return { id, token: signAccessToken({ userId: id, role }) };
  };

  const del = (token, body) =>
    fetch(`${ctx.base}/api/v1/users/me`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });

  const stubCleanup = () => {
    const calls = {};
    stub(Resume, 'findOne', () => chain(null));
    stub(CandidateProfile, 'findOne', () => chain(null));
    stub(CandidateFile, 'find', () => chain([]));
    stub(Resume, 'deleteOne', () => chain({}));
    stub(CandidateProfile, 'deleteOne', () => chain({}));
    stub(CandidateFile, 'deleteMany', () => chain({}));
    stub(Application, 'updateMany', (filter, update) => {
      calls.applications = { filter, update };
      return chain({});
    });
    stub(Conversation, 'updateMany', () => chain({}));
    stub(Message, 'find', () => chain([]));
    stub(Message, 'updateMany', (filter, update) => {
      calls.messages = { filter, update };
      return chain({});
    });
    stub(User, 'updateOne', (filter, update) => {
      calls.user = { filter, update };
      return chain({});
    });
    return calls;
  };

  it('requires authentication', async () => {
    const res = await fetch(`${ctx.base}/api/v1/users/me`, { method: 'DELETE' });
    assert.equal(res.status, 401);
  });

  it('is candidate-only', async () => {
    const { token } = asUser({ role: 'client' });
    assert.equal((await del(token, { password: 'correct-horse' })).status, 403);
  });

  it('needs the password for a local account', async () => {
    const { token } = asUser();
    assert.equal((await del(token, {})).status, 400);
    assert.equal((await del(token)).status, 400);
  });

  it('rejects a wrong password', async () => {
    const { token } = asUser();
    assert.equal((await del(token, { password: 'wrong' })).status, 401);
  });

  it('anonymises the account with the right password', async () => {
    const { id, token } = asUser();
    const calls = stubCleanup();
    const res = await del(token, { password: 'correct-horse' });
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { success: true });
    assert.equal(calls.user.update.$set.email, `deleted-${id}@deleted.recruitkr.com`);
    assert.ok(calls.user.update.$set.deletedAt instanceof Date);
    assert.ok('refreshTokenHash' in calls.user.update.$unset);
    assert.equal(calls.applications.update.$set.fullName, 'Deleted user');
    assert.equal(calls.applications.update.$set.email, '');
    assert.equal(calls.applications.update.$set.phone, '');
    for (const field of ['notes', 'college', 'currentCity', 'skills', 'experience']) {
      assert.ok(field in calls.applications.update.$unset, field);
    }
    // DPDP erasure: what the candidate wrote in chat goes too.
    assert.equal(String(calls.messages.filter.senderId), id);
    assert.deepEqual(calls.messages.update.$set, { body: '', attachment: null, meta: null });
  });

  it("a deleted account's still-unexpired token is refused at once", async () => {
    const id = oid();
    // Token issued in the same second as the deletion: passwordChangedAt alone lets it through.
    stub(User, 'findById', () =>
      chain({ id, role: 'candidate', passwordChangedAt: new Date(), deletedAt: new Date() }),
    );
    const res = await del(signAccessToken({ userId: id, role: 'candidate' }), {});
    assert.equal(res.status, 401);
  });

  it('needs no password for a Google account', async () => {
    const { token } = asUser({ authProvider: 'google' });
    stubCleanup();
    assert.equal((await del(token, {})).status, 200);
  });
});

describe('CORS', () => {
  let ctx;
  before(async () => {
    const { default: app } = await import('../src/app.js');
    const server = await new Promise((resolve) => {
      const s = app.listen(0, () => resolve(s));
    });
    ctx = { server, base: `http://127.0.0.1:${server.address().port}` };
  });
  after(() => ctx.server.close());

  it('allows requests without an Origin header (native apps)', async () => {
    const res = await fetch(`${ctx.base}/health`);
    assert.equal(res.status, 200);
  });

  it('still rejects unknown browser origins', async () => {
    const res = await fetch(`${ctx.base}/health`, { headers: { Origin: 'https://evil.example' } });
    assert.equal(res.status, 403);
  });
});
