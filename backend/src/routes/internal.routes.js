import { Router } from 'express';

import { markTeamThreadRead, postStaffMessage } from '../controllers/internal.controller.js';
import { requireInternalSecret } from '../middlewares/internalAuth.js';

// Server-to-server routes for the RecruitKr OS (shared secret, no user auth).
const router = Router();

router.use(requireInternalSecret);

router.post('/team-chat/:conversationId/messages', postStaffMessage);
router.post('/team-chat/:conversationId/read', markTeamThreadRead);

export default router;
