import { Router } from 'express';
import { requireAuth, requirePermission } from '../middleware/auth.js';
import {
  listPurchases,
  getPurchase,
  createPurchase,
  payPurchaseBill,
  cancelPurchase,
} from '../controllers/purchaseController.js';

const router = Router();
router.use(requireAuth);
router.use(requirePermission('viewPurchaseCost'));

router.get('/', listPurchases);
router.get('/:id', getPurchase);
router.post('/', createPurchase);
router.post('/:id/pay', payPurchaseBill);
router.post('/:id/cancel', requirePermission('deleteTransactions'), cancelPurchase);

export default router;
