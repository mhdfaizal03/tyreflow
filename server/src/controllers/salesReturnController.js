import { z } from 'zod';
import { Sale } from '../models/Sale.js';
import { SalesReturn } from '../models/SalesReturn.js';
import { Product } from '../models/Product.js';
import { Customer } from '../models/Customer.js';
import { StockLedger } from '../models/StockLedger.js';
import { nextSequence } from '../utils/sequence.js';
import { round2 } from '../utils/gst.js';
import { recordCashBankEntry, resolveAccountFromMethod } from '../utils/cashBank.js';
import { AppError, asyncHandler } from '../middleware/errorHandler.js';
import { assertValidObjectId, parseDateSafe, runInTransaction } from '../utils/dbHelpers.js';

const createSalesReturnSchema = z.object({
  date: z.string().optional(),
  saleId: z.string().min(1, 'Original invoice is required'),
  reason: z.string().min(2, 'Return reason is required'),
  refundMode: z
    .enum(['UPI / Bank Refund', 'Cash Refund', 'Adjust Against Customer Credit', 'Issue Credit Note'])
    .default('Cash Refund'),
  refundReference: z.string().optional().default(''),
  notes: z.string().optional().default(''),
  items: z
    .array(
      z.object({
        productId: z.string().min(1),
        returnQty: z.coerce.number().int().min(1),
        restock: z.coerce.boolean().default(true),
      })
    )
    .min(1, 'At least one item to return is required'),
});

export const listSalesReturns = asyncHandler(async (req, res) => {
  const { q = '' } = req.query;
  const filter = { company: req.companyId };
  if (q && q.trim()) {
    const regex = new RegExp(q.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [{ returnNo: regex }, { invoiceNo: regex }, { customerName: regex }];
  }
  const returns = await SalesReturn.find(filter).sort({ date: -1, createdAt: -1 }).limit(200).lean();
  res.json({ returns });
});

export const createSalesReturn = asyncHandler(async (req, res) => {
  const data = createSalesReturnSchema.parse(req.body);
  assertValidObjectId(data.saleId, 'saleId');
  for (const it of data.items) assertValidObjectId(it.productId, 'productId');
  const returnDate = parseDateSafe(data.date);

  const sr = await runInTransaction(async (session) => {
    const sale = await Sale.findOne({ _id: data.saleId, company: req.companyId }).session(session);
    if (!sale) throw new AppError('Original invoice not found', 404);
    if (sale.status === 'Cancelled') throw new AppError('Cannot return items from a cancelled invoice', 400);

    let taxableTotal = 0;
    let gstTotal = 0;
    let grandTotal = 0;
    let costTotal = 0;
    const returnItems = [];

    for (const reqItem of data.items) {
      const matchingLines = sale.items.filter((i) => i.product.toString() === reqItem.productId);
      if (matchingLines.length === 0) {
        throw new AppError('Item does not belong to the selected invoice', 400);
      }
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
      for (const saleItem of matchingLines) {
        if (remainingToReturn <= 0) break;
        const alreadyReturned = Number(saleItem.returnedQty || 0);
        const maxReturnable = saleItem.qty - alreadyReturned;
        if (maxReturnable <= 0) continue;

        const takeQty = Math.min(remainingToReturn, maxReturnable);
        remainingToReturn -= takeQty;

        const lineTotal = round2((saleItem.lineTotal * takeQty) / saleItem.qty);
        const lineTaxable = round2((saleItem.taxableAmount * takeQty) / saleItem.qty);
        const lineGst = round2(Math.max(0, lineTotal - lineTaxable));
        const perUnitEffective = round2(lineTotal / takeQty);

        taxableTotal = round2(taxableTotal + lineTaxable);
        gstTotal = round2(gstTotal + lineGst);
        grandTotal = round2(grandTotal + lineTotal);
        if (reqItem.restock) {
          costTotal = round2(costTotal + Number(saleItem.costAtSale || 0) * takeQty);
        }

        saleItem.returnedQty = alreadyReturned + takeQty;

        returnItems.push({
          product: saleItem.product,
          name: saleItem.name,
          brand: saleItem.brand,
          tyreSize: saleItem.tyreSize,
          soldQty: saleItem.qty,
          returnQty: takeQty,
          unitPrice: perUnitEffective,
          gstRate: saleItem.gstRate,
          restock: reqItem.restock,
          taxableAmount: lineTaxable,
          gstAmount: lineGst,
          lineTotal,
        });
      }
    }

    const returnNo = await nextSequence(req.companyId, 'SR', session, true);

    const [created] = await SalesReturn.create(
      [
        {
          company: req.companyId,
          returnNo,
          date: returnDate,
          originalSale: sale._id,
          invoiceNo: sale.invoiceNo,
          customer: sale.customer,
          customerName: sale.customerName,
          vehicleRegNo: sale.vehicleRegNo,
          reason: data.reason,
          items: returnItems,
          refundMode: data.refundMode,
          refundReference: data.refundReference,
          taxableTotal,
          gstTotal,
          grandTotal,
          costTotal,
          notes: data.notes,
          createdBy: req.user._id,
          createdByName: req.user.name,
        },
      ],
      { session }
    );

    const productCache = new Map();
    for (const rItem of returnItems) {
      if (rItem.restock) {
        const pid = rItem.product.toString();
        let product = productCache.get(pid);
        if (!product) {
          product = await Product.findOne({ _id: rItem.product, company: req.companyId }).session(session);
          if (product) productCache.set(pid, product);
        }
        if (product && !product.isService) {
          product.currentStock = round2(product.currentStock + rItem.returnQty);
          await product.save({ session });
          await StockLedger.create(
            [
              {
                company: req.companyId,
                product: product._id,
                productName: product.name,
                tyreSize: product.tyreSize,
                type: 'SALES_RETURN',
                qtyChange: rItem.returnQty,
                balanceAfter: product.currentStock,
                unitCost: product.purchaseCost,
                referenceType: 'SalesReturn',
                referenceId: created._id,
                referenceNo: returnNo,
                reason: `Return from ${sale.invoiceNo} (${data.reason})`,
                createdBy: req.user._id,
                createdByName: req.user.name,
              },
            ],
            { session }
          );
        }
      }
    }

    sale.returnedTaxable = round2((sale.returnedTaxable || 0) + taxableTotal);
    sale.returnedTotal = round2((sale.returnedTotal || 0) + grandTotal);
    sale.returnedCost = round2((sale.returnedCost || 0) + costTotal);

    if (data.refundMode === 'Adjust Against Customer Credit' || data.refundMode === 'Issue Credit Note') {
      const creditReduced = round2(Math.min(sale.balanceDue, grandTotal));
      const excessCredit = round2(Math.max(0, grandTotal - creditReduced));
      sale.creditNoteAdjusted = round2((sale.creditNoteAdjusted || 0) + creditReduced);
      sale.balanceDue = round2(
        Math.max(0, sale.grandTotal - sale.creditNoteAdjusted - sale.paidAmount)
      );
      if (sale.balanceDue <= 0) sale.status = 'Paid';
      if (excessCredit > 0 && sale.customer) {
        await Customer.findOneAndUpdate(
          { _id: sale.customer, company: req.companyId },
          { $inc: { advanceBalance: excessCredit } },
          { session }
        );
      }
    } else {
      const acct = resolveAccountFromMethod(data.refundMode);
      if (acct) {
        await recordCashBankEntry(
          {
            company: req.companyId,
            date: returnDate,
            account: acct,
            direction: 'OUTFLOW',
            amount: grandTotal,
            category: 'SALES_RETURN',
            referenceNo: returnNo,
            referenceId: created._id,
            description: `Sales return ${returnNo} for ${sale.invoiceNo}`,
            user: req.user,
          },
          session
        );
      }
    }

    await sale.save({ session });
    return created;
  });

  res.status(201).json({ salesReturn: sr });
});
