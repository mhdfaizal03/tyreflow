import mongoose from 'mongoose';

const saleItemSchema = new mongoose.Schema(
  {
    product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
    name: { type: String, required: true },
    brand: { type: String, default: '' },
    tyreSize: { type: String, default: '' },
    hsnCode: { type: String, default: '4011' },
    isService: { type: Boolean, default: false },
    qty: { type: Number, required: true, min: 1 },
    returnedQty: { type: Number, default: 0, min: 0 },
    costAtSale: { type: Number, default: 0 },
    unitPrice: { type: Number, required: true, min: 0 },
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

const splitPaymentSchema = new mongoose.Schema(
  {
    method: { type: String, enum: ['Cash', 'UPI', 'Card', 'Bank Transfer'], required: true },
    amount: { type: Number, required: true, min: 0 },
    reference: { type: String, default: '' },
  },
  { _id: false }
);

const saleSchema = new mongoose.Schema(
  {
    company: { type: mongoose.Schema.Types.ObjectId, ref: 'BusinessProfile', required: true, index: true },
    invoiceNo: { type: String, required: true },
    date: { type: Date, required: true, default: Date.now, index: true },
    customer: { type: mongoose.Schema.Types.ObjectId, ref: 'Customer', default: null, index: true },
    customerName: { type: String, required: true, trim: true },
    customerMobile: { type: String, trim: true, default: '' },
    customerGstin: { type: String, trim: true, uppercase: true, default: '' },
    customerState: { type: String, trim: true, default: '' },
    vehicleRegNo: { type: String, trim: true, uppercase: true, default: '' },
    taxMode: { type: String, enum: ['INCLUSIVE', 'EXCLUSIVE'], default: 'INCLUSIVE' },
    taxType: { type: String, enum: ['CGST_SGST', 'IGST'], default: 'CGST_SGST' },
    items: { type: [saleItemSchema], required: true },
    subtotal: { type: Number, required: true },
    totalDiscount: { type: Number, default: 0 },
    taxableTotal: { type: Number, required: true },
    cgstTotal: { type: Number, default: 0 },
    sgstTotal: { type: Number, default: 0 },
    igstTotal: { type: Number, default: 0 },
    gstTotal: { type: Number, default: 0 },
    roundOff: { type: Number, default: 0 },
    grandTotal: { type: Number, required: true },
    costTotal: { type: Number, default: 0 },
    grossMargin: { type: Number, default: 0 },
    returnedTaxable: { type: Number, default: 0 },
    returnedTotal: { type: Number, default: 0 },
    returnedCost: { type: Number, default: 0 },
    creditNoteAdjusted: { type: Number, default: 0, min: 0 },
    paymentMethod: {
      type: String,
      enum: ['Cash', 'UPI', 'Card', 'Bank Transfer', 'Credit', 'Split'],
      default: 'Cash',
    },
    splitPayments: { type: [splitPaymentSchema], default: [] },
    paidAmount: { type: Number, default: 0, min: 0 },
    advanceApplied: { type: Number, default: 0, min: 0 },
    balanceDue: { type: Number, default: 0, min: 0 },
    status: {
      type: String,
      enum: ['Paid', 'Partial', 'Credit', 'Cancelled'],
      default: 'Paid',
    },
    printFormat: { type: String, default: '80mm Thermal Receipt' },
    notes: { type: String, default: '' },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    createdByName: { type: String, default: '' },
  },
  { timestamps: true }
);

saleSchema.index({ company: 1, invoiceNo: 1 }, { unique: true });

export const Sale = mongoose.models.Sale || mongoose.model('Sale', saleSchema);
