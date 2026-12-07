import { Router } from 'express';

import {
  deleteMyCertificate,
  deleteMyProfilePhoto,
  downloadMyCertificate,
  getMyProfilePhoto,
  listMyCertificates,
  uploadMyCertificate,
  uploadMyProfilePhoto,
} from '../controllers/candidateFiles.controller.js';
import {
  deleteCandidateVideo,
  deleteMyAccount,
  deleteClientProfileImage,
  getCandidateProfile,
  getCandidateProfileCompletion,
  getClientProfileImage,
  getClientProfile,
  getMe,
  listCandidateVideos,
  uploadCandidateVideo,
  uploadClientProfileImage,
  updateCandidateProfile,
} from '../controllers/user.controller.js';
import { requireAuth, requireRole } from '../middlewares/auth.js';
import { profileWriteLimiter } from '../middlewares/rateLimiter.js';
import { certificateUpload, profilePhotoUpload, videoUpload } from '../middlewares/upload.js';
import { validate } from '../middlewares/validate.js';
import { updateCandidateProfileSchema } from '../schemas/user.schema.js';

const router = Router();

router.get('/me', requireAuth, getMe);
// In-app account deletion (candidates; required by Google Play).
router.delete('/me', requireAuth, requireRole('candidate'), deleteMyAccount);
router.get('/candidate/me', requireAuth, requireRole('candidate'), getCandidateProfile);
router.get(
  '/candidate/profile-completion',
  requireAuth,
  requireRole('candidate'),
  getCandidateProfileCompletion,
);
router.patch(
  '/candidate/me',
  requireAuth,
  requireRole('candidate'),
  profileWriteLimiter,
  validate(updateCandidateProfileSchema),
  updateCandidateProfile,
);

router.post(
  '/candidate/profile-photo',
  requireAuth,
  requireRole('candidate'),
  profilePhotoUpload.single('photo'),
  uploadMyProfilePhoto,
);
router.get('/candidate/profile-photo', requireAuth, requireRole('candidate'), getMyProfilePhoto);
router.delete('/candidate/profile-photo', requireAuth, requireRole('candidate'), deleteMyProfilePhoto);

router.post(
  '/candidate/certificates',
  requireAuth,
  requireRole('candidate'),
  certificateUpload.single('file'),
  uploadMyCertificate,
);
router.get('/candidate/certificates', requireAuth, requireRole('candidate'), listMyCertificates);
router.get(
  '/candidate/certificates/:certificateId',
  requireAuth,
  requireRole('candidate'),
  downloadMyCertificate,
);
router.delete(
  '/candidate/certificates/:certificateId',
  requireAuth,
  requireRole('candidate'),
  deleteMyCertificate,
);
router.get('/candidate/videos', requireAuth, requireRole('candidate'), listCandidateVideos);
router.post(
  '/candidate/videos',
  requireAuth,
  requireRole('candidate'),
  videoUpload.single('video'),
  uploadCandidateVideo,
);
router.delete(
  '/candidate/videos/:videoId',
  requireAuth,
  requireRole('candidate'),
  deleteCandidateVideo,
);

router.get('/client/me', requireAuth, requireRole('client'), getClientProfile);
router.post(
  '/client/profile-image',
  requireAuth,
  requireRole('client'),
  profilePhotoUpload.single('photo'),
  uploadClientProfileImage,
);
router.get('/client/profile-image', requireAuth, requireRole('client'), getClientProfileImage);
router.delete('/client/profile-image', requireAuth, requireRole('client'), deleteClientProfileImage);

export default router;

