import { Router } from 'express';

import { markTeamThreadRead, postStaffMessage } from '../controllers/internal.controller.js';
import {
  createOsBlogPost,
  deleteOsBlogPost,
  listOsBlogPosts,
  updateOsBlogPost,
} from '../controllers/internalBlog.controller.js';
import { requireInternalSecret } from '../middlewares/internalAuth.js';

// Server-to-server routes for the RecruitKr OS (shared secret, no user auth).
const router = Router();

router.use(requireInternalSecret);

router.post('/team-chat/:conversationId/messages', postStaffMessage);
router.post('/team-chat/:conversationId/read', markTeamThreadRead);

// Blog posts written in the OS (Website Blogs, Web Panel › Blog) land in this site's database.
router.get('/blogs', listOsBlogPosts);
router.post('/blogs', createOsBlogPost);
router.patch('/blogs/:blogId', updateOsBlogPost);
router.delete('/blogs/:blogId', deleteOsBlogPost);

export default router;
