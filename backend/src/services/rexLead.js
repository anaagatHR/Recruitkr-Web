import { createHash } from 'node:crypto';

import { env } from '../config/env.js';

export const CANDIDATE_FIELDS = [
  'name',
  'mobile',
  'city',
  'jobType',
  'experience',
  'qualification',
  'currentSalary',
  'expectedSalary',
  'noticePeriod',
  'preferredLocation',
  'notes',
];

export const EMPLOYER_FIELDS = ['name', 'company', 'email', 'mobile', 'requirement'];

const DAY_MS = 24 * 60 * 60 * 1000;

const MAX_FIELD = 500;

// The model often sends saved notes back, so only parts not already there are added.
const appendNotes = (current, value) => {
  const parts = current ? current.split('; ') : [];
  for (const part of value.split('; ')) if (part && !parts.includes(part)) parts.push(part);
  return parts.join('; ');
};

/** Merge a tool patch into saved fields: blanks never clear, notes append. */
export function mergeFields(current, patch, keys = CANDIDATE_FIELDS) {
  const out = { ...current };
  for (const key of keys) {
    const raw = patch?.[key];
    if (raw === null || raw === undefined) continue;
    const value = String(raw).trim();
    if (!value) continue;
    out[key] = (key === 'notes' ? appendNotes(out.notes, value) : value).slice(0, MAX_FIELD);
  }
  return out;
}

export function canUploadResume(lead) {
  return Boolean(lead?.fields?.name && lead?.fields?.mobile && !lead?.resume?.driveFileId);
}

/** A way to reach the visitor: candidate mobile, employer mobile or email, or a resume. */
export function hasContactDetail(lead) {
  return Boolean(
    lead?.fields?.mobile || lead?.employer?.mobile || lead?.employer?.email || lead?.resume?.driveFileId,
  );
}

/** 7 days from creation with no contact details; 2 years from now once there are. */
export function purgeAfterFor({ createdAt, hasContact, now = new Date() }) {
  return hasContact
    ? new Date(now.getTime() + 730 * DAY_MS)
    : new Date(createdAt.getTime() + 7 * DAY_MS);
}

export function hashIp(ip) {
  return createHash('sha256').update(`${ip}${env.BCRYPT_OR_ARGON2_PEPPER}`).digest('hex');
}

/** 'YYYY-MM' in IST (UTC+5:30). */
export function istMonthKey(now = new Date()) {
  return new Date(now.getTime() + 330 * 60 * 1000).toISOString().slice(0, 7);
}

/** USD cost of one Claude call, per million tokens. */
export function costUsd(usage = {}) {
  const n = (k) => Number(usage[k]) || 0;
  return (
    (n('input_tokens') * 4 +
      n('cache_creation_input_tokens') * 5 +
      n('cache_read_input_tokens') * 0.2 +
      n('output_tokens') * 20) /
    1_000_000
  );
}
