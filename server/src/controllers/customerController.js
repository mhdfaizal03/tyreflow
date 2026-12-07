import mongoose from 'mongoose';
import { z } from 'zod';
import { Customer } from '../models/Customer.js';
import { Sale } from '../models/Sale.js';
import { SalesReturn } from '../models/SalesReturn.js';
import { PartyPayment } from '../models/PartyPayment.js';
import { round2 } from '../utils/gst.js';
import { nextSequence } from '../utils/sequence.js';
import { recordCashBankEntry, resolveAccountFromMethod } from '../utils/cashBank.js';
import { AppError, asyncHandler } from '../middleware/errorHandler.js';
import { parseDateSafe, runInTransaction } from '../utils/dbHelpers.js';

const customerSchema = z.object({
  name: z.string().min(1, 'Customer name is required'),
  mobile: z.string().min(5, 'Mobile number is required'),
  email: z.string().optional().default(''),
  type: z.enum(['Retail', 'Fleet', 'Garage']).default('Retail'),
  gstin: z.string().optional().default(''),
  state: z.string().optional().default(''),
  address: z.string().optional().default(''),
  vehicles: z
    .array(
      z.object({
        regNo: z.string().min(1),
        model: z.string().optional().default(''),
      })
    )
    .optional()
    .default([]),
  creditLimit: z.coerce.number().min(0).optional().default(0),
  openingBalance: z.coerce.number().min(0).optional().default(0),
  notes: z.string().optional().default(''),
});

/**
 * Compute per-customer financial aggregates from Sales, SalesReturns, and PartyPayments.
 */
async function buildCustomerMetricsMap(companyId, customerIds = null) {
  const companyObjId = new mongoose.Types.ObjectId(companyId);
  const match = { company: companyObjId, status: { $ne: 'Cancelled' } };
  if (customerIds) match.customer = { $in: customerIds };
  else match.customer = { $ne: null };

  const [saleAgg, paymentAgg] = await Promise.all([
    Sale.aggregate([
      { $match: match },
      {
        $group: {
          _id: '$customer',
          billCount: { $sum: 1 },
          totalBilled: { $sum: { $subtract: ['$grandTotal', { $ifNull: ['$returnedTotal', 0] }] } },
          totalPaidOnBills: { $sum: '$paidAmount' },
          totalDiscount: { $sum: '$totalDiscount' },
          totalTyres: {
            $sum: {
              $sum: {
                $map: {
                  input: '$items',
                  as: 'it',
                  in: { $cond: [{ $eq: ['$$it.isService', true] }, 0, '$$it.qty'] },
                },
              },
            },
          },
          lastPurchaseDate: { $max: '$date' },
          balanceDueOnBills: { $sum: '$balanceDue' },
        },
      },
    ]),
    PartyPayment.aggregate([
      {
        $match: {
          company: companyObjId,
          partyType: 'CUSTOMER',
          ...(customerIds ? { partyId: { $in: customerIds } } : {}),
        },
      },
      { $group: { _id: '$partyId', totalReceipts: { $sum: '$amount' } } },
    ]),
  ]);

  const saleMap = new Map(saleAgg.filter((s) => s._id).map((s) => [s._id.toString(), s]));
  const payMap = new Map(paymentAgg.filter((p) => p._id).map((p) => [p._id.toString(), p.totalReceipts]));
  return { saleMap, payMap };
}

export const listCustomers = asyncHandler(async (req, res) => {
  const { q = '', type = 'ALL' } = req.query;
  const filter = { company: req.companyId, active: true };
  if (type && type !== 'ALL') filter.type = type;
  if (q && q.trim()) {
    const regex = new RegExp(q.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [
      { name: regex },
      { mobile: regex },
      { gstin: regex },
      { 'vehicles.regNo': regex },
    ];
  }

  const customers = await Customer.find(filter).sort({ name: 1 }).lean();
  const ids = customers.map((c) => c._id);
  const { saleMap } = await buildCustomerMetricsMap(req.companyId, ids);

  const enriched = customers.map((c) => {
    const m = saleMap.get(c._id.toString()) || {
      billCount: 0,
      totalBilled: 0,
      totalPaidOnBills: 0,
      totalDiscount: 0,
      totalTyres: 0,
      lastPurchaseDate: null,
      balanceDueOnBills: 0,
    };
    const totalBilled = round2(m.totalBilled + (c.openingBalance || 0));
    const openingRemaining = Math.max(0, round2((c.openingBalance || 0) - (c.openingBalancePaid || 0)));
    const totalPaid = round2(m.totalPaidOnBills + (c.openingBalancePaid || 0) + (c.advanceBalance || 0));
    const outstanding = round2(Math.max(0, m.balanceDueOnBills + openingRemaining - (c.advanceBalance || 0)));
    return {
      ...c,
      billCount: m.billCount,
      totalTyres: m.totalTyres,
      totalBilled,
      totalPaid,
      totalDiscount: round2(m.totalDiscount),
      outstandingBalance: outstanding,
      lastPurchaseDate: m.lastPurchaseDate,
    };
  });

  res.json({ customers: enriched });
});

/**
 * GET /api/v1/customers/summary
 * Cross-customer purchase summary, realization rate, and brand breakdown (Part 1 of customer_details.html).
 */
export const getCustomersSummary = asyncHandler(async (req, res) => {
  const companyObjId = new mongoose.Types.ObjectId(req.companyId);
  const [customers, brandBreakdown, salesAll] = await Promise.all([
    Customer.find({ company: req.companyId, active: true }).lean(),
    Sale.aggregate([
      { $match: { company: companyObjId, status: { $ne: 'Cancelled' } } },
      { $unwind: '$items' },
      { $match: { 'items.isService': { $ne: true } } },
      {
        $group: {
          _id: '$items.brand',
          tyresSold: { $sum: '$items.qty' },
          revenue: { $sum: '$items.lineTotal' },
        },
      },
      { $sort: { revenue: -1 } },
      { $limit: 8 },
    ]),
    Sale.find({ company: req.companyId, status: { $ne: 'Cancelled' } }).lean(),
  ]);

  const { saleMap } = await buildCustomerMetricsMap(req.companyId);
  const rows = customers.map((c) => {
    const m = saleMap.get(c._id.toString()) || {
      billCount: 0,
      totalBilled: 0,
      totalPaidOnBills: 0,
      totalDiscount: 0,
      totalTyres: 0,
      lastPurchaseDate: null,
      balanceDueOnBills: 0,
    };
    const openingRemaining = Math.max(0, round2((c.openingBalance || 0) - (c.openingBalancePaid || 0)));
    return {
      _id: c._id,
      name: c.name,
      mobile: c.mobile,
      type: c.type,
      gstin: c.gstin,
      billCount: m.billCount,
      totalTyres: m.totalTyres,
      totalBilled: round2(m.totalBilled + (c.openingBalance || 0)),
      totalPaid: round2(m.totalPaidOnBills + (c.openingBalancePaid || 0) + (c.advanceBalance || 0)),
      outstandingBalance: round2(Math.max(0, m.balanceDueOnBills + openingRemaining - (c.advanceBalance || 0))),
      lastPurchaseDate: m.lastPurchaseDate,
    };
  });

  const totalSalesAll = round2(salesAll.reduce((s, x) => s + x.grandTotal - (x.returnedTotal || 0), 0));
  const totalCollectedAll = round2(
    salesAll.reduce((s, x) => s + x.paidAmount, 0) +
      customers.reduce((s, c) => s + (c.openingBalancePaid || 0) + (c.advanceBalance || 0), 0)
  );
  const totalCreditOutstanding = round2(
    rows.reduce((s, r) => s + r.outstandingBalance, 0)
  );
  const totalTyres = salesAll.reduce(
    (s, x) => s + x.items.filter((i) => !i.isService).reduce((a, b) => a + b.qty, 0),
    0
  );
  const totalDiscounts = round2(salesAll.reduce((s, x) => s + (x.totalDiscount || 0), 0));
  const realizationRate = totalSalesAll > 0 ? round2((totalCollectedAll / totalSalesAll) * 100) : 0;
  const avgBillValue = salesAll.length > 0 ? round2(totalSalesAll / salesAll.length) : 0;

  res.json({
    kpis: {
      totalSalesAll,
      totalCollectedAll,
      realizationRate,
      totalCreditOutstanding,
      totalTyres,
      avgBillValue,
      totalDiscounts,
      totalInvoices: salesAll.length,
    },
    rows,
    brandBreakdown: brandBreakdown.map((b) => ({
      brand: b._id || 'Other',
      tyresSold: b.tyresSold,
      revenue: round2(b.revenue),
      avgUnitPrice: b.tyresSold > 0 ? round2(b.revenue / b.tyresSold) : 0,
    })),
  });
});

/**
 * GET /api/v1/customers/:id
 * Full Customer Details & Stock Ledger (Part 2 of customer_details.html).
 */
export const getCustomerDetail = asyncHandler(async (req, res) => {
  const customer = await Customer.findOne({ _id: req.params.id, company: req.companyId }).lean();
  if (!customer) throw new AppError('Customer not found', 404);

  const [sales, returns, payments] = await Promise.all([
    Sale.find({ company: req.companyId, customer: customer._id, status: { $ne: 'Cancelled' } }).sort({ date: -1 }).lean(),
    SalesReturn.find({ company: req.companyId, customer: customer._id }).sort({ date: -1 }).lean(),
    PartyPayment.find({ company: req.companyId, partyType: 'CUSTOMER', partyId: customer._id }).sort({ date: -1 }).lean(),
  ]);

  const itemizedStockTaken = [];
  let totalTyres = 0;
  let totalBilled = Number(customer.openingBalance || 0);
  let totalPaid = Number(customer.openingBalancePaid || 0) + Number(customer.advanceBalance || 0);
  let outstandingDue = Math.max(
    0,
    Number(customer.openingBalance || 0) - Number(customer.openingBalancePaid || 0)
  );

  for (const s of sales) {
    totalBilled = round2(totalBilled + s.grandTotal - (s.returnedTotal || 0));
    totalPaid = round2(totalPaid + s.paidAmount);
    outstandingDue = round2(outstandingDue + s.balanceDue);
    for (const item of s.items || []) {
      if (!item.isService) totalTyres += item.qty;
      itemizedStockTaken.push({
        date: s.date,
        invoiceId: s._id,
        invoiceNo: s.invoiceNo,
        vehicleRegNo: s.vehicleRegNo,
        name: item.name,
        brand: item.brand,
        tyreSize: item.tyreSize,
        qty: item.qty,
        unitPrice: item.unitPrice,
        discount: item.discount,
        gstRate: item.gstRate,
        lineTotal: item.lineTotal,
        isService: item.isService,
      });
    }
  }

  outstandingDue = round2(Math.max(0, outstandingDue - Number(customer.advanceBalance || 0)));

  res.json({
    customer,
    kpis: {
      totalBilled,
      totalPaid,
      outstandingDue,
      totalTyres,
      invoiceCount: sales.length,
    },
    itemizedStockTaken,
    sales,
    returns,
    payments,
  });
});

export const createCustomer = asyncHandler(async (req, res) => {
  const data = customerSchema.parse(req.body);
  const customer = await Customer.create({
    ...data,
    company: req.companyId,
    vehicles: (data.vehicles || []).map((v) => ({
      regNo: v.regNo.trim().toUpperCase(),
      model: v.model || '',
    })),
  });
  res.status(201).json({ customer });
});

export const updateCustomer = asyncHandler(async (req, res) => {
  const customer = await Customer.findOne({ _id: req.params.id, company: req.companyId });
  if (!customer) throw new AppError('Customer not found', 404);
  const data = customerSchema.partial().parse(req.body);
  Object.assign(customer, data);
  await customer.save();
  res.json({ customer });
});

const receiveCustomerPaymentSchema = z.object({
  amount: z.coerce.number().min(0.01),
  method: z.enum(['Cash', 'UPI', 'Card', 'Bank Transfer', 'Cheque']).default('Cash'),
  reference: z.string().optional().default(''),
  date: z.string().optional(),
  notes: z.string().optional().default(''),
});

/**
 * POST /api/v1/customers/:id/payments
 * Receive payment from customer, automatically settling oldest unpaid/partial invoices FIFO + opening balance.
 */
export const receiveCustomerPayment = asyncHandler(async (req, res) => {
  const data = receiveCustomerPaymentSchema.parse(req.body);
  const payDate = parseDateSafe(data.date);

  const payment = await runInTransaction(async (session) => {
    const customer = await Customer.findOne({ _id: req.params.id, company: req.companyId }).session(session);
    if (!customer) throw new AppError('Customer not found', 404);

    let remaining = round2(data.amount);
    const openSales = await Sale.find({
      company: req.companyId,
      customer: customer._id,
      balanceDue: { $gt: 0 },
      status: { $ne: 'Cancelled' },
    })
      .sort({ date: 1, createdAt: 1 })
      .session(session);

    // Apply to unpaid opening balance first without mutating openingBalance
    const openingRemaining = Math.max(0, round2((customer.openingBalance || 0) - (customer.openingBalancePaid || 0)));
    if (openingRemaining > 0 && remaining > 0) {
      const applied = round2(Math.min(openingRemaining, remaining));
      customer.openingBalancePaid = round2((customer.openingBalancePaid || 0) + applied);
      remaining = round2(remaining - applied);
    }

    // Apply FIFO to unpaid/partial invoices
    const allocations = [];
    for (const sale of openSales) {
      if (remaining <= 0) break;
      const applied = round2(Math.min(sale.balanceDue, remaining));
      sale.paidAmount = round2(sale.paidAmount + applied);
      sale.balanceDue = round2(
        Math.max(0, sale.grandTotal - (sale.creditNoteAdjusted || 0) - sale.paidAmount)
      );
      sale.status = sale.balanceDue <= 0 ? 'Paid' : 'Partial';
      await sale.save({ session });
      allocations.push({ docId: sale._id, amount: applied });
      remaining = round2(remaining - applied);
    }

    if (remaining > 0) {
      customer.advanceBalance = round2((customer.advanceBalance || 0) + remaining);
    }
    await customer.save({ session });

    const receiptNo = await nextSequence(req.companyId, 'PAY', session, true);

    const [created] = await PartyPayment.create(
      [
        {
          company: req.companyId,
          receiptNo,
          partyType: 'CUSTOMER',
          partyId: customer._id,
          partyName: customer.name,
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
          direction: 'INFLOW',
          amount: data.amount,
          category: 'CUSTOMER_RECEIPT',
          referenceNo: receiptNo,
          referenceId: created._id,
          description: `Customer receipt ${receiptNo} — ${customer.name}`,
          user: req.user,
        },
        session
      );
    }

    return created;
  });

  res.status(201).json({ payment });
});
