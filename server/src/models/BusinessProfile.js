import mongoose from 'mongoose';

const businessProfileSchema = new mongoose.Schema(
  {
    shopName: { type: String, required: true, trim: true, default: 'My Tyre Shop' },
    legalName: { type: String, trim: true, default: '' },
    gstin: { type: String, trim: true, uppercase: true, default: '' },
    state: { type: String, trim: true, default: 'Maharashtra' },
    stateCode: { type: String, trim: true, default: '27' },
    phone: { type: String, trim: true, default: '' },
    email: { type: String, trim: true, default: '' },
    address: { type: String, trim: true, default: '' },
    city: { type: String, trim: true, default: '' },
    pincode: { type: String, trim: true, default: '' },
    openingCashBalance: { type: Number, default: 0, min: 0 },
    openingBankBalance: { type: Number, default: 0, min: 0 },
    bankAccountName: { type: String, trim: true, default: 'Current Bank Account' },
    bankAccountNumber: { type: String, trim: true, default: '' },
    bankIfsc: { type: String, trim: true, uppercase: true, default: '' },
    upiId: { type: String, trim: true, default: '' },
    invoicePrefix: { type: String, trim: true, uppercase: true, default: 'INV' },
    purchasePrefix: { type: String, trim: true, uppercase: true, default: 'PUR' },
    defaultPrintFormat: {
      type: String,
      enum: ['80mm Thermal Receipt', '58mm Compact Thermal', 'A4 GST Tax Invoice'],
      default: '80mm Thermal Receipt',
    },
    autoPrintOnSave: { type: Boolean, default: false },
    showWarrantyOnInvoice: { type: Boolean, default: true },
    showHsnOnThermal: { type: Boolean, default: true },
    termsAndNotes: {
      type: String,
      default: 'Goods once sold will only be exchanged within 7 days if unused with original sticker.',
    },
    backupFrequency: {
      type: String,
      enum: ['Daily 09:00 PM', 'Every 12 Hours', 'Weekly Sunday', 'Manual Only'],
      default: 'Daily 09:00 PM',
    },
    retentionDays: { type: Number, default: 30, min: 1 },
    logoUrl: { type: String, trim: true, default: '' },
    logoPublicId: { type: String, trim: true, default: '' },
  },
  { timestamps: true }
);

export const BusinessProfile =
  mongoose.models.BusinessProfile || mongoose.model('BusinessProfile', businessProfileSchema);
