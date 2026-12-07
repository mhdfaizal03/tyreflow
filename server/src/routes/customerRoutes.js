import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import {
  listCustomers,
  getCustomersSummary,
  getCustomerDetail,
  createCustomer,
  updateCustomer,
  receiveCustomerPayment,
} from '../controllers/customerController.js';

const router = Router();
router.use(requireAuth);

router.get('/', listCustomers);
router.get('/summary', getCustomersSummary);
router.get('/:id', getCustomerDetail);
router.post('/', createCustomer);
router.put('/:id', updateCustomer);
router.post('/:id/payments', receiveCustomerPayment);

export default router;
