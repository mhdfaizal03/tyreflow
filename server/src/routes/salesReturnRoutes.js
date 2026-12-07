import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { listSalesReturns, createSalesReturn } from '../controllers/salesReturnController.js';

const router = Router();
router.use(requireAuth);

router.get('/', listSalesReturns);
router.post('/', createSalesReturn);

export default router;
