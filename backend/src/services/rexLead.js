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
    lead?.fields?.mobile ||
    lead?.employer?.mobile ||
    lead?.employer?.email ||
    lead?.resume?.driveFileId,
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

/** 'YYYY-MM-DD' in IST (UTC+5:30). */
export function istDayKey(now = new Date()) {
  return new Date(now.getTime() + 330 * 60 * 1000).toISOString().slice(0, 10);
}

// USD per million tokens: input, cache write, cache read, output.
// shortcut: Haiku's prompt-up-to-100K card; Rex chats are capped far below that, re-check if the cap grows.
const RATES = {
  'claude-haiku-5-5': [0.1, 0.125, 0.01, 0.5],
  'claude-opus-5-5': [4, 5, 0.2, 20],
};
// Any other model (REX_MODEL changed) is priced high so the spend cap never undercounts.
const UNKNOWN_RATES = [5, 6.25, 0.5, 25];

/** USD cost of one Claude call; `model` is the response's model (who actually served it). */
export function costUsd(usage = {}, model = 'claude-haiku-5-5') {
  const n = (k) => Number(usage[k]) || 0;
  const [input, write, read, output] = RATES[model] || UNKNOWN_RATES;
  return (
    (n('input_tokens') * input +
      n('cache_creation_input_tokens') * write +
      n('cache_read_input_tokens') * read +
      n('output_tokens') * output) /
    1_000_000
  );
}
