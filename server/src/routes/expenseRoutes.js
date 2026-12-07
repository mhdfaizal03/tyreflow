import { Router } from 'express';
import { requireAuth, requirePermission } from '../middleware/auth.js';
import { listExpenses, createExpense, deleteExpense } from '../controllers/expenseController.js';

const router = Router();
router.use(requireAuth);

router.get('/', listExpenses);
router.post('/', createExpense);
router.delete('/:id', requirePermission('deleteTransactions'), deleteExpense);

export default router;
