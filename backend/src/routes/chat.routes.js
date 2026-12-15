import { Router } from 'express';

import {
  createChatSession,
  getChatSession,
  getChatStatus,
  postChatMessage,
  postChatResume,
} from '../controllers/chat.controller.js';
import {
  chatDailyMessageLimiter,
  chatMessageLimiter,
  chatResumeLimiter,
  chatSessionLimiter,
} from '../middlewares/rateLimiter.js';
import { CHAT_RESUME_MESSAGE, chatResumeUpload } from '../middlewares/upload.js';
import { validate } from '../middlewares/validate.js';
import { chatMessageSchema, chatSessionSchema } from '../schemas/chat.schema.js';
import { ApiError } from '../utils/ApiError.js';

const router = Router();

// A too-big file should read as the same clear 400 as a wrong type.
const resumeFile = (req, res, next) =>
  chatResumeUpload.single('file')(req, res, (err) => {
    if (err?.code === 'LIMIT_FILE_SIZE') return next(new ApiError(400, CHAT_RESUME_MESSAGE));
    return next(err);
  });

router.get('/status', getChatStatus);
router.post('/session', chatSessionLimiter, validate(chatSessionSchema), createChatSession);
router.get('/session/:sessionId', getChatSession);
router.post('/message', chatMessageLimiter, chatDailyMessageLimiter, validate(chatMessageSchema), postChatMessage);
router.post('/resume', chatResumeLimiter, resumeFile, postChatResume);

export default router;
