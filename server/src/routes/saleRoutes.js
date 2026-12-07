import { Router } from 'express';
import { requireAuth, requirePermission } from '../middleware/auth.js';
import { listSales, getSale, createSale, collectSalePayment, cancelSale } from '../controllers/saleController.js';

const router = Router();
router.use(requireAuth);

router.get('/', listSales);
router.get('/:id', getSale);
router.post('/', createSale);
router.post('/:id/pay', collectSalePayment);
router.post('/:id/cancel', requirePermission('deleteTransactions'), cancelSale);

export default router;
