import mongoose from 'mongoose';

const productSchema = new mongoose.Schema(
  {
    company: { type: mongoose.Schema.Types.ObjectId, ref: 'BusinessProfile', required: true, index: true },
    name: { type: String, required: true, trim: true },
    brand: { type: String, required: true, trim: true },
    model: { type: String, trim: true, default: '' },
    category: {
      type: String,
      enum: ['Car Radial', 'SUV / 4x4', 'Two-Wheeler', 'Commercial / LCV', 'Truck / Bus', 'Tube & Flap', 'Service'],
      default: 'Car Radial',
    },
    vehicleType: { type: String, trim: true, default: 'Passenger Car' },
    tubeType: {
      type: String,
      enum: ['Tubeless (TL)', 'Tube Type (TT)', 'N/A'],
      default: 'Tubeless (TL)',
    },
    width: { type: Number, default: 0 },
    aspectRatio: { type: Number, default: 0 },
    rim: { type: Number, default: 0 },
    tyreSize: { type: String, trim: true, default: '' },
    loadIndex: { type: String, trim: true, default: '' },
    speedRating: { type: String, trim: true, uppercase: true, default: '' },
    sku: { type: String, required: true, trim: true, uppercase: true },
    barcode: { type: String, trim: true, index: true, default: '' },
    hsnCode: { type: String, trim: true, default: '4011' },
    gstRate: { type: Number, default: 28, min: 0, max: 28 },
    purchaseCost: { type: Number, default: 0, min: 0 },
    lastPurchaseCost: { type: Number, default: 0, min: 0 },
    sellingPrice: { type: Number, required: true, min: 0 },
    minStockQty: { type: Number, default: 4, min: 0 },
    openingStock: { type: Number, default: 0, min: 0 },
    currentStock: { type: Number, default: 0, min: 0 },
    warrantyMonths: { type: Number, default: 60, min: 0 },
    rackLocation: { type: String, trim: true, default: '' },
    imageUrl: { type: String, trim: true, default: '' },
    imagePublicId: { type: String, trim: true, default: '' },
    isService: { type: Boolean, default: false },
    active: { type: Boolean, default: true },
  },
  { timestamps: true }
);

productSchema.index({ company: 1, sku: 1 }, { unique: true });
productSchema.index({ name: 'text', brand: 'text', tyreSize: 'text', sku: 'text', barcode: 'text' });

export const Product = mongoose.models.Product || mongoose.model('Product', productSchema);
