import { Router } from 'express';
import { requireAuth, requirePermission } from '../middleware/auth.js';
import {
  listProducts,
  getProduct,
  createProduct,
  updateProduct,
  deleteProduct,
} from '../controllers/productController.js';

const router = Router();
router.use(requireAuth);

router.get('/', listProducts);
router.get('/:id', getProduct);
router.post('/', requirePermission('editStock'), createProduct);
router.put('/:id', requirePermission('editStock'), updateProduct);
router.delete('/:id', requirePermission('deleteTransactions'), deleteProduct);

export default router;
