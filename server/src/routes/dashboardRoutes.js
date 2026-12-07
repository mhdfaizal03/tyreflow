import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { getDashboardData } from '../controllers/dashboardController.js';

const router = Router();
router.use(requireAuth);

router.get('/', getDashboardData);

export default router;
