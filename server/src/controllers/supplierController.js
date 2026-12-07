import mongoose from 'mongoose';
import { z } from 'zod';
import { Supplier } from '../models/Supplier.js';
import { Purchase } from '../models/Purchase.js';
import { PurchaseReturn } from '../models/PurchaseReturn.js';
import { PartyPayment } from '../models/PartyPayment.js';
import { round2 } from '../utils/gst.js';
import { nextSequence } from '../utils/sequence.js';
import { recordCashBankEntry, resolveAccountFromMethod } from '../utils/cashBank.js';
import { AppError, asyncHandler } from '../middleware/errorHandler.js';
import { parseDateSafe, runInTransaction } from '../utils/dbHelpers.js';

const supplierSchema = z.object({
  name: z.string().min(1, 'Supplier name is required'),
  contactPerson: z.string().optional().default(''),
  mobile: z.string().min(5, 'Mobile number is required'),
  email: z.string().optional().default(''),
  category: z.enum(['OEM Depot', 'Distributor', 'Wholesaler', 'Service / Other']).default('Distributor'),
  gstin: z.string().optional().default(''),
  state: z.string().optional().default(''),
  address: z.string().optional().default(''),
  creditPeriodDays: z.coerce.number().min(0).optional().default(30),
  openingBalance: z.coerce.number().min(0).optional().default(0),
  notes: z.string().optional().default(''),
});

export const listSuppliers = asyncHandler(async (req, res) => {
  const { q = '' } = req.query;
  const companyObjId = new mongoose.Types.ObjectId(req.companyId);
  const filter = { company: req.companyId, active: true };
  if (q && q.trim()) {
    const regex = new RegExp(q.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [{ name: regex }, { contactPerson: regex }, { mobile: regex }, { gstin: regex }];
  }

  const [suppliers, purchaseAgg] = await Promise.all([
    Supplier.find(filter).sort({ name: 1 }).lean(),
    Purchase.aggregate([
      { $match: { company: companyObjId, status: { $ne: 'Cancelled' } } },
      {
        $group: {
          _id: '$supplier',
          billCount: { $sum: 1 },
          totalPurchases: { $sum: '$grandTotal' },
          totalPaid: { $sum: '$paidAmount' },
          balanceDue: { $sum: '$balanceDue' },
          lastPurchaseDate: { $max: '$date' },
        },
      },
    ]),
  ]);

  const purMap = new Map(purchaseAgg.filter((p) => p._id).map((p) => [p._id.toString(), p]));
  const enriched = suppliers.map((s) => {
    const m = purMap.get(s._id.toString()) || {
      billCount: 0,
      totalPurchases: 0,
      totalPaid: 0,
      balanceDue: 0,
      lastPurchaseDate: null,
    };
    const openingRemaining = Math.max(0, round2((s.openingBalance || 0) - (s.openingBalancePaid || 0)));
    return {
      ...s,
      billCount: m.billCount,
      totalPurchases: round2(m.totalPurchases + (s.openingBalance || 0)),
      totalPaid: round2(m.totalPaid + (s.openingBalancePaid || 0) + (s.advanceBalance || 0)),
      outstandingBalance: round2(Math.max(0, m.balanceDue + openingRemaining - (s.advanceBalance || 0))),
      lastPurchaseDate: m.lastPurchaseDate,
    };
  });

  res.json({ suppliers: enriched });
});

export const getSupplierDetail = asyncHandler(async (req, res) => {
  const supplier = await Supplier.findOne({ _id: req.params.id, company: req.companyId }).lean();
  if (!supplier) throw new AppError('Supplier not found', 404);

  const [purchases, returns, payments] = await Promise.all([
    Purchase.find({ company: req.companyId, supplier: supplier._id, status: { $ne: 'Cancelled' } }).sort({ date: -1 }).lean(),
    PurchaseReturn.find({ company: req.companyId, supplier: supplier._id }).sort({ date: -1 }).lean(),
    PartyPayment.find({ company: req.companyId, partyType: 'SUPPLIER', partyId: supplier._id }).sort({ date: -1 }).lean(),
  ]);

  const openingRemaining = Math.max(0, round2((supplier.openingBalance || 0) - (supplier.openingBalancePaid || 0)));
  const totalPurchases = round2(purchases.reduce((s, p) => s + p.grandTotal, 0) + (supplier.openingBalance || 0));
  const totalPaid = round2(
    purchases.reduce((s, p) => s + p.paidAmount, 0) +
      (supplier.openingBalancePaid || 0) +
      (supplier.advanceBalance || 0)
  );
  const outstandingDue = round2(
    Math.max(0, purchases.reduce((s, p) => s + p.balanceDue, 0) + openingRemaining - (supplier.advanceBalance || 0))
  );

  res.json({
    supplier,
    kpis: {
      totalPurchases,
      totalPaid,
      outstandingDue,
      billCount: purchases.length,
    },
    purchases,
    returns,
    payments,
  });
});

export const createSupplier = asyncHandler(async (req, res) => {
  const data = supplierSchema.parse(req.body);
  const supplier = await Supplier.create({ ...data, company: req.companyId });
  res.status(201).json({ supplier });
});

export const updateSupplier = asyncHandler(async (req, res) => {
  const supplier = await Supplier.findOne({ _id: req.params.id, company: req.companyId });
  if (!supplier) throw new AppError('Supplier not found', 404);
  const data = supplierSchema.partial().parse(req.body);
  Object.assign(supplier, data);
  await supplier.save();
  res.json({ supplier });
});

const paySupplierSchema = z.object({
  amount: z.coerce.number().min(0.01),
  method: z.enum(['Bank Transfer', 'UPI', 'Cash', 'Cheque']).default('Bank Transfer'),
  reference: z.string().optional().default(''),
  date: z.string().optional(),
  notes: z.string().optional().default(''),
});

/**
 * POST /api/v1/suppliers/:id/payments
 * Make payment to supplier, settling oldest unpaid/partial purchase bills FIFO + opening balance.
 */
export const paySupplier = asyncHandler(async (req, res) => {
  const data = paySupplierSchema.parse(req.body);
  const payDate = parseDateSafe(data.date);

  const payment = await runInTransaction(async (session) => {
    const supplier = await Supplier.findOne({ _id: req.params.id, company: req.companyId }).session(session);
    if (!supplier) throw new AppError('Supplier not found', 404);

    let remaining = round2(data.amount);

    const openingRemaining = Math.max(0, round2((supplier.openingBalance || 0) - (supplier.openingBalancePaid || 0)));
    if (openingRemaining > 0 && remaining > 0) {
      const applied = round2(Math.min(openingRemaining, remaining));
      supplier.openingBalancePaid = round2((supplier.openingBalancePaid || 0) + applied);
      remaining = round2(remaining - applied);
    }

    const openPurchases = await Purchase.find({
      company: req.companyId,
      supplier: supplier._id,
      status: { $ne: 'Cancelled' },
      balanceDue: { $gt: 0 },
    })
      .sort({ date: 1, createdAt: 1 })
      .session(session);

    const allocations = [];
    for (const pur of openPurchases) {
      if (remaining <= 0) break;
      const applied = round2(Math.min(pur.balanceDue, remaining));
      pur.paidAmount = round2(pur.paidAmount + applied);
      pur.balanceDue = round2(
        Math.max(0, pur.grandTotal - (pur.debitNoteAdjusted || 0) - pur.paidAmount)
      );
      pur.status = pur.balanceDue <= 0 ? 'Paid' : 'Partial';
      await pur.save({ session });
      allocations.push({ docId: pur._id, amount: applied });
      remaining = round2(remaining - applied);
    }

    if (remaining > 0) {
      supplier.advanceBalance = round2((supplier.advanceBalance || 0) + remaining);
    }
    await supplier.save({ session });

    const receiptNo = await nextSequence(req.companyId, 'PAY', session, true);

    const [created] = await PartyPayment.create(
      [
        {
          company: req.companyId,
          receiptNo,
          partyType: 'SUPPLIER',
          partyId: supplier._id,
          partyName: supplier.name,
          date: payDate,
          amount: round2(data.amount),
          method: data.method,
          reference: data.reference,
          allocations,
          notes: data.notes,
          createdBy: req.user._id,
          createdByName: req.user.name,
        },
      ],
      { session }
    );

    const acct = resolveAccountFromMethod(data.method);
    if (acct) {
      await recordCashBankEntry(
        {
          company: req.companyId,
          date: payDate,
          account: acct,
          direction: 'OUTFLOW',
          amount: data.amount,
          category: 'SUPPLIER_PAYMENT',
          referenceNo: receiptNo,
          referenceId: created._id,
          description: `Supplier payment ${receiptNo} — ${supplier.name}`,
          user: req.user,
        },
        session
      );
    }

    return created;
  });

  res.status(201).json({ payment });
});
