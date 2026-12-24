import assert from 'node:assert/strict';
import { afterEach, mock, test } from 'node:test';

process.env.MONGODB_URI ||= 'mongodb://localhost/test';
process.env.JWT_ACCESS_SECRET ||= 'a'.repeat(40);
process.env.JWT_REFRESH_SECRET ||= 'b'.repeat(40);
process.env.IMAGEKIT_PUBLIC_KEY ||= 'public_test_key';
process.env.IMAGEKIT_PRIVATE_KEY ||= 'private_test_key';
process.env.IMAGEKIT_URL_ENDPOINT ||= 'https://ik.imagekit.io/test';
process.env.BCRYPT_OR_ARGON2_PEPPER ||= 'pepper'.repeat(4);

const { upsertCandidateResume } = await import('../src/controllers/user.controller.js');
const { Resume } = await import('../src/models/Resume.js');

afterEach(() => mock.restoreAll());

const uploaded = { resumeType: 'uploaded', resumeUrl: 'https://files.example/cv.pdf', resumeFileId: '' };

for (const body of [{}, { resumeType: 'generated' }]) {
  test(`a save without a new PDF keeps the uploaded one: ${JSON.stringify(body)}`, async () => {
    mock.method(Resume, 'findOne', async () => uploaded);
    const write = mock.method(Resume, 'findOneAndUpdate', async () => null);
    const result = await upsertCandidateResume({
      profile: { toObject: () => ({}) },
      user: { _id: 'u1' },
      body,
    });
    assert.equal(write.mock.callCount(), 0);
    assert.equal(result.resumeLocation, uploaded.resumeUrl);
  });
}
