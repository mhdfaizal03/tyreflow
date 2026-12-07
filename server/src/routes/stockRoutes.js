import { Router } from 'express';
import { requireAuth, requirePermission } from '../middleware/auth.js';
import { getCurrentStock, getStockHistory, adjustStock, auditStockLedger } from '../controllers/stockController.js';

const router = Router();
router.use(requireAuth);

router.get('/current', getCurrentStock);
router.get('/history', getStockHistory);
router.get('/audit', auditStockLedger);
router.post('/adjust', requirePermission('editStock'), adjustStock);

export default router;
