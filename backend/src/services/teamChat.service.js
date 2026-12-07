import crypto from 'node:crypto';

import { env } from '../config/env.js';
import { CandidateProfile } from '../models/CandidateProfile.js';
import { Conversation } from '../models/Conversation.js';
import { Message } from '../models/Message.js';
import { Resume } from '../models/Resume.js';
import { User } from '../models/User.js';
import { hashPassword } from '../utils/security.js';

import { buildCandidateSnapshot } from './conversation.service.js';
import { indexConversationPartners } from './liveUpdate.service.js';

/**
 * Candidate <-> RecruitKr team chat. Every candidate has one "team thread": a
 * normal Conversation whose clientId is the shared team account. Recruiters
 * answer it from the OS Chat page through the /internal routes, and the OS is
 * told about new candidate messages through a webhook.
 */

export const TEAM_COMPANY_NAME = 'RecruitKr';
export const TEAM_STAFF_NAME = 'RecruitKr Team';
const WEBHOOK_TIMEOUT_MS = 5000;

let cachedTeamUserId = null;

/** Test hook: forget the cached team user id. */
export const resetTeamUserCache = () => {
  cachedTeamUserId = null;
};

/** The team account id if it already exists (never creates). Cached once found. */
export const findTeamUserId = async () => {
  if (cachedTeamUserId) return cachedTeamUserId;
  const user = await User.findOne({ isTeamAccount: true }).select('_id').lean().exec();
  if (user) cachedTeamUserId = String(user._id);
  return cachedTeamUserId;
};

/** Find-or-create the team account. Returns its id as a string. */
export const ensureTeamUserId = async () => {
  const existing = await findTeamUserId();
  if (existing) return existing;

  const email = env.TEAM_CHAT_EMAIL.toLowerCase();
  const byEmail = await User.findOne({ email }).select('_id role isTeamAccount').lean().exec();
  if (byEmail) {
    // Never silently turn a real person's account into the team account.
    if (byEmail.role !== 'client' || byEmail.isTeamAccount !== true) {
      throw new Error(`TEAM_CHAT_EMAIL ${email} belongs to a non-team account`);
    }
    cachedTeamUserId = String(byEmail._id);
    return cachedTeamUserId;
  }

  try {
    const passwordHash = await hashPassword(crypto.randomBytes(32).toString('hex'));
    const user = await User.create({
      role: 'client',
      email,
      passwordHash,
      passwordChangedAt: new Date(),
      isTeamAccount: true,
    });
    cachedTeamUserId = String(user._id);
  } catch (error) {
    // A concurrent request created it first: re-read.
    if (error?.code !== 11000) throw error;
    const user = await User.findOne({ email, isTeamAccount: true }).select('_id').lean().exec();
    if (!user) throw error;
    cachedTeamUserId = String(user._id);
  }
  return cachedTeamUserId;
};

/** True when the conversation is a candidate <-> team thread. */
export const isTeamConversation = (conv, teamUserId) =>
  Boolean(conv && teamUserId && String(conv.clientId) === String(teamUserId));

const firstNameOf = (fullName) => String(fullName || '').trim().split(/\s+/)[0] || 'there';

export const buildWelcomeText = (fullName) =>
  `Hi ${firstNameOf(fullName)}, this is your direct line to the RecruitKr team. Ask us about jobs, your resume or an application, and a recruiter will reply here.`;

/**
 * Fire-and-forget POST to the OS so recruiters see candidate activity live.
 * Skipped when RK_INTERNAL_SECRET is unset; never throws.
 */
export const notifyOsCandidateChat = (payload, { fetchImpl = globalThis.fetch } = {}) => {
  if (!env.RK_INTERNAL_SECRET) return Promise.resolve(false);
  const url = `${env.OS_API_URL.replace(/\/$/, '')}/api/public/candidate-chat-event`;
  return Promise.resolve()
    .then(() =>
      fetchImpl(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-internal-secret': env.RK_INTERNAL_SECRET,
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(WEBHOOK_TIMEOUT_MS),
      }),
    )
    .then((response) => {
      if (!response.ok) {
        console.warn('[team-chat] OS webhook rejected', { status: response.status, kind: payload.kind });
        return false;
      }
      return true;
    })
    .catch((error) => {
      console.warn('[team-chat] OS webhook failed', {
        message: error instanceof Error ? error.message : String(error),
        kind: payload.kind,
      });
      return false;
    });
};

const loadCandidateSnapshot = async (candidateId, previous) => {
  const [candidateUser, candidateProfile, resume] = await Promise.all([
    User.findById(candidateId).select('email mobile').lean().exec(),
    CandidateProfile.findOne({ userId: candidateId }).lean().exec(),
    Resume.findOne({ candidateUserId: candidateId })
      .select('resumeType resumeUrl resumeFileName')
      .lean()
      .exec(),
  ]);
  return buildCandidateSnapshot({
    candidateUser,
    candidateProfile,
    resume,
    appliedFor: '',
    appliedAt: previous?.appliedAt || new Date(),
  });
};

/**
 * Find-or-create a candidate's team thread, refresh its candidate snapshot, and
 * seed the welcome message exactly once. Returns { conversation, created }.
 */
export const ensureTeamThread = async (candidateId) => {
  const teamUserId = await ensureTeamUserId();
  const filter = { candidateId, clientId: teamUserId, applicationId: null };

  let conversation = await Conversation.findOne(filter).exec();
  const snapshot = await loadCandidateSnapshot(candidateId, conversation?.candidateSnapshot);
  const candidateName = snapshot.fullName || '';

  let created = false;
  if (!conversation) {
    try {
      conversation = await Conversation.create({
        ...filter,
        companyName: TEAM_COMPANY_NAME,
        jobTitle: '',
        candidateName,
        candidateSnapshot: snapshot,
        lastSenderRole: 'system',
      });
      created = true;
    } catch (error) {
      if (error?.code !== 11000) throw error;
      conversation = await Conversation.findOne(filter).exec();
      if (!conversation) throw error;
    }
  }

  if (!created) {
    conversation.candidateName = candidateName || conversation.candidateName;
    conversation.candidateSnapshot = snapshot;
    await conversation.save();
  }

  indexConversationPartners(String(candidateId), teamUserId);

  // Claim the seed atomically so concurrent first calls post one welcome only.
  const claimed = await Conversation.findOneAndUpdate(
    { _id: conversation._id, systemSeeded: { $ne: true } },
    { $set: { systemSeeded: true } },
    { new: true },
  ).exec();

  if (claimed) {
    const text = buildWelcomeText(candidateName);
    const welcome = await Message.create({
      conversationId: conversation._id,
      senderId: teamUserId,
      senderRole: 'client',
      messageType: 'text',
      body: text,
      meta: { staffName: TEAM_STAFF_NAME, source: 'welcome' },
      deliveredAt: new Date(),
    });
    conversation = await Conversation.findByIdAndUpdate(
      conversation._id,
      {
        $set: {
          lastMessage: text,
          lastMessageAt: welcome.createdAt,
          lastSenderRole: 'client',
        },
        $inc: { unreadForCandidate: 1 },
      },
      { new: true },
    ).exec();
  }

  if (created) {
    notifyOsCandidateChat({
      kind: 'thread-created',
      conversationId: String(conversation._id),
      candidateId: String(candidateId),
      candidateName,
      preview: '',
      at: new Date().toISOString(),
    });
  }

  return { conversation, created, teamUserId };
};
