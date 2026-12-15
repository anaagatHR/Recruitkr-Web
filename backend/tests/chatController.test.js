/**
 * Rex chat API: session, message, resume. Mongo and Claude are stubbed.
 * Run with: npm test
 */
import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';

process.env.MONGODB_URI ||= 'mongodb://localhost/test';
process.env.JWT_ACCESS_SECRET ||= 'a'.repeat(40);
process.env.JWT_REFRESH_SECRET ||= 'b'.repeat(40);
process.env.IMAGEKIT_PUBLIC_KEY ||= 'public_test_key';
process.env.IMAGEKIT_PRIVATE_KEY ||= 'private_test_key';
process.env.IMAGEKIT_URL_ENDPOINT ||= 'https://ik.imagekit.io/test';
process.env.BCRYPT_OR_ARGON2_PEPPER ||= 'pepper'.repeat(4);

const { env } = await import('../src/config/env.js');
const { ChatLead } = await import('../src/models/ChatLead.js');
const { ContactMessage } = await import('../src/models/ContactMessage.js');
const { RexUsage } = await import('../src/models/RexUsage.js');
const { REX_FALLBACK_REPLY } = await import('../src/services/rex.service.js');
const chat = await import('../src/controllers/chat.controller.js');
const { chatResumeUpload } = await import('../src/middlewares/upload.js');

const { deps } = chat;
const realDeps = { ...deps };
const SID = '11111111-1111-4111-8111-111111111111';

const mockRes = () => {
  const res = { statusCode: 200, body: null };
  res.status = (code) => {
    res.statusCode = code;
    return res;
  };
  res.json = (body) => {
    res.body = body;
    return res;
  };
  return res;
};

// Runs a handler the way express would: errors go to next(), carrying statusCode.
const call = (handler, req) =>
  new Promise((resolve) => {
    const res = mockRes();
    const json = res.json;
    res.json = (body) => {
      json(body);
      resolve({ res, error: null });
      return res;
    };
    handler({ ip: '1.2.3.4', get: () => 'test-agent', body: {}, params: {}, ...req }, res, (error) =>
      resolve({ res, error }),
    );
  });

const makeLead = (over = {}) => ({
  sessionId: SID,
  createdAt: new Date('2026-12-01T00:00:00Z'),
  messages: [{ role: 'assistant', text: 'hi' }],
  fields: {},
  usage: { inputTokens: 0, outputTokens: 0, costUsd: 0 },
  purgeAfter: new Date('2026-12-08T00:00:00Z'),
  consentShownAt: null,
  contactMessageId: null,
  status: 'active',
  save: mock.fn(async () => {}),
  ...over,
});

const turn = (over = {}) => ({
  reply: 'ok reply',
  patch: { fields: {} },
  employer: null,
  completed: false,
  consentShown: false,
  usage: { inputTokens: 10, outputTokens: 5, costUsd: 0.01 },
  failed: false,
  ...over,
});

let usageDoc;
let lead;
let created;
const setup = (l = makeLead()) => {
  lead = l;
  mock.method(ChatLead, 'findOne', async (q) => (q.sessionId === SID ? lead : null));
  created = mock.method(ChatLead, 'create', async (doc) => doc);
  mock.method(RexUsage, 'findOne', () => ({ lean: async () => usageDoc }));
  mock.method(RexUsage, 'updateOne', async () => ({}));
  mock.method(ContactMessage, 'create', async () => ({ _id: 'cm1' }));
  mock.method(ContactMessage, 'updateOne', async () => ({}));
};

beforeEach(() => {
  usageDoc = null;
  env.ANTHROPIC_API_KEY = 'k'.repeat(30);
  deps.verifyTurnstile = async () => true;
  deps.isDriveConfigured = () => true;
  deps.runRexTurn = mock.fn(async () => turn());
  setup();
});

afterEach(() => {
  mock.restoreAll();
  Object.assign(deps, realDeps);
  delete env.ANTHROPIC_API_KEY;
});

describe('POST /chat/session', () => {
  it('is refused when Rex is disabled', async () => {
    delete env.ANTHROPIC_API_KEY;
    const { error } = await call(chat.createChatSession, { body: {} });
    assert.equal(error.statusCode, 503);
  });

  it('asks Turnstile to fail closed for chat', async () => {
    deps.verifyTurnstile = mock.fn(async () => true);
    await call(chat.createChatSession, { body: { turnstileToken: 't' } });
    assert.deepEqual(deps.verifyTurnstile.mock.calls[0].arguments[2], { failOpen: false });
  });

  it('fails on bad turnstile', async () => {
    deps.verifyTurnstile = async () => false;
    const { error } = await call(chat.createChatSession, { body: {} });
    assert.equal(error.statusCode, 400);
  });

  it('stores greeting and a 7-day purge', async () => {
    const { res } = await call(chat.createChatSession, {
      body: { pageUrl: '/jobs', utm: { utm_source: 'x' } },
    });
    assert.equal(res.body.success, true);
    assert.match(res.body.data.sessionId, /^[0-9a-f-]{36}$/);
    assert.deepEqual(res.body.data.quickReplies, ['Haan, job chahiye', 'Main employer hoon']);
    const doc = created.mock.calls[0].arguments[0];
    assert.equal(doc.messages[0].role, 'assistant');
    assert.equal(doc.messages[0].text, res.body.data.greeting);
    assert.equal(doc.pageUrl, '/jobs');
    assert.deepEqual(doc.utm, { utm_source: 'x' });
    assert.equal(doc.userAgent, 'test-agent');
    assert.ok(doc.ipHash && doc.ipHash !== '1.2.3.4');
    const days = Math.round((doc.purgeAfter - Date.now()) / 86400000);
    assert.equal(days, 7);
  });
});

describe('GET /chat/status and session', () => {
  it('status is false over budget, true under it', async () => {
    usageDoc = { costUsd: env.REX_MONTHLY_BUDGET_USD };
    assert.equal((await call(chat.getChatStatus, {})).res.body.data.enabled, false);
    usageDoc = { costUsd: 1 };
    assert.equal((await call(chat.getChatStatus, {})).res.body.data.enabled, true);
  });

  it('status is false once today\'s spend reaches the daily cap', async () => {
    // Day docs use a YYYY-MM-DD key, month docs YYYY-MM.
    mock.method(RexUsage, 'findOne', (q) => ({
      lean: async () => (q.month.length === 10 ? { costUsd: env.REX_DAILY_BUDGET_USD } : { costUsd: 1 }),
    }));
    assert.equal((await call(chat.getChatStatus, {})).res.body.data.enabled, false);
  });

  it('returns messages for a known session', async () => {
    const { res } = await call(chat.getChatSession, { params: { sessionId: SID } });
    assert.deepEqual(res.body.data, {
      messages: [{ role: 'assistant', text: 'hi' }],
      canUploadResume: false,
      status: 'active',
    });
  });
});

describe('POST /chat/message', () => {
  const send = (text = 'hello') => call(chat.postChatMessage, { body: { sessionId: SID, text } });

  it('merges the patch and moves purge to 2 years once a mobile arrives', async () => {
    deps.runRexTurn = mock.fn(async () =>
      turn({ patch: { kind: 'candidate', fields: { name: 'Asha', mobile: '9876543210' } }, consentShown: true }),
    );
    const { res } = await send();
    assert.deepEqual(lead.fields, { name: 'Asha', mobile: '9876543210' });
    assert.equal(lead.kind, 'candidate');
    assert.ok(lead.consentShownAt instanceof Date);
    assert.equal(Math.round((lead.purgeAfter - Date.now()) / 86400000), 730);
    assert.equal(res.body.data.canUploadResume, true);
    assert.equal(res.body.data.reply, 'ok reply');
    assert.deepEqual(lead.messages.slice(-2).map((m) => m.role), ['user', 'assistant']);
    assert.equal(lead.usage.costUsd, 0.01);
    // One running total for the IST month, one for the IST day.
    assert.deepEqual(
      RexUsage.updateOne.mock.calls.map((c) => c.arguments[0].month.length).sort((a, b) => a - b),
      [7, 10],
    );

    // A later message must not slide the purge date again or reset consent.
    const purge = lead.purgeAfter;
    const consent = lead.consentShownAt;
    await new Promise((r) => setTimeout(r, 5));
    await send('more');
    assert.equal(lead.purgeAfter, purge);
    assert.equal(lead.consentShownAt, consent);
  });

  it('stops at 30 user messages without calling Claude', async () => {
    lead.messages = Array.from({ length: 30 }, () => ({ role: 'user', text: 'x' }));
    const { res } = await send();
    assert.equal(res.statusCode, 200);
    assert.ok(res.body.data.reply);
    assert.equal(deps.runRexTurn.mock.calls.length, 0);
    assert.equal(lead.messages.length, 30);
  });

  it('over budget returns the fallback line and does not call Claude', async () => {
    usageDoc = { costUsd: 1000 };
    const { res } = await send();
    assert.equal(res.body.data.reply, REX_FALLBACK_REPLY);
    assert.equal(deps.runRexTurn.mock.calls.length, 0);
    assert.equal(lead.messages.at(-2).text, 'hello');
  });

  it('failed Claude turn still stores the user message and answers 200', async () => {
    deps.runRexTurn = mock.fn(async () =>
      turn({ reply: REX_FALLBACK_REPLY, failed: true, usage: { inputTokens: 0, outputTokens: 0, costUsd: 0 } }),
    );
    const { res, error } = await send();
    assert.equal(error, null);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.data.reply, REX_FALLBACK_REPLY);
    assert.equal(lead.messages.at(-2).text, 'hello');
    assert.equal(lead.save.mock.calls.length, 1);
  });

  it('files an employer enquiry once, only with an email', async () => {
    const employer = { name: 'Ravi', company: 'Acme', email: 'ravi@acme.com', requirement: '5 drivers' };
    deps.runRexTurn = mock.fn(async () => turn({ patch: { kind: 'employer', fields: {} }, employer }));
    await send();
    await send('again');
    assert.equal(ContactMessage.create.mock.calls.length, 1);
    const doc = ContactMessage.create.mock.calls[0].arguments[0];
    assert.equal(doc.source, 'chatbot');
    assert.equal(doc.subject, 'Rex chat enquiry');
    assert.equal(doc.message, '5 drivers');
    assert.equal(lead.contactMessageId, 'cm1');
  });

  it('updates the filed enquiry when later turns add the requirement', async () => {
    deps.runRexTurn = mock.fn(async () => turn({ employer: { name: 'Ravi', email: 'ravi@acme.com' } }));
    await send();
    deps.runRexTurn = mock.fn(async () => turn({ employer: { requirement: '5 drivers' } }));
    await send('5 drivers');
    assert.equal(ContactMessage.create.mock.calls.length, 1);
    const [filter, update] = ContactMessage.updateOne.mock.calls.at(-1).arguments;
    assert.deepEqual(filter, { _id: 'cm1' });
    assert.equal(update.$set.message, '5 drivers');
    assert.equal(update.$set.name, 'Ravi');
  });

  it('counts the Claude spend even when saving the chat fails', async () => {
    lead.save = mock.fn(async () => {
      throw new Error('db down');
    });
    const { error } = await send();
    assert.ok(error);
    assert.equal(RexUsage.updateOne.mock.calls.length, 2);
  });

  it('a stale save is a 409, not a 500', async () => {
    lead.save = mock.fn(async () => {
      throw Object.assign(new Error('No matching document'), { name: 'VersionError' });
    });
    const { error } = await send();
    assert.equal(error.statusCode, 409);
  });

  it('does not file an employer enquiry without a valid email', async () => {
    deps.runRexTurn = mock.fn(async () =>
      turn({ employer: { company: 'Acme', requirement: 'drivers', email: 'not-an-email' } }),
    );
    await send();
    deps.runRexTurn = mock.fn(async () => turn({ employer: { company: 'Acme', requirement: 'drivers' } }));
    await send();
    assert.equal(ContactMessage.create.mock.calls.length, 0);
    assert.equal(lead.employer.company, 'Acme');
  });

  it('keeps employer details without an email: kind employer, no enquiry, kept 2 years', async () => {
    deps.runRexTurn = mock.fn(async () =>
      turn({
        patch: { kind: 'employer', fields: {} },
        employer: { name: 'Ravi', company: 'Acme', mobile: '9876543210', requirement: '5 drivers' },
      }),
    );
    await send();
    assert.equal(lead.kind, 'employer');
    assert.deepEqual(lead.employer, { name: 'Ravi', company: 'Acme', mobile: '9876543210', requirement: '5 drivers' });
    assert.equal(ContactMessage.create.mock.calls.length, 0);
    assert.equal(Math.round((lead.purgeAfter - Date.now()) / 86400000), 730);

    // A later turn must not slide the purge date again.
    const purge = lead.purgeAfter;
    await new Promise((r) => setTimeout(r, 5));
    await send('more');
    assert.equal(lead.purgeAfter, purge);
  });

  it('merges employer details across turns and files once the email arrives', async () => {
    deps.runRexTurn = mock.fn(async () =>
      turn({ patch: { kind: 'employer', fields: {} }, employer: { name: 'Ravi', company: 'Acme', mobile: '9876543210' } }),
    );
    await send();
    deps.runRexTurn = mock.fn(async () => turn({ employer: { email: 'ravi@acme.com' } }));
    await send('ravi@acme.com');
    deps.runRexTurn = mock.fn(async () => turn({ employer: { requirement: '5 drivers' } }));
    await send('5 drivers');

    assert.deepEqual(lead.employer, {
      name: 'Ravi',
      company: 'Acme',
      mobile: '9876543210',
      email: 'ravi@acme.com',
      requirement: '5 drivers',
    });
    assert.equal(ContactMessage.create.mock.calls.length, 1);
    const doc = ContactMessage.create.mock.calls[0].arguments[0];
    assert.equal(doc.name, 'Ravi');
    assert.equal(doc.company, 'Acme');
    assert.equal(doc.mobile, '9876543210');
    assert.equal(doc.email, 'ravi@acme.com');
  });

  it('unknown session is 404', async () => {
    const { error } = await call(chat.postChatMessage, {
      body: { sessionId: '22222222-2222-4222-8222-222222222222', text: 'hi' },
    });
    assert.equal(error.statusCode, 404);
  });
});

describe('GET /chat/session unknown', () => {
  it('is 404', async () => {
    const { error } = await call(chat.getChatSession, { params: { sessionId: 'nope' } });
    assert.equal(error.statusCode, 404);
  });
});

describe('POST /chat/resume', () => {
  const file = { originalname: 'cv.pdf', mimetype: 'application/pdf', buffer: Buffer.from('%PDF-1.4 x') };

  it('unknown session is 404', async () => {
    const { error } = await call(chat.postChatResume, { body: { sessionId: 'nope' }, file });
    assert.equal(error.statusCode, 404);
  });

  it('is 403 before name and mobile', async () => {
    const { error } = await call(chat.postChatResume, { body: { sessionId: SID }, file });
    assert.equal(error.statusCode, 403);
    assert.equal(error.message, 'Pehle naam aur mobile number bata dijiye.');
  });

  it("uploads to Drive with the lead's name and mobile in the file name", async () => {
    lead.fields = { name: 'Asha Sharma', mobile: '9876543210' };
    deps.uploadResumeToDrive = mock.fn(async () => 'drive123');
    const { res } = await call(chat.postChatResume, { body: { sessionId: SID }, file });
    const args = deps.uploadResumeToDrive.mock.calls[0].arguments[0];
    assert.match(args.fileName, /Asha Sharma - 9876543210 - .*cv\.pdf/);
    assert.equal(lead.resume.driveFileId, 'drive123');
    assert.equal(res.body.data.canUploadResume, false);
    assert.equal(Math.round((lead.purgeAfter - Date.now()) / 86400000), 730);
    assert.equal(lead.messages.at(-2).text, '[Resume upload kiya: cv.pdf]');
  });

  it('keeps a very long file name short in the chat history', async () => {
    lead.fields = { name: 'Asha', mobile: '9876543210' };
    deps.uploadResumeToDrive = mock.fn(async () => 'drive123');
    await call(chat.postChatResume, { body: { sessionId: SID }, file: { ...file, originalname: `${'a'.repeat(300)}.pdf` } });
    assert.ok(lead.messages.at(-2).text.length < 140);
  });

  it('rejects a renamed .exe with a 400 and no Drive call', async () => {
    lead.fields = { name: 'Asha', mobile: '9876543210' };
    deps.uploadResumeToDrive = mock.fn(async () => 'x');
    const exe = { ...file, buffer: Buffer.from('MZ\x90\x00') };
    const { error } = await call(chat.postChatResume, { body: { sessionId: SID }, file: exe });
    assert.equal(error.statusCode, 400);
    assert.match(error.message, /Sirf PDF/);
    assert.equal(deps.uploadResumeToDrive.mock.calls.length, 0);
  });

  const docx = (extra = '') => Buffer.from(`PK\x03\x04....word/document.xml${extra}`, 'latin1');
  const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  const upload = (f) => {
    lead.fields = { name: 'Asha', mobile: '9876543210' };
    deps.uploadResumeToDrive = mock.fn(async () => 'drive123');
    return call(chat.postChatResume, { body: { sessionId: SID }, file: { ...file, ...f } });
  };

  it('accepts a real DOCX', async () => {
    const { error } = await upload({ mimetype: DOCX, originalname: 'cv.docx', buffer: docx() });
    assert.equal(error, null);
  });

  it('rejects a file whose bytes do not match its declared type', async () => {
    const { error } = await upload({ mimetype: DOCX, originalname: 'cv.docx', buffer: Buffer.from('%PDF-1.4 x') });
    assert.equal(error.statusCode, 400);
  });

  it('rejects a zip that is not a Word document, and a macro-enabled one', async () => {
    const zip = Buffer.from('PK\x03\x04....payload.jar', 'latin1');
    assert.equal((await upload({ mimetype: DOCX, buffer: zip })).error.statusCode, 400);
    assert.equal((await upload({ mimetype: DOCX, buffer: docx('word/vbaProject.bin') })).error.statusCode, 400);
  });

  it('rejects an old .doc that carries macros', async () => {
    const ole = Buffer.concat([Buffer.from([0xd0, 0xcf, 0x11, 0xe0]), Buffer.from('Macros', 'utf16le')]);
    const { error } = await upload({ mimetype: 'application/msword', buffer: ole });
    assert.equal(error.statusCode, 400);
  });

  it('does not offer resume upload while Drive is not configured', async () => {
    lead.fields = { name: 'Asha', mobile: '9876543210' };
    deps.isDriveConfigured = () => false;
    const { res } = await call(chat.getChatSession, { params: { sessionId: SID } });
    assert.equal(res.body.data.canUploadResume, false);
    deps.runRexTurn = mock.fn(async () => turn());
    const sent = await call(chat.postChatMessage, { body: { sessionId: SID, text: 'hi' } });
    assert.equal(sent.res.body.data.canUploadResume, false);
    assert.equal(deps.runRexTurn.mock.calls[0].arguments[0].resumeUploadAvailable, false);
  });

  it('is 503 when Drive is not configured', async () => {
    lead.fields = { name: 'Asha', mobile: '9876543210' };
    deps.isDriveConfigured = () => false;
    const { error } = await call(chat.postChatResume, { body: { sessionId: SID }, file });
    assert.equal(error.statusCode, 503);
  });
});

describe('chat schemas', () => {
  it('accepts a utm object, rejects long text and a non-uuid id', async () => {
    const { chatSessionSchema, chatMessageSchema } = await import('../src/schemas/chat.schema.js');
    assert.equal(chatSessionSchema.safeParse({ utm: { utm_source: 'x' } }).success, true);
    const many = Object.fromEntries(Array.from({ length: 21 }, (_, i) => [`utm_${i}`, 'x']));
    assert.equal(chatSessionSchema.safeParse({ utm: many }).success, false);
    assert.equal(chatMessageSchema.safeParse({ sessionId: SID, text: 'a'.repeat(1001) }).success, false);
    assert.equal(chatMessageSchema.safeParse({ sessionId: 'nope', text: 'hi' }).success, false);
    assert.equal(chatMessageSchema.safeParse({ sessionId: SID, text: 'hi' }).success, true);
  });
});

describe('chatResumeUpload', () => {
  const filter = (mimetype) =>
    new Promise((resolve) => chatResumeUpload.fileFilter({}, { mimetype }, (err, ok) => resolve({ err, ok })));

  it('rejects HEIC with the Hinglish message and accepts a PDF', async () => {
    const bad = await filter('image/heic');
    assert.equal(bad.err.statusCode, 400);
    assert.equal(
      bad.err.message,
      'Sirf PDF, DOC, DOCX, JPG ya PNG (5 MB tak). iPhone photo (HEIC) ho to uska screenshot bhejiye.',
    );
    assert.equal((await filter('application/pdf')).ok, true);
  });
});
