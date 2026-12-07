import mongoose from 'mongoose';

const stockLedgerSchema = new mongoose.Schema(
  {
    company: { type: mongoose.Schema.Types.ObjectId, ref: 'BusinessProfile', required: true, index: true },
    product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true, index: true },
    productName: { type: String, required: true },
    tyreSize: { type: String, default: '' },
    type: {
      type: String,
      enum: ['OPENING', 'PURCHASE', 'SALE', 'SALES_RETURN', 'PURCHASE_RETURN', 'ADJUSTMENT', 'SALE_CANCEL', 'PURCHASE_CANCEL'],
      required: true,
    },
    qtyChange: { type: Number, required: true },
    balanceAfter: { type: Number, required: true },
    unitCost: { type: Number, default: 0 },
    referenceType: { type: String, default: '' },
    referenceId: { type: mongoose.Schema.Types.ObjectId },
    referenceNo: { type: String, default: '' },
    reason: { type: String, default: '' },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    createdByName: { type: String, default: '' },
  },
  { timestamps: true }
);

stockLedgerSchema.index({ createdAt: -1 });

export const StockLedger = mongoose.models.StockLedger || mongoose.model('StockLedger', stockLedgerSchema);
