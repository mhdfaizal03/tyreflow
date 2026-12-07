import mongoose from 'mongoose';
import { z } from 'zod';
import { Product } from '../models/Product.js';
import { StockLedger } from '../models/StockLedger.js';
import { AppError, asyncHandler } from '../middleware/errorHandler.js';
import { hasPermission } from '../middleware/auth.js';
import { assertValidObjectId, parseQueryDateRange, runInTransaction } from '../utils/dbHelpers.js';

/**
 * GET /api/v1/stocks/current
 * Returns stock position (opening, in, out, current, valuation) per physical SKU.
 */
export const getCurrentStock = asyncHandler(async (req, res) => {
  const { q = '', brand = '', status = 'ALL' } = req.query;
  const companyObjectId = new mongoose.Types.ObjectId(req.companyId);
  const filter = { company: req.companyId, isService: false, active: true };
  if (brand && brand !== 'ALL') filter.brand = brand;
  if (q && q.trim()) {
    const regex = new RegExp(q.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [{ name: regex }, { brand: regex }, { tyreSize: regex }, { sku: regex }];
  }

  const [products, movementAgg] = await Promise.all([
    Product.find(filter).sort({ brand: 1, name: 1 }).lean(),
    StockLedger.aggregate([
      { $match: { company: companyObjectId } },
      {
        $group: {
          _id: '$product',
          stockIn: {
            $sum: {
              $cond: [{ $and: [{ $ne: ['$type', 'OPENING'] }, { $gt: ['$qtyChange', 0] }] }, '$qtyChange', 0],
            },
          },
          stockOut: {
            $sum: {
              $cond: [{ $lt: ['$qtyChange', 0] }, { $abs: '$qtyChange' }, 0],
            },
          },
        },
      },
    ]),
  ]);

  const movMap = new Map(movementAgg.filter((m) => m._id).map((m) => [m._id.toString(), m]));
  const canCost = hasPermission(req.user, 'viewPurchaseCost');

  let rows = products.map((p) => {
    const mov = movMap.get(p._id.toString()) || { stockIn: 0, stockOut: 0 };
    const stockStatus =
      p.currentStock <= 0
        ? 'Out of Stock'
        : p.currentStock <= p.minStockQty
        ? 'Low Stock'
        : 'In Stock';

    const row = {
      _id: p._id,
      name: p.name,
      brand: p.brand,
      model: p.model,
      tyreSize: p.tyreSize,
      sku: p.sku,
      imageUrl: p.imageUrl || '',
      rackLocation: p.rackLocation,
      openingStock: p.openingStock || 0,
      stockIn: mov.stockIn,
      stockOut: mov.stockOut,
      currentStock: p.currentStock,
      minStockQty: p.minStockQty,
      sellingPrice: p.sellingPrice,
      status: stockStatus,
    };
    if (canCost) {
      row.purchaseCost = p.purchaseCost;
      row.stockValue = Math.round(p.currentStock * p.purchaseCost * 100) / 100;
    }
    return row;
  });

  if (status && status !== 'ALL') {
    rows = rows.filter((r) => r.status === status);
  }

  const summary = {
    totalSkus: rows.length,
    totalUnits: rows.reduce((s, r) => s + r.currentStock, 0),
    lowStockCount: rows.filter((r) => r.status === 'Low Stock' || r.status === 'Out of Stock').length,
    totalStockValue: canCost ? rows.reduce((s, r) => s + (r.stockValue || 0), 0) : null,
  };

  res.json({ rows, summary });
});

/**
 * GET /api/v1/stocks/history
 * Paginated stock ledger history filterable by product, type, date range, or search.
 */
export const getStockHistory = asyncHandler(async (req, res) => {
  const { productId = '', type = 'ALL', q = '', from = '', to = '', limit = 150 } = req.query;
  const filter = { company: req.companyId };
  if (productId) {
    assertValidObjectId(productId, 'productId');
    filter.product = productId;
  }
  if (type && type !== 'ALL') filter.type = type;
  const dateRange = parseQueryDateRange(from, to);
  if (dateRange) filter.createdAt = dateRange;
  if (q && q.trim()) {
    const regex = new RegExp(q.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [{ productName: regex }, { tyreSize: regex }, { referenceNo: regex }, { reason: regex }];
  }

  const entries = await StockLedger.find(filter)
    .sort({ createdAt: -1 })
    .limit(Math.max(1, Math.min(Number(limit) || 150, 500)))
    .lean();

  const canCost = hasPermission(req.user, 'viewPurchaseCost');
  const sanitized = canCost
    ? entries
    : entries.map(({ unitCost, ...rest }) => rest);

  res.json({ entries: sanitized });
});

const adjustmentSchema = z.object({
  productId: z.string().min(1),
  mode: z.enum(['ADD', 'SUBTRACT', 'SET']),
  qty: z.coerce.number().int().min(0, 'Quantity must be a whole number >= 0'),
  reason: z.string().trim().min(2, 'Adjustment reason is required'),
});

/**
 * POST /api/v1/stocks/adjust
 * Adjust physical stock safely inside a transaction and log StockLedger.
 */
export const adjustStock = asyncHandler(async (req, res) => {
  const { productId, mode, qty, reason } = adjustmentSchema.parse(req.body);
  assertValidObjectId(productId, 'productId');

  const { product, ledger } = await runInTransaction(async (session) => {
    const prod = await Product.findOne({ _id: productId, company: req.companyId }).session(session);
    if (!prod) throw new AppError('Product not found', 404);
    if (prod.isService) throw new AppError('Cannot adjust stock for a service item', 400);

    const currStock = Number(prod.currentStock || 0);
    let newStock = currStock;
    if (mode === 'ADD') newStock = currStock + qty;
    if (mode === 'SUBTRACT') newStock = currStock - qty;
    if (mode === 'SET') newStock = qty;

    if (newStock < 0) {
      throw new AppError(`Insufficient stock. Current stock is ${currStock}`, 400);
    }

    const qtyChange = newStock - currStock;
    if (qtyChange === 0) {
      throw new AppError('New quantity matches current stock; no adjustment needed', 400);
    }

    prod.currentStock = newStock;
    await prod.save({ session });

    const [entry] = await StockLedger.create(
      [
        {
          company: req.companyId,
          product: prod._id,
          productName: prod.name,
          tyreSize: prod.tyreSize,
          type: 'ADJUSTMENT',
          qtyChange,
          balanceAfter: newStock,
          unitCost: prod.purchaseCost,
          referenceType: 'ManualAdjustment',
          referenceNo: `ADJ-${Date.now().toString().slice(-6)}`,
          reason: reason.trim(),
          createdBy: req.user._id,
          createdByName: req.user.name,
        },
      ],
      { session }
    );
    return { product: prod, ledger: entry };
  });

  const canCost = hasPermission(req.user, 'viewPurchaseCost');
  const prodOut = product.toObject();
  const ledgerOut = ledger.toObject();
  if (!canCost) {
    delete prodOut.purchaseCost;
    delete prodOut.lastPurchaseCost;
    delete ledgerOut.unitCost;
  }
  res.status(201).json({ product: prodOut, ledger: ledgerOut });
});

/**
 * GET /api/v1/stocks/audit
 * Reconciles Product.currentStock against SUM(StockLedger.qtyChange) across all physical SKUs.
 */
export const auditStockLedger = asyncHandler(async (req, res) => {
  const companyObjectId = new mongoose.Types.ObjectId(req.companyId);
  const [products, ledgerAgg] = await Promise.all([
    Product.find({ company: req.companyId, isService: false, active: true })
      .select('name sku tyreSize currentStock')
      .lean(),
    StockLedger.aggregate([
      { $match: { company: companyObjectId } },
      { $group: { _id: '$product', ledgerSum: { $sum: '$qtyChange' }, entries: { $sum: 1 } } },
    ]),
  ]);

  const sumMap = new Map(ledgerAgg.filter((l) => l._id).map((l) => [l._id.toString(), l]));
  const mismatches = [];

  for (const p of products) {
    const rec = sumMap.get(p._id.toString());
    const ledgerSum = rec ? rec.ledgerSum : 0;
    if (Math.abs((p.currentStock || 0) - ledgerSum) > 0.001) {
      mismatches.push({
        productId: p._id,
        name: p.name,
        sku: p.sku,
        tyreSize: p.tyreSize,
        currentStock: p.currentStock,
        ledgerSum,
        difference: (p.currentStock || 0) - ledgerSum,
      });
    }
  }

  res.json({
    verified: mismatches.length === 0,
    totalChecked: products.length,
    mismatchCount: mismatches.length,
    mismatches,
  });
});
