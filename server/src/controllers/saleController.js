import { z } from 'zod';
import { Sale } from '../models/Sale.js';
import { Product } from '../models/Product.js';
import { Customer } from '../models/Customer.js';
import { BusinessProfile } from '../models/BusinessProfile.js';
import { StockLedger } from '../models/StockLedger.js';
import { PartyPayment } from '../models/PartyPayment.js';
import { CashBankEntry } from '../models/CashBankEntry.js';
import { calculateDocumentTotals, resolveTaxType, round2 } from '../utils/gst.js';
import { nextSequence } from '../utils/sequence.js';
import { recordCashBankEntry, resolveAccountFromMethod } from '../utils/cashBank.js';
import { AppError, asyncHandler } from '../middleware/errorHandler.js';
import { hasPermission } from '../middleware/auth.js';
import { assertValidObjectId, parseDateSafe, parseQueryDateRange, runInTransaction } from '../utils/dbHelpers.js';

const createSaleSchema = z.object({
  date: z.string().optional(),
  customerId: z.string().nullable().optional(),
  customerName: z.string().trim().min(1, 'Customer name is required'),
  customerMobile: z.string().optional().default(''),
  customerState: z.string().optional().default(''),
  vehicleRegNo: z.string().optional().default(''),
  taxMode: z.enum(['INCLUSIVE', 'EXCLUSIVE']).default('INCLUSIVE'),
  paymentMethod: z.enum(['Cash', 'UPI', 'Card', 'Bank Transfer', 'Credit', 'Split']).default('Cash'),
  splitPayments: z
    .array(
      z.object({
        method: z.enum(['Cash', 'UPI', 'Card', 'Bank Transfer']),
        amount: z.coerce.number().min(0),
        reference: z.string().optional().default(''),
      })
    )
    .optional()
    .default([]),
  paidAmount: z.coerce.number().min(0).default(0),
  printFormat: z.string().optional().default('80mm Thermal Receipt'),
  notes: z.string().optional().default(''),
  items: z
    .array(
      z.object({
        productId: z.string().min(1),
        qty: z.coerce.number().int().min(1),
        unitPrice: z.coerce.number().min(0),
        discount: z.coerce.number().min(0).default(0),
        gstRate: z.coerce.number().min(0).max(28).optional(),
      })
    )
    .min(1, 'At least one item is required'),
});

function sanitizeSaleForUser(sale, user) {
  const obj = sale.toObject ? sale.toObject() : { ...sale };
  const canCost = hasPermission(user, 'viewPurchaseCost');
  const canProfit = hasPermission(user, 'viewProfitMargins');
  if (!canCost) {
    obj.items = (obj.items || []).map(({ costAtSale, ...rest }) => rest);
    delete obj.costTotal;
    delete obj.returnedCost;
  }
  if (!canProfit) {
    delete obj.grossMargin;
  } else {
    obj.netMargin = round2((obj.taxableTotal || 0) - (obj.returnedTaxable || 0) - ((obj.costTotal || 0) - (obj.returnedCost || 0)));
  }
  return obj;
}

export const listSales = asyncHandler(async (req, res) => {
  const { q = '', status = 'ALL', paymentMethod = 'ALL', from = '', to = '' } = req.query;
  const filter = { company: req.companyId };
  if (status && status !== 'ALL') filter.status = status;
  if (paymentMethod && paymentMethod !== 'ALL') filter.paymentMethod = paymentMethod;
  const dateRange = parseQueryDateRange(from, to);
  if (dateRange) filter.date = dateRange;
  if (q && q.trim()) {
    const regex = new RegExp(q.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [
      { invoiceNo: regex },
      { customerName: regex },
      { customerMobile: regex },
      { vehicleRegNo: regex },
    ];
  }

  const sales = await Sale.find(filter).sort({ date: -1, createdAt: -1 }).limit(300).lean();
  const canCost = hasPermission(req.user, 'viewPurchaseCost');
  const canProfit = hasPermission(req.user, 'viewProfitMargins');
  const sanitized = sales.map((s) => {
    const out = { ...s };
    if (canProfit) {
      out.netMargin = round2((s.taxableTotal || 0) - (s.returnedTaxable || 0) - ((s.costTotal || 0) - (s.returnedCost || 0)));
    } else {
      delete out.grossMargin;
    }
    if (!canCost) {
      out.items = (out.items || []).map(({ costAtSale, ...rest }) => rest);
      delete out.costTotal;
      delete out.returnedCost;
    }
    return out;
  });

  res.json({ sales: sanitized });
});

export const getSale = asyncHandler(async (req, res) => {
  const sale = await Sale.findOne({ _id: req.params.id, company: req.companyId }).populate({
    path: 'customer',
    match: { company: req.companyId },
  });
  if (!sale) throw new AppError('Invoice not found', 404);
  res.json({ sale: sanitizeSaleForUser(sale, req.user) });
});

export const createSale = asyncHandler(async (req, res) => {
  const data = createSaleSchema.parse(req.body);
  const canDiscount = hasPermission(req.user, 'applyDiscounts');
  const saleDate = parseDateSafe(data.date);
  if (data.customerId) assertValidObjectId(data.customerId, 'customerId');
  for (const line of data.items) assertValidObjectId(line.productId, 'productId');

  const sale = await runInTransaction(async (session) => {
    const profile = await BusinessProfile.findById(req.companyId).session(session);
    const invoicePrefix = profile?.invoicePrefix || 'INV';

    let customerDoc = null;
    if (data.customerId) {
      customerDoc = await Customer.findOne({ _id: data.customerId, company: req.companyId }).session(session);
      if (!customerDoc) throw new AppError('Selected customer not found', 404);
    }

    const partyState = data.customerState || customerDoc?.state || '';
    const taxType = resolveTaxType(profile?.state, partyState);

    const preparedLines = [];
    const productCache = new Map();
    const qtyRequestedByProduct = new Map();

    for (const line of data.items) {
      let product = productCache.get(line.productId);
      if (!product) {
        product = await Product.findOne({ _id: line.productId, company: req.companyId }).session(session);
        if (!product || !product.active) {
          throw new AppError(`Product not found or inactive`, 404);
        }
        productCache.set(line.productId, product);
      }

      const prevRequested = qtyRequestedByProduct.get(line.productId) || 0;
      const nextRequested = prevRequested + line.qty;
      if (!product.isService && product.currentStock < nextRequested) {
        throw new AppError(
          `Insufficient stock for ${product.name} (${product.tyreSize}). Available: ${product.currentStock}, Requested: ${nextRequested}`,
          400
        );
      }
      qtyRequestedByProduct.set(line.productId, nextRequested);

      const appliedDisc = canDiscount ? line.discount : 0;
      preparedLines.push({
        product: product._id,
        name: product.name,
        brand: product.brand,
        tyreSize: product.tyreSize,
        hsnCode: product.hsnCode || '4011',
        isService: Boolean(product.isService),
        qty: line.qty,
        costAtSale: product.purchaseCost || 0,
        unitPrice: line.unitPrice,
        discount: appliedDisc,
        gstRate: line.gstRate ?? product.gstRate ?? 28,
        _productDoc: product,
      });
    }

    const totals = calculateDocumentTotals({
      items: preparedLines.map(({ _productDoc, ...rest }) => rest),
      taxMode: data.taxMode,
      taxType,
    });

    const costTotal = round2(
      totals.items.reduce((sum, it) => sum + Number(it.costAtSale || 0) * Number(it.qty || 0), 0)
    );
    const grossMargin = round2(totals.taxableTotal - costTotal);

    if (data.paymentMethod === 'Credit' && data.paidAmount > 0) {
      throw new AppError(
        'Credit payment method cannot include an upfront paid amount; choose Cash, UPI, Card, Bank Transfer, or Split for partial payments',
        400
      );
    }

    let cashPaidAmount = round2(data.paidAmount);
    if (data.paymentMethod === 'Credit') {
      cashPaidAmount = 0;
    } else if (data.paymentMethod === 'Split') {
      if (!data.splitPayments || data.splitPayments.length === 0) {
        throw new AppError('Split payment requires at least one payment breakdown entry', 400);
      }
      const splitSum = round2(data.splitPayments.reduce((s, p) => s + Number(p.amount || 0), 0));
      if (splitSum <= 0) {
        throw new AppError('Split payment total must be greater than 0', 400);
      }
      if (splitSum > totals.grandTotal) {
        throw new AppError(
          `Split payment total (₹${splitSum}) cannot exceed invoice grand total (₹${totals.grandTotal}).`,
          400
        );
      }
      cashPaidAmount = splitSum;
    } else {
      cashPaidAmount = Math.min(cashPaidAmount, totals.grandTotal);
    }

    let balanceDue = round2(Math.max(0, totals.grandTotal - cashPaidAmount));
    let advanceApplied = 0;
    if (balanceDue > 0 && customerDoc && (customerDoc.advanceBalance || 0) > 0) {
      advanceApplied = round2(Math.min(customerDoc.advanceBalance, balanceDue));
      customerDoc.advanceBalance = round2(customerDoc.advanceBalance - advanceApplied);
      await customerDoc.save({ session });
    }
    const paidAmount = round2(cashPaidAmount + advanceApplied);
    balanceDue = round2(Math.max(0, totals.grandTotal - paidAmount));
    if (balanceDue > 0 && !customerDoc) {
      throw new AppError('Credit / partial balance requires selecting a saved customer account', 400);
    }

    const status = balanceDue <= 0 ? 'Paid' : paidAmount > 0 ? 'Partial' : 'Credit';
    const invoiceNo = await nextSequence(req.companyId, invoicePrefix, session, true);

    const [created] = await Sale.create(
      [
        {
          company: req.companyId,
          invoiceNo,
          date: saleDate,
          customer: customerDoc?._id || null,
          customerName: customerDoc?.name || data.customerName,
          customerMobile: data.customerMobile || customerDoc?.mobile || '',
          customerGstin: customerDoc?.gstin || '',
          customerState: partyState,
          vehicleRegNo: data.vehicleRegNo.trim().toUpperCase(),
          taxMode: data.taxMode,
          taxType,
          items: totals.items,
          subtotal: totals.subtotal,
          totalDiscount: totals.totalDiscount,
          taxableTotal: totals.taxableTotal,
          cgstTotal: totals.cgstTotal,
          sgstTotal: totals.sgstTotal,
          igstTotal: totals.igstTotal,
          gstTotal: totals.gstTotal,
          roundOff: totals.roundOff,
          grandTotal: totals.grandTotal,
          costTotal,
          grossMargin,
          paymentMethod: data.paymentMethod,
          splitPayments: data.paymentMethod === 'Split' ? data.splitPayments : [],
          paidAmount,
          advanceApplied,
          balanceDue,
          status,
          printFormat: data.printFormat || profile?.defaultPrintFormat || '80mm Thermal Receipt',
          notes: data.notes,
          createdBy: req.user._id,
          createdByName: req.user.name,
        },
      ],
      { session }
    );

    // Deduct stock & create StockLedger rows for physical products
    for (const line of preparedLines) {
      const product = line._productDoc;
      if (!product.isService) {
        product.currentStock = round2(product.currentStock - line.qty);
        await product.save({ session });
        await StockLedger.create(
          [
            {
              company: req.companyId,
              product: product._id,
              productName: product.name,
              tyreSize: product.tyreSize,
              type: 'SALE',
              qtyChange: -line.qty,
              balanceAfter: product.currentStock,
              unitCost: product.purchaseCost,
              referenceType: 'Sale',
              referenceId: created._id,
              referenceNo: invoiceNo,
              reason: `Sold to ${created.customerName}`,
              createdBy: req.user._id,
              createdByName: req.user.name,
            },
          ],
          { session }
        );
      }
    }

    // Record Cash/Bank inflow(s)
    if (cashPaidAmount > 0) {
      if (data.paymentMethod === 'Split' && data.splitPayments.length > 0) {
        for (const sp of data.splitPayments) {
          const acct = resolveAccountFromMethod(sp.method);
          if (acct && sp.amount > 0) {
            await recordCashBankEntry(
              {
                company: req.companyId,
                date: saleDate,
                account: acct,
                direction: 'INFLOW',
                amount: sp.amount,
                category: 'SALE',
                referenceNo: invoiceNo,
                referenceId: created._id,
                description: `Sale ${invoiceNo} (${sp.method}) — ${created.customerName}`,
                user: req.user,
              },
              session
            );
          }
        }
      } else {
        const acct = resolveAccountFromMethod(data.paymentMethod);
        if (acct) {
          await recordCashBankEntry(
            {
              company: req.companyId,
              date: saleDate,
              account: acct,
              direction: 'INFLOW',
              amount: cashPaidAmount,
              category: 'SALE',
              referenceNo: invoiceNo,
              referenceId: created._id,
              description: `Sale ${invoiceNo} (${data.paymentMethod}) — ${created.customerName}`,
              user: req.user,
            },
            session
          );
        }
      }
    }

    // Add vehicle to customer record if not already present
    if (customerDoc && created.vehicleRegNo) {
      const exists = (customerDoc.vehicles || []).some((v) => v.regNo === created.vehicleRegNo);
      if (!exists) {
        customerDoc.vehicles.push({ regNo: created.vehicleRegNo, model: '' });
        await customerDoc.save({ session });
      }
    }

    return created;
  });

  res.status(201).json({ sale: sanitizeSaleForUser(sale, req.user) });
});

const invoicePaymentSchema = z.object({
  amount: z.coerce.number().min(0.01),
  method: z.enum(['Cash', 'UPI', 'Card', 'Bank Transfer', 'Cheque']).default('Cash'),
  reference: z.string().optional().default(''),
  date: z.string().optional(),
  notes: z.string().optional().default(''),
});

/**
 * POST /api/v1/sales/:id/pay
 * Collect due payment against a specific invoice.
 */
export const collectSalePayment = asyncHandler(async (req, res) => {
  const data = invoicePaymentSchema.parse(req.body);
  const payDate = parseDateSafe(data.date);

  const { sale, receiptNo } = await runInTransaction(async (session) => {
    const s = await Sale.findOne({ _id: req.params.id, company: req.companyId }).session(session);
    if (!s) throw new AppError('Invoice not found', 404);
    if (s.status === 'Cancelled') throw new AppError('Cannot collect payment for cancelled invoice', 400);
    if (s.balanceDue <= 0) throw new AppError('Invoice is already fully paid', 400);

    const payAmt = round2(Math.min(data.amount, s.balanceDue));
    s.paidAmount = round2(s.paidAmount + payAmt);
    s.balanceDue = round2(
      Math.max(0, s.grandTotal - (s.creditNoteAdjusted || 0) - s.paidAmount)
    );
    s.status = s.balanceDue <= 0 ? 'Paid' : 'Partial';
    await s.save({ session });

    const rNo = await nextSequence(req.companyId, 'PAY', session, true);

    if (s.customer) {
      await PartyPayment.create(
        [
          {
            company: req.companyId,
            receiptNo: rNo,
            partyType: 'CUSTOMER',
            partyId: s.customer,
            partyName: s.customerName,
            date: payDate,
            amount: payAmt,
            method: data.method,
            reference: data.reference || s.invoiceNo,
            referenceType: 'Sale',
            referenceId: s._id,
            notes: data.notes || `Payment against ${s.invoiceNo}`,
            createdBy: req.user._id,
            createdByName: req.user.name,
          },
        ],
        { session }
      );
    }

    const acct = resolveAccountFromMethod(data.method);
    if (acct) {
      await recordCashBankEntry(
        {
          company: req.companyId,
          date: payDate,
          account: acct,
          direction: 'INFLOW',
          amount: payAmt,
          category: 'CUSTOMER_RECEIPT',
          referenceNo: rNo,
          referenceId: s._id,
          description: `Invoice receipt ${s.invoiceNo} — ${s.customerName}`,
          user: req.user,
        },
        session
      );
    }

    return { sale: s, receiptNo: rNo };
  });

  res.json({ sale: sanitizeSaleForUser(sale, req.user), receiptNo });
});

/**
 * POST /api/v1/sales/:id/cancel
 * Void/cancel an invoice atomically: restores stock, logs StockLedger, removes sale cash/bank entries.
 */
export const cancelSale = asyncHandler(async (req, res) => {
  const sale = await runInTransaction(async (session) => {
    const s = await Sale.findOne({ _id: req.params.id, company: req.companyId }).session(session);
    if (!s) throw new AppError('Invoice not found', 404);
    if (s.status === 'Cancelled') throw new AppError('Invoice is already cancelled', 400);
    if ((s.items || []).some((i) => (i.returnedQty || 0) > 0) || (s.returnedTotal || 0) > 0) {
      throw new AppError('Cannot cancel an invoice that already has sales returns', 400);
    }

    const productCache = new Map();
    for (const item of s.items || []) {
      if (!item.isService && item.product) {
        const pid = item.product.toString();
        let product = productCache.get(pid);
        if (!product) {
          product = await Product.findOne({ _id: item.product, company: req.companyId }).session(session);
          if (product) productCache.set(pid, product);
        }
        if (product) {
          product.currentStock = round2(product.currentStock + item.qty);
          await product.save({ session });
          await StockLedger.create(
            [
              {
                company: req.companyId,
                product: product._id,
                productName: product.name,
                tyreSize: product.tyreSize,
                type: 'SALE_CANCEL',
                qtyChange: item.qty,
                balanceAfter: product.currentStock,
                unitCost: item.costAtSale || product.purchaseCost,
                referenceType: 'Sale',
                referenceId: s._id,
                referenceNo: s.invoiceNo,
                reason: `Voided invoice ${s.invoiceNo}`,
                createdBy: req.user._id,
                createdByName: req.user.name,
              },
            ],
            { session }
          );
        }
      }
    }

    await CashBankEntry.deleteMany({ company: req.companyId, referenceId: s._id }).session(session);
    await PartyPayment.deleteMany({ company: req.companyId, referenceType: 'Sale', referenceId: s._id }).session(session);

    let restoreAdvance = Number(s.advanceApplied || 0);
    const fifoPayments = await PartyPayment.find({
      company: req.companyId,
      partyType: 'CUSTOMER',
      'allocations.docId': s._id,
    }).session(session);
    for (const pm of fifoPayments) {
      for (const al of pm.allocations || []) {
        if (al.docId.toString() === s._id.toString()) {
          restoreAdvance = round2(restoreAdvance + Number(al.amount || 0));
        }
      }
      pm.allocations = (pm.allocations || []).filter(
        (al) => al.docId.toString() !== s._id.toString()
      );
      await pm.save({ session });
    }
    if (restoreAdvance > 0 && s.customer) {
      await Customer.findOneAndUpdate(
        { _id: s.customer, company: req.companyId },
        { $inc: { advanceBalance: restoreAdvance } },
        { session }
      );
    }

    s.status = 'Cancelled';
    s.balanceDue = 0;
    s.paidAmount = 0;
    s.advanceApplied = 0;
    await s.save({ session });
    return s;
  });

  res.json({ sale: sanitizeSaleForUser(sale, req.user), cancelled: true });
});
