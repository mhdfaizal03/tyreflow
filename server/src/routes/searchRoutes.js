import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { globalSearch, getLiveAlerts } from '../controllers/searchController.js';

const router = Router();
router.use(requireAuth);

router.get('/', globalSearch);
router.get('/alerts', getLiveAlerts);

export default router;
