import { Router } from 'express';
import { requireAuth, requirePermission } from '../middleware/auth.js';
import {
  listSuppliers,
  getSupplierDetail,
  createSupplier,
  updateSupplier,
  paySupplier,
} from '../controllers/supplierController.js';

const router = Router();
router.use(requireAuth);
router.use(requirePermission('viewPurchaseCost'));

router.get('/', listSuppliers);
router.get('/:id', getSupplierDetail);
router.post('/', createSupplier);
router.put('/:id', updateSupplier);
router.post('/:id/payments', paySupplier);

export default router;
