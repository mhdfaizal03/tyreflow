import mongoose from 'mongoose';

const purchaseItemSchema = new mongoose.Schema(
  {
    product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
    name: { type: String, required: true },
    brand: { type: String, default: '' },
    tyreSize: { type: String, default: '' },
    qty: { type: Number, required: true, min: 1 },
    returnedQty: { type: Number, default: 0, min: 0 },
    unit: { type: String, default: 'Piece' },
    purchasePrice: { type: Number, required: true, min: 0 },
    discount: { type: Number, default: 0, min: 0 },
    gstRate: { type: Number, default: 28, min: 0 },
    taxableAmount: { type: Number, default: 0 },
    cgst: { type: Number, default: 0 },
    sgst: { type: Number, default: 0 },
    igst: { type: Number, default: 0 },
    gstAmount: { type: Number, default: 0 },
    lineTotal: { type: Number, required: true },
  },
  { _id: false }
);

const purchaseSchema = new mongoose.Schema(
  {
    company: { type: mongoose.Schema.Types.ObjectId, ref: 'BusinessProfile', required: true, index: true },
    purchaseNo: { type: String, required: true },
    supplierInvoiceNo: { type: String, trim: true, default: '' },
    date: { type: Date, required: true, default: Date.now, index: true },
    dueDate: { type: Date, default: null },
    supplier: { type: mongoose.Schema.Types.ObjectId, ref: 'Supplier', required: true, index: true },
    supplierName: { type: String, required: true },
    supplierState: { type: String, default: '' },
    taxMode: { type: String, enum: ['EXCLUSIVE', 'INCLUSIVE'], default: 'EXCLUSIVE' },
    taxType: { type: String, enum: ['CGST_SGST', 'IGST'], default: 'CGST_SGST' },
    items: { type: [purchaseItemSchema], required: true },
    subtotal: { type: Number, required: true },
    totalDiscount: { type: Number, default: 0 },
    taxableTotal: { type: Number, required: true },
    cgstTotal: { type: Number, default: 0 },
    sgstTotal: { type: Number, default: 0 },
    igstTotal: { type: Number, default: 0 },
    gstTotal: { type: Number, default: 0 },
    freightCost: { type: Number, default: 0, min: 0 },
    grandTotal: { type: Number, required: true },
    paymentMethod: {
      type: String,
      enum: ['Bank Transfer', 'UPI', 'Cash', 'Cheque', 'Credit'],
      default: 'Bank Transfer',
    },
    paymentReference: { type: String, default: '' },
    paidAmount: { type: Number, default: 0, min: 0 },
    advanceApplied: { type: Number, default: 0, min: 0 },
    balanceDue: { type: Number, default: 0, min: 0 },
    returnedTaxable: { type: Number, default: 0 },
    returnedTotal: { type: Number, default: 0 },
    debitNoteAdjusted: { type: Number, default: 0, min: 0 },
    status: {
      type: String,
      enum: ['Paid', 'Partial', 'Unpaid', 'Cancelled'],
      default: 'Unpaid',
    },
    notes: { type: String, default: '' },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    createdByName: { type: String, default: '' },
  },
  { timestamps: true }
);

purchaseSchema.index({ company: 1, purchaseNo: 1 }, { unique: true });

export const Purchase = mongoose.models.Purchase || mongoose.model('Purchase', purchaseSchema);
