import { StatusCodes } from 'http-status-codes';
import mongoose from 'mongoose';

import { Conversation } from '../models/Conversation.js';
import { Message } from '../models/Message.js';
import { isUserOnline, publishLiveUpdate } from '../services/liveUpdate.service.js';
import { findTeamUserId, isTeamConversation, TEAM_STAFF_NAME } from '../services/teamChat.service.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

import { serializeMessage } from './message.controller.js';

const MAX_BODY = 2000;

/** Load a team-chat thread by id; 404 for anything that is not one. */
const loadTeamConversation = async (conversationId) => {
  if (!mongoose.Types.ObjectId.isValid(conversationId)) {
    throw new ApiError(StatusCodes.NOT_FOUND, 'Conversation not found');
  }
  const teamUserId = await findTeamUserId();
  const conv = teamUserId ? await Conversation.findById(conversationId).exec() : null;
  if (!conv || !isTeamConversation(conv, teamUserId)) {
    throw new ApiError(StatusCodes.NOT_FOUND, 'Conversation not found');
  }
  return { conv, teamUserId };
};

/** A recruiter's reply from the OS Chat page, posted as the team account. */
export const postStaffMessage = asyncHandler(async (req, res) => {
  const body = typeof req.body?.body === 'string' ? req.body.body.trim() : '';
  if (!body || body.length > MAX_BODY) {
    throw new ApiError(StatusCodes.BAD_REQUEST, `body must be 1-${MAX_BODY} characters`);
  }
  const staffName =
    typeof req.body?.staffName === 'string' && req.body.staffName.trim()
      ? req.body.staffName.trim().slice(0, 120)
      : TEAM_STAFF_NAME;
  const staffId = req.body?.staffId != null ? String(req.body.staffId).slice(0, 64) : '';

  const { conv, teamUserId } = await loadTeamConversation(req.params.conversationId);
  const candidateId = conv.candidateId.toString();

  const message = await Message.create({
    conversationId: conv._id,
    senderId: teamUserId,
    senderRole: 'client',
    messageType: 'text',
    body,
    meta: { staffName, staffId, source: 'os' },
    deliveredAt: isUserOnline(candidateId) ? new Date() : null,
  });

  conv.lastMessage = body;
  conv.lastMessageAt = message.createdAt;
  conv.lastSenderRole = 'client';
  conv.unreadForCandidate = (conv.unreadForCandidate || 0) + 1;
  conv.unreadForClient = 0;
  await conv.save();

  const serialized = serializeMessage(message, teamUserId);

  publishLiveUpdate({
    userId: candidateId,
    role: 'candidate',
    event: 'message',
    payload: {
      conversationId: conv._id.toString(),
      message: { ...serialized, mine: false },
      lastMessage: conv.lastMessage,
    },
  });

  res.status(StatusCodes.CREATED).json({ success: true, data: serialized });
});

/** The OS opened the thread: mark the candidate's messages read. */
export const markTeamThreadRead = asyncHandler(async (req, res) => {
  const { conv } = await loadTeamConversation(req.params.conversationId);

  const result = await Message.updateMany(
    { conversationId: conv._id, senderRole: 'candidate', readAt: null },
    { $set: { readAt: new Date() } },
  ).exec();

  if (conv.unreadForClient !== 0) {
    conv.unreadForClient = 0;
    await conv.save();
  }

  const updated = result.modifiedCount || 0;
  if (updated > 0) {
    publishLiveUpdate({
      userId: conv.candidateId.toString(),
      role: 'candidate',
      event: 'message-read',
      payload: { conversationId: conv._id.toString(), readerRole: 'client' },
    });
  }

  res.json({ success: true, data: { updated } });
});
