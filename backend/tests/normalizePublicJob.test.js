/**
 * Unit tests for the public job normaliser and the stats aggregation.
 * Run with: npm test   (node --test, no extra dependencies)
 *
 * These cover the audit fixes: tolerant company/description/salary pickers
 * for legacy CRM documents, the "Company" placeholder, deadline handling,
 * the isComplete flag, and the public-cache header.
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

const { normalizePublicJob, PUBLIC_CACHE_HEADER } = await import('../src/controllers/job.controller.js');
const { sanitizeRedirectPath } = await import('../src/utils/security.js');

const OWNER = '64b7f0c2e4b0a1a2b3c4d5e6';
const LONG_DESC = 'About the role: build and ship features for our hiring platform, working with recruiters daily.';

describe('normalizePublicJob — company name', () => {
  it('reads the canonical `company` field', () => {
    const job = normalizePublicJob({ _id: 'x', jobTitle: 'Dev', company: 'Acme Ltd', jobDescription: LONG_DESC, clientId: OWNER });
    assert.equal(job.companyName, 'Acme Ltd');
    assert.equal(job.isComplete, true);
  });

  it('falls back to legacy CRM spellings (companyName, company_name, clientName, nested)', () => {
    for (const doc of [
      { companyName: 'Beta Co' },
      { company_name: 'Beta Co' },
      { clientName: 'Beta Co' },
      { employer_name: 'Beta Co' },
      { client: { companyName: 'Beta Co' } },
    ]) {
      const job = normalizePublicJob({ _id: 'x', title: 'Dev', ...doc }, { sourceCollection: 'jobs' });
      assert.equal(job.companyName, 'Beta Co', JSON.stringify(doc));
    }
  });

  it('treats the literal placeholder "Company" as missing', () => {
    const job = normalizePublicJob({ _id: 'x', title: 'Dev', company: 'Company' }, { sourceCollection: 'jobs' });
    assert.equal(job.companyName, '');
    assert.equal(job.isComplete, false);
  });
});

describe('normalizePublicJob — completeness', () => {
  it('is incomplete without a description of at least 40 chars', () => {
    const job = normalizePublicJob({ _id: 'x', jobTitle: 'Dev', company: 'Acme', jobDescription: 'Short.' , clientId: OWNER });
    assert.equal(job.isComplete, false);
  });

  it('builds a description from responsibilities when the text field is empty', () => {
    const job = normalizePublicJob(
      { _id: 'x', title: 'Dev', company: 'Acme', responsibilities: ['Write code every day', 'Review pull requests weekly'] },
      { sourceCollection: 'jobs' },
    );
    assert.match(job.description, /• Write code every day/);
    assert.equal(job.isComplete, true);
  });

  it('reads salary and experience from alternate keys', () => {
    const job = normalizePublicJob(
      { _id: 'x', title: 'Dev', salary_min: '3', salary_max: '5.5', experience_required: '2-4 years' },
      { sourceCollection: 'jobs' },
    );
    assert.equal(job.minCtcLpa, 3);
    assert.equal(job.maxCtcLpa, 5.5);
    assert.equal(job.experienceRequired, '2-4 years');
  });
});

describe('normalizePublicJob — deadlines', () => {
  it('disables Apply and flags isExpired once the deadline has passed', () => {
    const job = normalizePublicJob({
      _id: 'x', jobTitle: 'Dev', company: 'Acme', jobDescription: LONG_DESC, clientId: OWNER,
      status: 'active', applicationDeadline: new Date(Date.now() - 86_400_000),
    });
    assert.equal(job.isExpired, true);
    assert.equal(job.canApply, false);
    assert.match(job.applyDisabledReason, /deadline/i);
  });

  it('keeps Apply live for a future deadline', () => {
    const job = normalizePublicJob({
      _id: 'x', jobTitle: 'Dev', company: 'Acme', jobDescription: LONG_DESC, clientId: OWNER,
      status: 'active', applicationDeadline: new Date(Date.now() + 5 * 86_400_000),
    });
    assert.equal(job.isExpired, false);
    assert.equal(job.canApply, true);
  });
});

describe('public cache header', () => {
  it('is CDN-cacheable but keeps a closed job on the edge for under 5 minutes', () => {
    assert.match(PUBLIC_CACHE_HEADER, /public/);
    const seconds = (name) => Number(PUBLIC_CACHE_HEADER.match(new RegExp(`${name}=(\\d+)`))[1]);
    // 30 s in-memory cache + edge freshness + stale window + browser copy.
    assert.ok(30 + seconds('s-maxage') + seconds('stale-while-revalidate') + seconds('max-age') <= 300);
  });
});

describe('normalizePublicJob — normalized OS fields', () => {
  it('passes through cities, work_mode and status', () => {
    const job = normalizePublicJob({
      _id: 'x', jobTitle: 'Dev', jobLocation: 'Adarsh Nagar, Jaipur', cities: ['Jaipur', ' Kota '],
      employment_type: 'Internship', work_mode: 'Remote', status: 'on-hold',
    });
    assert.deepEqual(job.cities, ['Jaipur', 'Kota']);
    assert.equal(job.employmentType, 'Internship');
    assert.equal(job.workMode, 'Remote');
    assert.equal(job.status, 'on-hold');
  });

  it('defaults to no cities and an active status for older documents', () => {
    const job = normalizePublicJob({ _id: 'x', jobTitle: 'Dev' });
    assert.deepEqual(job.cities, []);
    assert.equal(job.workMode, '');
    assert.equal(job.status, 'active');
  });
});

describe('normalizePublicJob — OS experience and skills', () => {
  const os = (doc) => normalizePublicJob({ _id: 'x', title: 'Dev', ...doc }, { sourceCollection: 'jobs' });

  it('turns experience_min / experience_max into a readable string', () => {
    for (const [min, max, expected] of [
      [1, 3, '1-3 years'],
      [2, 0, '2+ years'], // 0 is the OS default for "no maximum given"
      [2, undefined, '2+ years'],
      [2, 2, '2 years'],
      [1, 1, '1 year'],
      // A 0 minimum is also the default, so only the maximum is stated.
      [0, 2, 'Up to 2 years'],
      [undefined, 1, 'Up to 1 year'],
      [0, 0, ''],
      [0.0, null, ''],
      [undefined, undefined, ''],
    ]) {
      assert.equal(os({ experience_min: min, experience_max: max }).experienceRequired, expected, `${min}/${max}`);
    }
  });

  it('keeps an explicit experience value ahead of the numbers', () => {
    assert.equal(os({ experience: 'Fresher', experience_min: 1, experience_max: 3 }).experienceRequired, 'Fresher');
  });

  it('reads skills_required when skills is missing or empty', () => {
    assert.deepEqual(os({ skills_required: ['Excel', ' CRM ', ''] }).skills, ['Excel', 'CRM']);
    assert.deepEqual(os({ skills: [], skills_required: ['Excel'] }).skills, ['Excel']);
    assert.deepEqual(os({ skills: ['Node'], skills_required: ['Excel'] }).skills, ['Node']);
    assert.deepEqual(os({}).skills, []);
  });
});

describe('sanitizeRedirectPath (open-redirect guard)', () => {
  it('accepts same-origin paths', () => {
    assert.equal(sanitizeRedirectPath('/jobs/123?x=1#apply'), '/jobs/123?x=1#apply');
    assert.equal(sanitizeRedirectPath(' /dashboard '), '/dashboard');
  });
  it('rejects anything that could leave the site', () => {
    for (const bad of ['//evil.com', 'https://evil.com', '/\\evil.com', 'javascript:alert(1)', '/jobs/..//evil.com', '', null, undefined, 42]) {
      assert.equal(sanitizeRedirectPath(bad), '', String(bad));
    }
  });
});
