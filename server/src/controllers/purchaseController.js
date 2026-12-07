import { z } from 'zod';
import { Purchase } from '../models/Purchase.js';
import { Product } from '../models/Product.js';
import { Supplier } from '../models/Supplier.js';
import { BusinessProfile } from '../models/BusinessProfile.js';
import { StockLedger } from '../models/StockLedger.js';
import { PartyPayment } from '../models/PartyPayment.js';
import { CashBankEntry } from '../models/CashBankEntry.js';
import { calculateDocumentTotals, resolveTaxType, round2 } from '../utils/gst.js';
import { nextSequence } from '../utils/sequence.js';
import { recordCashBankEntry, resolveAccountFromMethod } from '../utils/cashBank.js';
import { AppError, asyncHandler } from '../middleware/errorHandler.js';
import { assertValidObjectId, parseDateSafe, parseQueryDateRange, runInTransaction } from '../utils/dbHelpers.js';

const createPurchaseSchema = z.object({
  supplierInvoiceNo: z.string().optional().default(''),
  date: z.string().optional(),
  dueDate: z.string().optional().nullable(),
  supplierId: z.string().min(1, 'Supplier is required'),
  taxMode: z.enum(['EXCLUSIVE', 'INCLUSIVE']).default('EXCLUSIVE'),
  freightCost: z.coerce.number().min(0).default(0),
  paymentMethod: z.enum(['Bank Transfer', 'UPI', 'Cash', 'Cheque', 'Credit']).default('Bank Transfer'),
  paymentReference: z.string().optional().default(''),
  paidAmount: z.coerce.number().min(0).default(0),
  notes: z.string().optional().default(''),
  items: z
    .array(
      z.object({
        productId: z.string().min(1),
        qty: z.coerce.number().int().min(1),
        unit: z.string().optional().default('Piece'),
        purchasePrice: z.coerce.number().min(0),
        discount: z.coerce.number().min(0).default(0),
        gstRate: z.coerce.number().min(0).max(28).optional(),
      })
    )
    .min(1, 'At least one tyre/product item is required'),
});

export const listPurchases = asyncHandler(async (req, res) => {
  const { q = '', status = 'ALL', supplierId = '', from = '', to = '' } = req.query;
  const filter = { company: req.companyId };
  if (status && status !== 'ALL') filter.status = status;
  if (supplierId) {
    assertValidObjectId(supplierId, 'supplierId');
    filter.supplier = supplierId;
  }
  const dateRange = parseQueryDateRange(from, to);
  if (dateRange) filter.date = dateRange;
  if (q && q.trim()) {
    const regex = new RegExp(q.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [{ purchaseNo: regex }, { supplierInvoiceNo: regex }, { supplierName: regex }];
  }

  const purchases = await Purchase.find(filter).sort({ date: -1, createdAt: -1 }).limit(300).lean();
  res.json({ purchases });
});

export const getPurchase = asyncHandler(async (req, res) => {
  const purchase = await Purchase.findOne({ _id: req.params.id, company: req.companyId }).populate({
    path: 'supplier',
    match: { company: req.companyId },
  });
  if (!purchase) throw new AppError('Purchase record not found', 404);
  res.json({ purchase });
});

export const createPurchase = asyncHandler(async (req, res) => {
  const data = createPurchaseSchema.parse(req.body);
  assertValidObjectId(data.supplierId, 'supplierId');
  for (const line of data.items) assertValidObjectId(line.productId, 'productId');
  const purDate = parseDateSafe(data.date);
  const explicitDueDate = data.dueDate ? parseDateSafe(data.dueDate) : null;

  const purchase = await runInTransaction(async (session) => {
    const profile = await BusinessProfile.findById(req.companyId).session(session);
    const supplier = await Supplier.findOne({ _id: data.supplierId, company: req.companyId }).session(session);
    if (!supplier) throw new AppError('Supplier not found', 404);

    const taxType = resolveTaxType(profile?.state, supplier.state);
    const preparedLines = [];
    const productCache = new Map();

    for (const line of data.items) {
      let product = productCache.get(line.productId);
      if (!product) {
        product = await Product.findOne({ _id: line.productId, company: req.companyId }).session(session);
        if (!product) throw new AppError('Product not found', 404);
        if (product.isService) throw new AppError(`${product.name} is a service item and cannot be purchased into stock`, 400);
        productCache.set(line.productId, product);
      }

      preparedLines.push({
        product: product._id,
        name: product.name,
        brand: product.brand,
        tyreSize: product.tyreSize,
        qty: line.qty,
        unit: line.unit,
        purchasePrice: line.purchasePrice,
        unitPrice: line.purchasePrice,
        discount: line.discount,
        gstRate: line.gstRate ?? product.gstRate ?? 28,
        _productDoc: product,
      });
    }

    const totals = calculateDocumentTotals({
      items: preparedLines.map(({ _productDoc, ...rest }) => rest),
      taxMode: data.taxMode,
      taxType,
      freightCost: data.freightCost,
    });

    if (data.paymentMethod === 'Credit' && data.paidAmount > 0) {
      throw new AppError(
        'Credit payment method cannot include an upfront paid amount; choose Bank Transfer, UPI, Cash, or Cheque for partial payments',
        400
      );
    }

    const cashPaidAmount = data.paymentMethod === 'Credit' ? 0 : round2(Math.min(data.paidAmount, totals.grandTotal));
    let balanceDue = round2(Math.max(0, totals.grandTotal - cashPaidAmount));
    let advanceApplied = 0;
    if (balanceDue > 0 && (supplier.advanceBalance || 0) > 0) {
      advanceApplied = round2(Math.min(supplier.advanceBalance, balanceDue));
      supplier.advanceBalance = round2(supplier.advanceBalance - advanceApplied);
      await supplier.save({ session });
    }
    const paidAmount = round2(cashPaidAmount + advanceApplied);
    balanceDue = round2(Math.max(0, totals.grandTotal - paidAmount));
    const status = balanceDue <= 0 ? 'Paid' : paidAmount > 0 ? 'Partial' : 'Unpaid';

    const prefix = profile?.purchasePrefix || 'PUR';
    const purchaseNo = await nextSequence(req.companyId, prefix, session, true);
    const dueDate = explicitDueDate || new Date(purDate.getTime() + (supplier.creditPeriodDays ?? 30) * 86400000);

    const [created] = await Purchase.create(
      [
        {
          company: req.companyId,
          purchaseNo,
          supplierInvoiceNo: data.supplierInvoiceNo,
          date: purDate,
          dueDate,
          supplier: supplier._id,
          supplierName: supplier.name,
          supplierState: supplier.state,
          taxMode: data.taxMode,
          taxType,
          items: totals.items.map((it) => ({ ...it, purchasePrice: it.unitPrice })),
          subtotal: totals.subtotal,
          totalDiscount: totals.totalDiscount,
          taxableTotal: totals.taxableTotal,
          cgstTotal: totals.cgstTotal,
          sgstTotal: totals.sgstTotal,
          igstTotal: totals.igstTotal,
          gstTotal: totals.gstTotal,
          freightCost: totals.freightCost,
          grandTotal: totals.grandTotal,
          paymentMethod: data.paymentMethod,
          paymentReference: data.paymentReference,
          paidAmount,
          advanceApplied,
          balanceDue,
          status,
          notes: data.notes,
          createdBy: req.user._id,
          createdByName: req.user.name,
        },
      ],
      { session }
    );

    const totalPurchasedQty = preparedLines.reduce((s, l) => s + Number(l.qty || 0), 0);
    const freightPerUnit = totalPurchasedQty > 0 ? totals.freightCost / totalPurchasedQty : 0;

    for (let i = 0; i < preparedLines.length; i++) {
      const line = preparedLines[i];
      const computedLine = totals.items[i];
      const product = line._productDoc;

      const oldQty = Math.max(0, Number(product.currentStock || 0));
      const oldCost = Math.max(0, Number(product.purchaseCost || 0));
      const lineNetExclGst = Number(computedLine.taxableAmount || 0) + freightPerUnit * line.qty;
      const newUnitCost = line.qty > 0 ? round2(lineNetExclGst / line.qty) : 0;
      const newQtyTotal = oldQty + line.qty;

      if (newUnitCost > 0) {
        product.lastPurchaseCost = newUnitCost;
        if (newQtyTotal > 0) {
          product.purchaseCost = round2((oldQty * oldCost + lineNetExclGst) / newQtyTotal);
        }
      }

      product.currentStock = round2(oldQty + line.qty);
      await product.save({ session });

      await StockLedger.create(
        [
          {
            company: req.companyId,
            product: product._id,
            productName: product.name,
            tyreSize: product.tyreSize,
            type: 'PURCHASE',
            qtyChange: line.qty,
            balanceAfter: product.currentStock,
            unitCost: newUnitCost,
            referenceType: 'Purchase',
            referenceId: created._id,
            referenceNo: purchaseNo,
            reason: `Purchased from ${supplier.name}`,
            createdBy: req.user._id,
            createdByName: req.user.name,
          },
        ],
        { session }
      );
    }

    if (cashPaidAmount > 0) {
      const acct = resolveAccountFromMethod(data.paymentMethod);
      if (acct) {
        await recordCashBankEntry(
          {
            company: req.companyId,
            date: purDate,
            account: acct,
            direction: 'OUTFLOW',
            amount: cashPaidAmount,
            category: 'PURCHASE',
            referenceNo: purchaseNo,
            referenceId: created._id,
            description: `Purchase ${purchaseNo} — ${supplier.name}`,
            user: req.user,
          },
          session
        );
      }
    }

    return created;
  });

  res.status(201).json({ purchase });
});

const paySupplierBillSchema = z.object({
  amount: z.coerce.number().min(0.01),
  method: z.enum(['Bank Transfer', 'UPI', 'Cash', 'Cheque']).default('Bank Transfer'),
  reference: z.string().optional().default(''),
  date: z.string().optional(),
  notes: z.string().optional().default(''),
});

/**
 * POST /api/v1/purchases/:id/pay
 * Pay down balance due on a specific purchase bill.
 */
export const payPurchaseBill = asyncHandler(async (req, res) => {
  const data = paySupplierBillSchema.parse(req.body);
  const payDate = parseDateSafe(data.date);

  const { purchase, receiptNo } = await runInTransaction(async (session) => {
    const p = await Purchase.findOne({ _id: req.params.id, company: req.companyId }).session(session);
    if (!p) throw new AppError('Purchase not found', 404);
    if (p.status === 'Cancelled') throw new AppError('Cannot pay a cancelled purchase bill', 400);
    if (p.balanceDue <= 0) throw new AppError('Purchase bill is already settled', 400);

    const payAmt = round2(Math.min(data.amount, p.balanceDue));
    p.paidAmount = round2(p.paidAmount + payAmt);
    p.balanceDue = round2(
      Math.max(0, p.grandTotal - (p.debitNoteAdjusted || 0) - p.paidAmount)
    );
    p.status = p.balanceDue <= 0 ? 'Paid' : 'Partial';
    await p.save({ session });

    const rNo = await nextSequence(req.companyId, 'PAY', session, true);

    await PartyPayment.create(
      [
        {
          company: req.companyId,
          receiptNo: rNo,
          partyType: 'SUPPLIER',
          partyId: p.supplier,
          partyName: p.supplierName,
          date: payDate,
          amount: payAmt,
          method: data.method,
          reference: data.reference || p.purchaseNo,
          referenceType: 'Purchase',
          referenceId: p._id,
          notes: data.notes || `Payment for ${p.purchaseNo}`,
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
          amount: payAmt,
          category: 'SUPPLIER_PAYMENT',
          referenceNo: rNo,
          referenceId: p._id,
          description: `Supplier payment ${p.purchaseNo} — ${p.supplierName}`,
          user: req.user,
        },
        session
      );
    }

    return { purchase: p, receiptNo: rNo };
  });

  res.json({ purchase, receiptNo });
});

/**
 * POST /api/v1/purchases/:id/cancel
 * Void/cancel a purchase entry if stock is still available to deduct and no returns exist.
 */
export const cancelPurchase = asyncHandler(async (req, res) => {
  const purchase = await runInTransaction(async (session) => {
    const p = await Purchase.findOne({ _id: req.params.id, company: req.companyId }).session(session);
    if (!p) throw new AppError('Purchase not found', 404);
    if (p.status === 'Cancelled') throw new AppError('Purchase is already cancelled', 400);
    if ((p.items || []).some((i) => (i.returnedQty || 0) > 0) || (p.returnedTotal || 0) > 0) {
      throw new AppError('Cannot cancel a purchase that already has purchase returns', 400);
    }

    const origLedgers = await StockLedger.find({
      company: req.companyId,
      referenceType: 'Purchase',
      referenceId: p._id,
      type: 'PURCHASE',
    }).session(session);

    const productCache = new Map();
    for (let idx = 0; idx < (p.items || []).length; idx++) {
      const item = p.items[idx];
      if (!item.product) continue;
      const pid = item.product.toString();
      let product = productCache.get(pid);
      if (!product) {
        product = await Product.findOne({ _id: item.product, company: req.companyId }).session(session);
        if (product) productCache.set(pid, product);
      }
      if (!product) continue;
      if (product.currentStock < item.qty) {
        throw new AppError(
          `Cannot cancel ${p.purchaseNo}: ${product.name} only has ${product.currentStock} in stock (need ${item.qty} to reverse).`,
          400
        );
      }

      const matchingLedger = origLedgers.find(
        (l) => l.product?.toString() === pid && l.qtyChange === item.qty
      );
      const lineUnitCost = matchingLedger?.unitCost ?? item.purchasePrice;
      const oldQty = round2(product.currentStock);
      const newQty = round2(oldQty - item.qty);

      if (newQty > 0) {
        product.purchaseCost = round2(
          Math.max(0, (oldQty * Number(product.purchaseCost || 0) - item.qty * lineUnitCost) / newQty)
        );
      } else {
        const prevLedger = await StockLedger.findOne({
          company: req.companyId,
          product: product._id,
          type: { $in: ['PURCHASE', 'OPENING'] },
          referenceId: { $ne: p._id },
        })
          .sort({ createdAt: -1 })
          .session(session);
        product.purchaseCost = prevLedger ? round2(prevLedger.unitCost || 0) : 0;
      }

      const latestOtherPurchase = await StockLedger.findOne({
        company: req.companyId,
        product: product._id,
        type: { $in: ['PURCHASE', 'OPENING'] },
        referenceId: { $ne: p._id },
      })
        .sort({ createdAt: -1 })
        .session(session);
      if (latestOtherPurchase) {
        product.lastPurchaseCost = round2(latestOtherPurchase.unitCost || 0);
      }

      product.currentStock = newQty;
      await product.save({ session });
      await StockLedger.create(
        [
          {
            company: req.companyId,
            product: product._id,
            productName: product.name,
            tyreSize: product.tyreSize,
            type: 'PURCHASE_CANCEL',
            qtyChange: -item.qty,
            balanceAfter: product.currentStock,
            unitCost: lineUnitCost,
            referenceType: 'Purchase',
            referenceId: p._id,
            referenceNo: p.purchaseNo,
            reason: `Voided purchase ${p.purchaseNo}`,
            createdBy: req.user._id,
            createdByName: req.user.name,
          },
        ],
        { session }
      );
    }

    await CashBankEntry.deleteMany({ company: req.companyId, referenceId: p._id }).session(session);
    await PartyPayment.deleteMany({ company: req.companyId, referenceType: 'Purchase', referenceId: p._id }).session(session);

    let restoreAdvance = Number(p.advanceApplied || 0);
    const fifoPayments = await PartyPayment.find({
      company: req.companyId,
      partyType: 'SUPPLIER',
      'allocations.docId': p._id,
    }).session(session);
    for (const pm of fifoPayments) {
      for (const al of pm.allocations || []) {
        if (al.docId.toString() === p._id.toString()) {
          restoreAdvance = round2(restoreAdvance + Number(al.amount || 0));
        }
      }
      pm.allocations = (pm.allocations || []).filter(
        (al) => al.docId.toString() !== p._id.toString()
      );
      await pm.save({ session });
    }
    if (restoreAdvance > 0 && p.supplier) {
      await Supplier.findOneAndUpdate(
        { _id: p.supplier, company: req.companyId },
        { $inc: { advanceBalance: restoreAdvance } },
        { session }
      );
    }

    p.status = 'Cancelled';
    p.balanceDue = 0;
    p.paidAmount = 0;
    p.advanceApplied = 0;
    await p.save({ session });
    return p;
  });

  res.json({ purchase, cancelled: true });
});
