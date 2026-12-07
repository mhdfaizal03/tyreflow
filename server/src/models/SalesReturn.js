import mongoose from 'mongoose';

const salesReturnItemSchema = new mongoose.Schema(
  {
    product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
    name: { type: String, required: true },
    brand: { type: String, default: '' },
    tyreSize: { type: String, default: '' },
    soldQty: { type: Number, required: true },
    returnQty: { type: Number, required: true, min: 1 },
    unitPrice: { type: Number, required: true },
    gstRate: { type: Number, default: 28 },
    restock: { type: Boolean, default: true },
    taxableAmount: { type: Number, default: 0 },
    gstAmount: { type: Number, default: 0 },
    lineTotal: { type: Number, required: true },
  },
  { _id: false }
);

const salesReturnSchema = new mongoose.Schema(
  {
    company: { type: mongoose.Schema.Types.ObjectId, ref: 'BusinessProfile', required: true, index: true },
    returnNo: { type: String, required: true },
    date: { type: Date, required: true, default: Date.now, index: true },
    originalSale: { type: mongoose.Schema.Types.ObjectId, ref: 'Sale', required: true, index: true },
    invoiceNo: { type: String, required: true },
    customer: { type: mongoose.Schema.Types.ObjectId, ref: 'Customer', default: null },
    customerName: { type: String, required: true },
    vehicleRegNo: { type: String, default: '' },
    reason: { type: String, required: true },
    items: { type: [salesReturnItemSchema], required: true },
    refundMode: {
      type: String,
      enum: ['UPI / Bank Refund', 'Cash Refund', 'Adjust Against Customer Credit', 'Issue Credit Note'],
      default: 'Cash Refund',
    },
    refundReference: { type: String, default: '' },
    taxableTotal: { type: Number, default: 0 },
    gstTotal: { type: Number, default: 0 },
    grandTotal: { type: Number, required: true },
    costTotal: { type: Number, default: 0 },
    notes: { type: String, default: '' },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    createdByName: { type: String, default: '' },
  },
  { timestamps: true }
);

salesReturnSchema.index({ company: 1, returnNo: 1 }, { unique: true });

export const SalesReturn = mongoose.models.SalesReturn || mongoose.model('SalesReturn', salesReturnSchema);
