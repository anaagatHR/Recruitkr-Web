/**
 * Rex chatbot: pure lead helpers and models.
 * Run with: npm test
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

process.env.MONGODB_URI ||= 'mongodb://localhost/test';
process.env.JWT_ACCESS_SECRET ||= 'a'.repeat(40);
process.env.JWT_REFRESH_SECRET ||= 'b'.repeat(40);
process.env.IMAGEKIT_PUBLIC_KEY ||= 'public_test_key';
process.env.IMAGEKIT_PRIVATE_KEY ||= 'private_test_key';
process.env.IMAGEKIT_URL_ENDPOINT ||= 'https://ik.imagekit.io/test';
process.env.BCRYPT_OR_ARGON2_PEPPER ||= 'pepper'.repeat(4);

const { mergeFields, canUploadResume, purgeAfterFor, istMonthKey, istDayKey, costUsd } = await import(
  '../src/services/rexLead.js'
);
const { ChatLead } = await import('../src/models/ChatLead.js');
const { ContactMessage } = await import('../src/models/ContactMessage.js');

describe('rexLead helpers', () => {
  it('mergeFields keeps old values when the patch has null/blank', () => {
    assert.deepEqual(mergeFields({ city: 'Patna' }, { city: null, jobType: ' ' }), { city: 'Patna' });
  });

  it('mergeFields overwrites and appends notes', () => {
    assert.deepEqual(
      mergeFields({ city: 'Patna', notes: 'night shift ok' }, { city: 'Pune', notes: 'has bike' }),
      { city: 'Pune', notes: 'night shift ok; has bike' },
    );
  });

  it('mergeFields does not repeat notes the model sends back', () => {
    assert.equal(mergeFields({ notes: 'wants remote' }, { notes: 'wants remote' }).notes, 'wants remote');
    assert.equal(mergeFields({ notes: 'wants remote' }, { notes: 'wants remote; has bike' }).notes, 'wants remote; has bike');
  });

  it('mergeFields caps a value at 500 characters', () => {
    assert.equal(mergeFields({}, { city: 'x'.repeat(900) }).city.length, 500);
  });

  it('canUploadResume needs name+mobile and no resume yet', () => {
    assert.equal(canUploadResume({ fields: { name: 'A' }, resume: {} }), false);
    assert.equal(canUploadResume({ fields: { name: 'A', mobile: '9876543210' }, resume: {} }), true);
    assert.equal(
      canUploadResume({ fields: { name: 'A', mobile: '9876543210' }, resume: { driveFileId: 'x' } }),
      false,
    );
  });

  it('purgeAfterFor', () => {
    assert.equal(
      purgeAfterFor({ createdAt: new Date('2026-12-01T00:00Z'), hasContact: false }).toISOString(),
      '2026-12-08T00:00:00.000Z',
    );
    assert.equal(
      purgeAfterFor({
        createdAt: new Date('2026-12-01T00:00Z'),
        hasContact: true,
        now: new Date('2026-12-09T00:00Z'),
      }).toISOString(),
      '2028-12-08T00:00:00.000Z',
    );
  });

  it('istMonthKey rolls over at IST midnight', () => {
    assert.equal(istMonthKey(new Date('2026-11-30T18:31Z')), '2026-12');
    assert.equal(istMonthKey(new Date('2026-11-30T18:29Z')), '2026-11');
  });

  it('costUsd prices Haiku and Opus 5.5 at their rates and any other model high', () => {
    const u = { input_tokens: 1_000_000, output_tokens: 1_000_000 };
    assert.equal(costUsd(u, 'claude-haiku-5-5'), 0.6);
    assert.equal(costUsd({ cache_read_input_tokens: 1_000_000, cache_creation_input_tokens: 1_000_000 }, 'claude-haiku-5-5'), 0.135);
    assert.equal(costUsd(u, 'claude-opus-5-5'), 24);
    assert.equal(costUsd(u, 'claude-opus-5'), 30);
  });

  it('istDayKey rolls over at IST midnight', () => {
    assert.equal(istDayKey(new Date('2026-12-14T18:31Z')), '2026-12-15');
    assert.equal(istDayKey(new Date('2026-12-14T18:29Z')), '2026-12-14');
  });

  it('costUsd', () => {
    const c = costUsd({ input_tokens: 1_000_000, output_tokens: 100_000, cache_read_input_tokens: 1_000_000 });
    assert.ok(Math.abs(c - 0.16) < 1e-9);
  });
});

describe('Rex models', () => {
  it('ChatLead validates', () => {
    assert.equal(new ChatLead({ sessionId: 's', purgeAfter: new Date() }).validateSync(), undefined);
    const err = new ChatLead({ sessionId: 's', purgeAfter: new Date(), kind: 'robot' }).validateSync();
    assert.ok(err.errors.kind);
  });

  it('ChatLead refuses a stale save instead of overwriting newer fields', () => {
    assert.equal(ChatLead.schema.options.optimisticConcurrency, true);
  });

  it('ChatLead keeps employer name and mobile', () => {
    const doc = new ChatLead({ sessionId: 's', purgeAfter: new Date(), employer: { name: 'Ravi', mobile: '9876543210' } });
    assert.equal(doc.employer.name, 'Ravi');
    assert.equal(doc.employer.mobile, '9876543210');
  });

  it('ContactMessage accepts source chatbot', () => {
    const doc = new ContactMessage({ name: 'a', email: 'a@b.co', message: 'm', source: 'chatbot' });
    assert.equal(doc.validateSync(), undefined);
  });
});
