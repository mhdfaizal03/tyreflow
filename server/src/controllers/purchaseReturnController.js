import { z } from 'zod';
import { Purchase } from '../models/Purchase.js';
import { PurchaseReturn } from '../models/PurchaseReturn.js';
import { Product } from '../models/Product.js';
import { Supplier } from '../models/Supplier.js';
import { StockLedger } from '../models/StockLedger.js';
import { nextSequence } from '../utils/sequence.js';
import { round2 } from '../utils/gst.js';
import { recordCashBankEntry } from '../utils/cashBank.js';
import { AppError, asyncHandler } from '../middleware/errorHandler.js';
import { assertValidObjectId, parseDateSafe, runInTransaction } from '../utils/dbHelpers.js';

const createPurchaseReturnSchema = z.object({
  date: z.string().optional(),
  purchaseId: z.string().min(1, 'Original purchase bill is required'),
  reason: z.string().min(2, 'Return reason is required'),
  settlementMode: z
    .enum(['Adjust Against Payable', 'Issue Debit Note', 'Bank / Cash Refund'])
    .default('Adjust Against Payable'),
  refundAccount: z.enum(['CASH', 'BANK']).optional().default('BANK'),
  notes: z.string().optional().default(''),
  items: z
    .array(
      z.object({
        productId: z.string().min(1),
        returnQty: z.coerce.number().int().min(1),
        deductStock: z.coerce.boolean().default(true),
      })
    )
    .min(1, 'At least one return item is required'),
});

export const listPurchaseReturns = asyncHandler(async (req, res) => {
  const { q = '' } = req.query;
  const filter = { company: req.companyId };
  if (q && q.trim()) {
    const regex = new RegExp(q.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [{ returnNo: regex }, { purchaseNo: regex }, { supplierName: regex }];
  }
  const returns = await PurchaseReturn.find(filter).sort({ date: -1, createdAt: -1 }).limit(200).lean();
  res.json({ returns });
});

export const createPurchaseReturn = asyncHandler(async (req, res) => {
  const data = createPurchaseReturnSchema.parse(req.body);
  assertValidObjectId(data.purchaseId, 'purchaseId');
  for (const it of data.items) assertValidObjectId(it.productId, 'productId');
  const returnDate = parseDateSafe(data.date);

  const pr = await runInTransaction(async (session) => {
    const purchase = await Purchase.findOne({ _id: data.purchaseId, company: req.companyId }).session(session);
    if (!purchase) throw new AppError('Original purchase bill not found', 404);
    if (purchase.status === 'Cancelled') throw new AppError('Cannot return items from a cancelled purchase', 400);

    let taxableTotal = 0;
    let gstTotal = 0;
    let grandTotal = 0;
    const returnItems = [];

    for (const reqItem of data.items) {
      const matchingLines = purchase.items.filter((i) => i.product.toString() === reqItem.productId);
      if (matchingLines.length === 0) throw new AppError('Item does not belong to the selected purchase bill', 400);

      const totalMaxReturnable = matchingLines.reduce(
        (sum, i) => sum + Math.max(0, i.qty - Number(i.returnedQty || 0)),
        0
      );
      if (reqItem.returnQty > totalMaxReturnable) {
        throw new AppError(
          `Return qty (${reqItem.returnQty}) exceeds returnable qty (${totalMaxReturnable}) for ${matchingLines[0].name}`,
          400
        );
      }

      let remainingToReturn = reqItem.returnQty;
      for (const purItem of matchingLines) {
        if (remainingToReturn <= 0) break;
        const alreadyReturned = Number(purItem.returnedQty || 0);
        const maxReturnable = purItem.qty - alreadyReturned;
        if (maxReturnable <= 0) continue;

        const takeQty = Math.min(remainingToReturn, maxReturnable);
        remainingToReturn -= takeQty;

        const lineTotal = round2((purItem.lineTotal * takeQty) / purItem.qty);
        const lineTaxable = round2((purItem.taxableAmount * takeQty) / purItem.qty);
        const lineGst = round2(Math.max(0, lineTotal - lineTaxable));

        taxableTotal = round2(taxableTotal + lineTaxable);
        gstTotal = round2(gstTotal + lineGst);
        grandTotal = round2(grandTotal + lineTotal);

        purItem.returnedQty = alreadyReturned + takeQty;

        returnItems.push({
          product: purItem.product,
          name: purItem.name,
          brand: purItem.brand,
          tyreSize: purItem.tyreSize,
          purchasedQty: purItem.qty,
          returnQty: takeQty,
          purchasePrice: purItem.purchasePrice,
          gstRate: purItem.gstRate,
          deductStock: reqItem.deductStock,
          taxableAmount: lineTaxable,
          gstAmount: lineGst,
          lineTotal,
        });
      }
    }

    const returnNo = await nextSequence(req.companyId, 'PR', session, true);

    const [created] = await PurchaseReturn.create(
      [
        {
          company: req.companyId,
          returnNo,
          date: returnDate,
          originalPurchase: purchase._id,
          purchaseNo: purchase.purchaseNo,
          supplier: purchase.supplier,
          supplierName: purchase.supplierName,
          reason: data.reason,
          items: returnItems,
          settlementMode: data.settlementMode,
          taxableTotal,
          gstTotal,
          grandTotal,
          notes: data.notes,
          createdBy: req.user._id,
          createdByName: req.user.name,
        },
      ],
      { session }
    );

    const productCache = new Map();
    for (const rItem of returnItems) {
      if (rItem.deductStock) {
        const pid = rItem.product.toString();
        let product = productCache.get(pid);
        if (!product) {
          product = await Product.findOne({ _id: rItem.product, company: req.companyId }).session(session);
          if (product) productCache.set(pid, product);
        }
        if (product) {
          if (product.currentStock < rItem.returnQty) {
            throw new AppError(
              `Insufficient stock to return ${product.name} to supplier. Available: ${product.currentStock}`,
              400
            );
          }
          product.currentStock = round2(product.currentStock - rItem.returnQty);
          await product.save({ session });
          await StockLedger.create(
            [
              {
                company: req.companyId,
                product: product._id,
                productName: product.name,
                tyreSize: product.tyreSize,
                type: 'PURCHASE_RETURN',
                qtyChange: -rItem.returnQty,
                balanceAfter: product.currentStock,
                unitCost: product.purchaseCost,
                referenceType: 'PurchaseReturn',
                referenceId: created._id,
                referenceNo: returnNo,
                reason: `Returned to ${purchase.supplierName} (${data.reason})`,
                createdBy: req.user._id,
                createdByName: req.user.name,
              },
            ],
            { session }
          );
        }
      }
    }

    purchase.returnedTaxable = round2((purchase.returnedTaxable || 0) + taxableTotal);
    purchase.returnedTotal = round2((purchase.returnedTotal || 0) + grandTotal);

    if (data.settlementMode === 'Adjust Against Payable' || data.settlementMode === 'Issue Debit Note') {
      const reduced = round2(Math.min(purchase.balanceDue, grandTotal));
      const excessDebit = round2(Math.max(0, grandTotal - reduced));
      purchase.debitNoteAdjusted = round2((purchase.debitNoteAdjusted || 0) + reduced);
      purchase.balanceDue = round2(
        Math.max(0, purchase.grandTotal - purchase.debitNoteAdjusted - purchase.paidAmount)
      );
      if (purchase.balanceDue <= 0) purchase.status = 'Paid';
      if (excessDebit > 0 && purchase.supplier) {
        await Supplier.findOneAndUpdate(
          { _id: purchase.supplier, company: req.companyId },
          { $inc: { advanceBalance: excessDebit } },
          { session }
        );
      }
    } else if (data.settlementMode === 'Bank / Cash Refund') {
      await recordCashBankEntry(
        {
          company: req.companyId,
          date: returnDate,
          account: data.refundAccount || 'BANK',
          direction: 'INFLOW',
          amount: grandTotal,
          category: 'PURCHASE_RETURN',
          referenceNo: returnNo,
          referenceId: created._id,
          description: `Supplier refund ${returnNo} for ${purchase.purchaseNo}`,
          user: req.user,
        },
        session
      );
    }

    await purchase.save({ session });
    return created;
  });

  res.status(201).json({ purchaseReturn: pr });
});
