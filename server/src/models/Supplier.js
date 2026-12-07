import mongoose from 'mongoose';

const supplierSchema = new mongoose.Schema(
  {
    company: { type: mongoose.Schema.Types.ObjectId, ref: 'BusinessProfile', required: true, index: true },
    name: { type: String, required: true, trim: true },
    contactPerson: { type: String, trim: true, default: '' },
    mobile: { type: String, required: true, trim: true, index: true },
    email: { type: String, trim: true, default: '' },
    category: {
      type: String,
      enum: ['OEM Depot', 'Distributor', 'Wholesaler', 'Service / Other'],
      default: 'Distributor',
    },
    gstin: { type: String, trim: true, uppercase: true, default: '' },
    state: { type: String, trim: true, default: '' },
    address: { type: String, trim: true, default: '' },
    creditPeriodDays: { type: Number, default: 30, min: 0 },
    openingBalance: { type: Number, default: 0, min: 0 },
    openingBalancePaid: { type: Number, default: 0, min: 0 },
    advanceBalance: { type: Number, default: 0, min: 0 },
    notes: { type: String, trim: true, default: '' },
    active: { type: Boolean, default: true },
  },
  { timestamps: true }
);

supplierSchema.index({ name: 'text', mobile: 'text', gstin: 'text' });

export const Supplier = mongoose.models.Supplier || mongoose.model('Supplier', supplierSchema);
