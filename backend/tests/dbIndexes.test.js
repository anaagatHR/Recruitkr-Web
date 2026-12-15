/**
 * connectDb builds the indexes production relies on (autoIndex is off there).
 * Mongo is stubbed. Run with: npm test
 */
import assert from 'node:assert/strict';
import { after, describe, it, mock } from 'node:test';

process.env.MONGODB_URI ||= 'mongodb://localhost/test';
process.env.JWT_ACCESS_SECRET ||= 'a'.repeat(40);
process.env.JWT_REFRESH_SECRET ||= 'b'.repeat(40);
process.env.IMAGEKIT_PUBLIC_KEY ||= 'public_test_key';
process.env.IMAGEKIT_PRIVATE_KEY ||= 'private_test_key';
process.env.IMAGEKIT_URL_ENDPOINT ||= 'https://ik.imagekit.io/test';
process.env.BCRYPT_OR_ARGON2_PEPPER ||= 'pepper'.repeat(4);

const { default: mongoose } = await import('mongoose');
const { connectDb } = await import('../src/config/db.js');
const { Application } = await import('../src/models/Application.js');
const { ChatLead } = await import('../src/models/ChatLead.js');
const { RexUsage } = await import('../src/models/RexUsage.js');
const { OAuthCode } = await import('../src/models/OAuthCode.js');

describe('connectDb', () => {
  after(() => mock.restoreAll());

  it('syncs the Rex TTL and unique indexes', async () => {
    mock.method(console, 'log', () => {});
    mock.method(mongoose, 'connect', async () => {});
    mock.method(process, 'exit', (code) => {
      throw new Error(`process.exit(${code})`);
    });
    mongoose.connection.db = {
      listCollections: () => ({ toArray: async () => [] }),
      collection: () => ({ createIndex: async () => {} }),
    };
    for (const model of [Application, ChatLead, RexUsage, OAuthCode]) mock.method(model, 'syncIndexes', async () => []);

    await connectDb();

    assert.equal(ChatLead.syncIndexes.mock.calls.length, 1);
    assert.equal(RexUsage.syncIndexes.mock.calls.length, 1);
    // Google sign-in codes: TTL on expiresAt + unique codeHash.
    assert.equal(OAuthCode.syncIndexes.mock.calls.length, 1);
  });
});
