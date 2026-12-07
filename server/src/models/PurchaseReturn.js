import mongoose from 'mongoose';

const purchaseReturnItemSchema = new mongoose.Schema(
  {
    product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
    name: { type: String, required: true },
    brand: { type: String, default: '' },
    tyreSize: { type: String, default: '' },
    purchasedQty: { type: Number, required: true },
    returnQty: { type: Number, required: true, min: 1 },
    purchasePrice: { type: Number, required: true },
    gstRate: { type: Number, default: 28 },
    deductStock: { type: Boolean, default: true },
    taxableAmount: { type: Number, default: 0 },
    gstAmount: { type: Number, default: 0 },
    lineTotal: { type: Number, required: true },
  },
  { _id: false }
);

const purchaseReturnSchema = new mongoose.Schema(
  {
    company: { type: mongoose.Schema.Types.ObjectId, ref: 'BusinessProfile', required: true, index: true },
    returnNo: { type: String, required: true },
    date: { type: Date, required: true, default: Date.now, index: true },
    originalPurchase: { type: mongoose.Schema.Types.ObjectId, ref: 'Purchase', required: true, index: true },
    purchaseNo: { type: String, required: true },
    supplier: { type: mongoose.Schema.Types.ObjectId, ref: 'Supplier', required: true },
    supplierName: { type: String, required: true },
    reason: { type: String, required: true },
    items: { type: [purchaseReturnItemSchema], required: true },
    settlementMode: {
      type: String,
      enum: ['Adjust Against Payable', 'Issue Debit Note', 'Bank / Cash Refund'],
      default: 'Adjust Against Payable',
    },
    taxableTotal: { type: Number, default: 0 },
    gstTotal: { type: Number, default: 0 },
    grandTotal: { type: Number, required: true },
    notes: { type: String, default: '' },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    createdByName: { type: String, default: '' },
  },
  { timestamps: true }
);

purchaseReturnSchema.index({ company: 1, returnNo: 1 }, { unique: true });

export const PurchaseReturn =
  mongoose.models.PurchaseReturn || mongoose.model('PurchaseReturn', purchaseReturnSchema);
