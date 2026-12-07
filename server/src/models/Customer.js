import mongoose from 'mongoose';

const customerSchema = new mongoose.Schema(
  {
    company: { type: mongoose.Schema.Types.ObjectId, ref: 'BusinessProfile', required: true, index: true },
    name: { type: String, required: true, trim: true },
    mobile: { type: String, required: true, trim: true, index: true },
    email: { type: String, trim: true, default: '' },
    type: {
      type: String,
      enum: ['Retail', 'Fleet', 'Garage'],
      default: 'Retail',
    },
    gstin: { type: String, trim: true, uppercase: true, default: '' },
    state: { type: String, trim: true, default: '' },
    address: { type: String, trim: true, default: '' },
    vehicles: [
      {
        regNo: { type: String, trim: true, uppercase: true },
        model: { type: String, trim: true, default: '' },
      },
    ],
    creditLimit: { type: Number, default: 0, min: 0 },
    openingBalance: { type: Number, default: 0, min: 0 },
    openingBalancePaid: { type: Number, default: 0, min: 0 },
    advanceBalance: { type: Number, default: 0, min: 0 },
    notes: { type: String, trim: true, default: '' },
    active: { type: Boolean, default: true },
  },
  { timestamps: true }
);

customerSchema.index({ name: 'text', mobile: 'text', gstin: 'text' });

export const Customer = mongoose.models.Customer || mongoose.model('Customer', customerSchema);
