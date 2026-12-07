import { z } from 'zod';
import { Expense } from '../models/Expense.js';
import { CashBankEntry } from '../models/CashBankEntry.js';
import { nextSequence } from '../utils/sequence.js';
import { round2 } from '../utils/gst.js';
import { recordCashBankEntry, resolveAccountFromMethod } from '../utils/cashBank.js';
import { AppError, asyncHandler } from '../middleware/errorHandler.js';
import { parseDateSafe, parseQueryDateRange, runInTransaction } from '../utils/dbHelpers.js';

const expenseSchema = z.object({
  date: z.string().optional(),
  category: z.enum(['Rent', 'Electricity', 'Salary', 'Transport', 'Maintenance', 'Marketing', 'Other']),
  description: z.string().min(2, 'Description is required'),
  amount: z.coerce.number().min(0.01, 'Amount must be > 0'),
  paymentMode: z.enum(['Cash', 'Bank / UPI', 'Card']).default('Cash'),
  reference: z.string().optional().default(''),
});

export const listExpenses = asyncHandler(async (req, res) => {
  const { q = '', category = 'ALL', paymentMode = 'ALL', from = '', to = '' } = req.query;
  const filter = { company: req.companyId };
  if (category && category !== 'ALL') filter.category = category;
  if (paymentMode && paymentMode !== 'ALL') filter.paymentMode = paymentMode;
  const dateRange = parseQueryDateRange(from, to);
  if (dateRange) filter.date = dateRange;
  if (q && q.trim()) {
    const regex = new RegExp(q.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [{ voucherNo: regex }, { description: regex }, { category: regex }];
  }

  const expenses = await Expense.find(filter).sort({ date: -1, createdAt: -1 }).limit(300).lean();

  const now = new Date();
  const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

  const monthExpenses = await Expense.find({ company: req.companyId, date: { $gte: startOfMonth } }).lean();
  const todayList = monthExpenses.filter((e) => new Date(e.date) >= startOfDay);

  const todayTotal = round2(todayList.reduce((s, e) => s + e.amount, 0));
  const monthTotal = round2(monthExpenses.reduce((s, e) => s + e.amount, 0));
  const cashTotal = round2(monthExpenses.filter((e) => e.paymentMode === 'Cash').reduce((s, e) => s + e.amount, 0));
  const bankTotal = round2(monthTotal - cashTotal);

  const byCategory = {};
  for (const e of monthExpenses) {
    byCategory[e.category] = (byCategory[e.category] || 0) + e.amount;
  }
  const topCategoryEntry = Object.entries(byCategory).sort((a, b) => b[1] - a[1])[0] || null;

  res.json({
    expenses,
    kpis: {
      todayTotal,
      todayCount: todayList.length,
      monthTotal,
      cashTotal,
      bankTotal,
      topCategory: topCategoryEntry ? { name: topCategoryEntry[0], amount: round2(topCategoryEntry[1]) } : null,
    },
  });
});

export const createExpense = asyncHandler(async (req, res) => {
  const data = expenseSchema.parse(req.body);
  const expDate = parseDateSafe(data.date);

  const expense = await runInTransaction(async (session) => {
    const voucherNo = await nextSequence(req.companyId, 'EXP', session, false);

    const [created] = await Expense.create(
      [
        {
          company: req.companyId,
          voucherNo,
          date: expDate,
          category: data.category,
          description: data.description,
          amount: round2(data.amount),
          paymentMode: data.paymentMode,
          reference: data.reference,
          createdBy: req.user._id,
          createdByName: req.user.name,
        },
      ],
      { session }
    );

    const acct = resolveAccountFromMethod(data.paymentMode);
    if (acct) {
      await recordCashBankEntry(
        {
          company: req.companyId,
          date: expDate,
          account: acct,
          direction: 'OUTFLOW',
          amount: created.amount,
          category: 'EXPENSE',
          referenceNo: voucherNo,
          referenceId: created._id,
          description: `${created.category}: ${created.description}`,
          user: req.user,
        },
        session
      );
    }

    return created;
  });

  res.status(201).json({ expense });
});

export const deleteExpense = asyncHandler(async (req, res) => {
  await runInTransaction(async (session) => {
    const expense = await Expense.findOne({ _id: req.params.id, company: req.companyId }).session(session);
    if (!expense) throw new AppError('Expense voucher not found', 404);
    await CashBankEntry.deleteMany({ company: req.companyId, referenceId: expense._id, category: 'EXPENSE' }).session(session);
    await expense.deleteOne({ session });
  });
  res.json({ deleted: true });
});
