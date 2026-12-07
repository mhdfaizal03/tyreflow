import { Router } from 'express';
import { getAuthStatus, setupInitialOwner, registerCompany, login, getMe, updateMyProfile } from '../controllers/authController.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();

router.get('/status', getAuthStatus);
router.post('/setup', setupInitialOwner);
router.post('/register-company', registerCompany);
router.post('/login', login);
router.get('/me', requireAuth, getMe);
router.put('/me/profile', requireAuth, updateMyProfile);

export default router;
