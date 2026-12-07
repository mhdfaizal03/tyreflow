import { z } from 'zod';
import { Product } from '../models/Product.js';
import { StockLedger } from '../models/StockLedger.js';
import { AppError, asyncHandler } from '../middleware/errorHandler.js';
import { hasPermission } from '../middleware/auth.js';
import { runInTransaction } from '../utils/dbHelpers.js';
import { destroyCloudinaryImage } from '../utils/cloudinary.js';

function formatProductForUser(doc, user) {
  const obj = doc.toObject ? doc.toObject() : { ...doc };
  if (!hasPermission(user, 'viewPurchaseCost')) {
    delete obj.purchaseCost;
    delete obj.lastPurchaseCost;
  }
  return obj;
}

const productSchema = z.object({
  name: z.string().min(1, 'Product name is required'),
  brand: z.string().min(1, 'Brand is required'),
  model: z.string().optional().default(''),
  category: z.string().optional().default('Car Radial'),
  vehicleType: z.string().optional().default('Passenger Car'),
  tubeType: z.string().optional().default('Tubeless (TL)'),
  width: z.coerce.number().min(0).optional().default(0),
  aspectRatio: z.coerce.number().min(0).optional().default(0),
  rim: z.coerce.number().min(0).optional().default(0),
  tyreSize: z.string().optional().default(''),
  loadIndex: z.string().optional().default(''),
  speedRating: z.string().optional().default(''),
  sku: z.string().trim().min(1, 'SKU is required'),
  barcode: z.string().optional().default(''),
  hsnCode: z.string().optional().default('4011'),
  gstRate: z.coerce.number().min(0).max(28).optional().default(28),
  purchaseCost: z.coerce.number().min(0).optional().default(0),
  sellingPrice: z.coerce.number().min(0, 'Selling price must be >= 0'),
  minStockQty: z.coerce.number().int().min(0).optional().default(4),
  openingStock: z.coerce.number().int().min(0).optional().default(0),
  warrantyMonths: z.coerce.number().min(0).optional().default(60),
  rackLocation: z.string().optional().default(''),
  imageUrl: z.string().trim().optional().default(''),
  imagePublicId: z.string().trim().optional().default(''),
  isService: z.coerce.boolean().optional().default(false),
  active: z.coerce.boolean().optional().default(true),
});

function computeTyreSize(data) {
  if (data.tyreSize && data.tyreSize.trim()) return data.tyreSize.trim();
  if (data.width > 0 && data.aspectRatio > 0 && data.rim > 0) {
    return `${data.width}/${data.aspectRatio} R${data.rim}`;
  }
  return '';
}

export const listProducts = asyncHandler(async (req, res) => {
  const { q = '', brand = '', category = '', lowStock = '', active = '' } = req.query;
  const filter = { company: req.companyId };
  if (brand && brand !== 'ALL') filter.brand = brand;
  if (category && category !== 'ALL') filter.category = category;
  if (active === 'true') filter.active = true;
  if (active === 'false') filter.active = false;
  if (lowStock === 'true') {
    filter.isService = false;
    filter.$expr = { $lte: ['$currentStock', '$minStockQty'] };
  }
  if (q && q.trim()) {
    const regex = new RegExp(q.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [
      { name: regex },
      { brand: regex },
      { model: regex },
      { tyreSize: regex },
      { sku: regex },
      { barcode: regex },
    ];
  }

  const products = await Product.find(filter).sort({ createdAt: -1 }).lean();
  const canCost = hasPermission(req.user, 'viewPurchaseCost');
  const sanitized = products.map((p) => {
    if (!canCost) {
      const { purchaseCost, lastPurchaseCost, ...rest } = p;
      return rest;
    }
    return p;
  });
  res.json({ products: sanitized });
});

export const getProduct = asyncHandler(async (req, res) => {
  const product = await Product.findOne({ _id: req.params.id, company: req.companyId });
  if (!product) throw new AppError('Product not found', 404);
  res.json({ product: formatProductForUser(product, req.user) });
});

export const createProduct = asyncHandler(async (req, res) => {
  const data = productSchema.parse(req.body);
  const tyreSize = computeTyreSize(data);
  const initialStock = data.isService ? 0 : Number(data.openingStock || 0);

  const product = await runInTransaction(async (session) => {
    const [created] = await Product.create(
      [
        {
          ...data,
          company: req.companyId,
          sku: data.sku.trim().toUpperCase(),
          tyreSize,
          lastPurchaseCost: data.purchaseCost || 0,
          openingStock: initialStock,
          currentStock: initialStock,
        },
      ],
      { session }
    );

    if (!data.isService && initialStock > 0) {
      await StockLedger.create(
        [
          {
            company: req.companyId,
            product: created._id,
            productName: created.name,
            tyreSize: created.tyreSize,
            type: 'OPENING',
            qtyChange: initialStock,
            balanceAfter: initialStock,
            unitCost: created.purchaseCost,
            referenceType: 'Product',
            referenceId: created._id,
            referenceNo: created.sku,
            reason: 'Initial opening stock',
            createdBy: req.user._id,
            createdByName: req.user.name,
          },
        ],
        { session }
      );
    }
    return created;
  });

  res.status(201).json({ product: formatProductForUser(product, req.user) });
});

export const updateProduct = asyncHandler(async (req, res) => {
  const existing = await Product.findOne({ _id: req.params.id, company: req.companyId });
  if (!existing) throw new AppError('Product not found', 404);
  const prevImagePublicId = existing.imagePublicId || '';

  const partialSchema = productSchema.partial().omit({ openingStock: true });
  const data = partialSchema.parse(req.body);

  if (!hasPermission(req.user, 'viewPurchaseCost')) {
    delete data.purchaseCost;
  }

  Object.assign(existing, data);
  if (data.sku) existing.sku = data.sku.trim().toUpperCase();
  if (data.width !== undefined || data.aspectRatio !== undefined || data.rim !== undefined || data.tyreSize !== undefined) {
    existing.tyreSize = computeTyreSize({
      tyreSize: data.tyreSize ?? '',
      width: existing.width,
      aspectRatio: existing.aspectRatio,
      rim: existing.rim,
    });
  }

  await existing.save();
  if (prevImagePublicId && data.imagePublicId !== undefined && data.imagePublicId !== prevImagePublicId) {
    await destroyCloudinaryImage(prevImagePublicId);
  }
  res.json({ product: formatProductForUser(existing, req.user) });
});

export const deleteProduct = asyncHandler(async (req, res) => {
  const existing = await Product.findOne({ _id: req.params.id, company: req.companyId });
  if (!existing) throw new AppError('Product not found', 404);

  const ledgerCount = await StockLedger.countDocuments({
    company: req.companyId,
    product: existing._id,
    type: { $ne: 'OPENING' },
  });
  if (ledgerCount > 0) {
    existing.active = false;
    await existing.save();
    return res.json({
      message: 'Product has transaction history so it was archived (set inactive).',
      archived: true,
    });
  }

  const prevImagePublicId = existing.imagePublicId || '';
  await StockLedger.deleteMany({ company: req.companyId, product: existing._id });
  await existing.deleteOne();
  if (prevImagePublicId) {
    await destroyCloudinaryImage(prevImagePublicId);
  }
  res.json({ message: 'Product deleted', deleted: true });
});
