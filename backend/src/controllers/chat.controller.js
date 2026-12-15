import { randomUUID } from 'node:crypto';

import { StatusCodes } from 'http-status-codes';
import { z } from 'zod';

import { env } from '../config/env.js';
import { CHAT_RESUME_MESSAGE } from '../middlewares/upload.js';
import { ChatLead } from '../models/ChatLead.js';
import { ContactMessage } from '../models/ContactMessage.js';
import { RexUsage } from '../models/RexUsage.js';
import { isDriveConfigured, resumeDriveFileName, uploadResumeToDrive } from '../services/googleDrive.service.js';
import { REX_FALLBACK_REPLY, runRexTurn } from '../services/rex.service.js';
import {
  canUploadResume,
  EMPLOYER_FIELDS,
  hasContactDetail,
  hashIp,
  istMonthKey,
  mergeFields,
  purgeAfterFor,
} from '../services/rexLead.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

import { verifyTurnstile } from './contact.controller.js';

// Swappable in tests.
export const deps = { runRexTurn, uploadResumeToDrive, verifyTurnstile, isDriveConfigured };

const MAX_USER_MESSAGES = 30;
const GREETING =
  'Namaste! Main Rex hoon, RecruitKr ka assistant. Job dhoondh rahe hain ya hire karna hai? Bataiye, main madad karta hoon.';
const QUICK_REPLIES = ['Haan, job chahiye', 'Main employer hoon'];
const LIMIT_REPLY =
  'Is chat mein messages ki limit poori ho gayi. Please recruitkr.com/contact par humse sampark karein.';
const RESUME_THANKS = 'Resume mil gaya, dhanyavaad! Hamari team aapse jaldi sampark karegi.';

// Client-sent mimetypes are untrusted: the file's first bytes must be a real document or image.
const SIGNATURES = [
  [0x25, 0x50, 0x44, 0x46], // %PDF
  [0xd0, 0xcf, 0x11, 0xe0], // DOC
  [0x50, 0x4b, 0x03, 0x04], // DOCX (zip)
  [0xff, 0xd8, 0xff], // JPEG
  [0x89, 0x50, 0x4e, 0x47], // PNG
];
const hasKnownSignature = (buf) =>
  SIGNATURES.some((sig) => sig.every((byte, i) => buf?.[i] === byte));

const emailSchema = z.string().email();

const ok = (res, data) => res.json({ success: true, data });

const isEnabled = async () => {
  if (!env.ANTHROPIC_API_KEY) return false;
  const usage = await RexUsage.findOne({ month: istMonthKey() }).lean();
  return (usage?.costUsd || 0) < env.REX_MONTHLY_BUDGET_USD;
};

// Two requests on one chat (two tabs, a reopened panel): the older save loses with a 409, not a 500.
const saveLead = async (lead) => {
  try {
    await lead.save();
  } catch (error) {
    if (error?.name !== 'VersionError') throw error;
    throw new ApiError(StatusCodes.CONFLICT, 'Yeh chat abhi update hui hai. Please page refresh karke dobara bhejiye.');
  }
};

const findLead = async (sessionId) => {
  const lead = typeof sessionId === 'string' && sessionId ? await ChatLead.findOne({ sessionId }) : null;
  if (!lead) throw new ApiError(StatusCodes.NOT_FOUND, 'Chat not found');
  return lead;
};

export const getChatStatus = asyncHandler(async (_req, res) => {
  ok(res, { enabled: await isEnabled() });
});

export const createChatSession = asyncHandler(async (req, res) => {
  if (!(await isEnabled())) {
    throw new ApiError(StatusCodes.SERVICE_UNAVAILABLE, 'Chat abhi available nahi hai.');
  }
  const { turnstileToken, pageUrl, utm } = req.body;
  if (!(await deps.verifyTurnstile(turnstileToken, req.ip))) {
    throw new ApiError(StatusCodes.BAD_REQUEST, 'Verification failed. Please refresh the page and try again.');
  }
  const now = new Date();
  const sessionId = randomUUID();
  await ChatLead.create({
    sessionId,
    messages: [{ role: 'assistant', text: GREETING, at: now }],
    ipHash: hashIp(req.ip),
    userAgent: String(req.get?.('user-agent') || '').slice(0, 300),
    pageUrl,
    utm,
    purgeAfter: purgeAfterFor({ createdAt: now, hasContact: false }),
  });
  ok(res, { sessionId, greeting: GREETING, quickReplies: QUICK_REPLIES });
});

export const getChatSession = asyncHandler(async (req, res) => {
  const lead = await findLead(req.params.sessionId);
  ok(res, {
    messages: lead.messages.map(({ role, text }) => ({ role, text })),
    canUploadResume: canUploadResume(lead),
    status: lead.status,
  });
});

// Filed once a valid email arrives, then kept up to date as the chat adds the name, requirement and so on.
const fileEmployerEnquiry = async (lead, employer) => {
  if (!emailSchema.safeParse(employer?.email).success) return;
  const details = {
    name: employer.name || 'Rex chat visitor',
    email: employer.email,
    mobile: employer.mobile,
    company: employer.company,
    message: employer.requirement || 'Employer enquiry via Rex chat',
  };
  try {
    if (lead.contactMessageId) {
      await ContactMessage.updateOne({ _id: lead.contactMessageId }, { $set: details });
      return;
    }
    const doc = await ContactMessage.create({ ...details, subject: 'Rex chat enquiry', source: 'chatbot' });
    lead.contactMessageId = doc._id;
  } catch (error) {
    // The name only: a validation message can carry the visitor's email.
    console.warn('[rex] could not file employer enquiry', error.name);
  }
};

export const postChatMessage = asyncHandler(async (req, res) => {
  const { sessionId, text } = req.body;
  const lead = await findLead(sessionId);

  const userCount = lead.messages.filter((m) => m.role === 'user').length;
  if (userCount >= MAX_USER_MESSAGES) {
    return ok(res, { reply: LIMIT_REPLY, canUploadResume: canUploadResume(lead) });
  }

  let turn = null;
  if (await isEnabled()) {
    // Rex appends the new user text itself, so it sees the history without it.
    turn = await deps.runRexTurn({ lead, userText: text });
  }
  const reply = turn ? turn.reply : REX_FALLBACK_REPLY;
  lead.messages.push({ role: 'user', text });

  if (turn) {
    const hadContact = hasContactDetail(lead);
    const patch = turn.patch || {};
    lead.fields = mergeFields(lead.fields, patch.fields);
    if (patch.kind) lead.kind = patch.kind;
    if (turn.employer) {
      lead.employer = mergeFields(lead.employer, turn.employer, EMPLOYER_FIELDS);
      await fileEmployerEnquiry(lead, lead.employer);
    }
    // Only when the first contact detail arrives; later turns never slide it again.
    if (!hadContact && hasContactDetail(lead)) {
      lead.purgeAfter = purgeAfterFor({ createdAt: lead.createdAt, hasContact: true });
    }
    if (!lead.consentShownAt && turn.consentShown) lead.consentShownAt = new Date();
    if (turn.completed) lead.status = 'completed';
    lead.usage.inputTokens += turn.usage.inputTokens;
    lead.usage.outputTokens += turn.usage.outputTokens;
    lead.usage.costUsd += turn.usage.costUsd;
  }
  lead.messages.push({ role: 'assistant', text: reply });

  // Count the spend first: the Claude call is paid for even if the chat save fails.
  if (turn) {
    await RexUsage.updateOne(
      { month: istMonthKey() },
      {
        $inc: {
          costUsd: turn.usage.costUsd,
          inputTokens: turn.usage.inputTokens,
          outputTokens: turn.usage.outputTokens,
        },
      },
      { upsert: true },
    );
  }
  await saveLead(lead);
  ok(res, { reply, canUploadResume: canUploadResume(lead) });
});

export const postChatResume = asyncHandler(async (req, res) => {
  const lead = await findLead(req.body?.sessionId);
  if (!canUploadResume(lead)) {
    throw new ApiError(StatusCodes.FORBIDDEN, 'Pehle naam aur mobile number bata dijiye.');
  }
  if (!req.file) throw new ApiError(StatusCodes.BAD_REQUEST, 'Resume file attach kijiye.');
  if (!hasKnownSignature(req.file.buffer)) {
    throw new ApiError(StatusCodes.BAD_REQUEST, CHAT_RESUME_MESSAGE);
  }
  if (!deps.isDriveConfigured()) {
    throw new ApiError(StatusCodes.SERVICE_UNAVAILABLE, 'Resume upload abhi available nahi hai.');
  }

  const { originalname, mimetype, buffer } = req.file;
  const fileName = resumeDriveFileName({
    name: lead.fields.name,
    mobile: lead.fields.mobile,
    originalName: originalname,
  });
  const driveFileId = await deps.uploadResumeToDrive({ buffer, mimeType: mimetype, fileName });

  lead.resume = { driveFileId, fileName, mimeType: mimetype, uploadedAt: new Date() };
  lead.purgeAfter = purgeAfterFor({ createdAt: lead.createdAt, hasContact: true });
  lead.messages.push({ role: 'user', text: `[Resume upload kiya: ${originalname.slice(0, 100)}]` });
  lead.messages.push({ role: 'assistant', text: RESUME_THANKS });
  await saveLead(lead);
  ok(res, { reply: RESUME_THANKS, canUploadResume: false });
});
