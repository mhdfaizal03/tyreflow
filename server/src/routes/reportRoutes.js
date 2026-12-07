import { Router } from 'express';
import { requireAuth, requirePermission } from '../middleware/auth.js';
import { getReport, createCashBankTransfer } from '../controllers/reportController.js';

const router = Router();
router.use(requireAuth);

router.get('/', getReport);
router.post('/cash-bank/transfer', requirePermission('viewPurchaseCost'), createCashBankTransfer);

export default router;
