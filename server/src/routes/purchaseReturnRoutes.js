import { Router } from 'express';
import { requireAuth, requirePermission } from '../middleware/auth.js';
import { listPurchaseReturns, createPurchaseReturn } from '../controllers/purchaseReturnController.js';

const router = Router();
router.use(requireAuth);
router.use(requirePermission('viewPurchaseCost'));

router.get('/', listPurchaseReturns);
router.post('/', createPurchaseReturn);

export default router;
