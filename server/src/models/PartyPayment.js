import mongoose from 'mongoose';

const partyPaymentSchema = new mongoose.Schema(
  {
    company: { type: mongoose.Schema.Types.ObjectId, ref: 'BusinessProfile', required: true, index: true },
    receiptNo: { type: String, required: true },
    partyType: { type: String, enum: ['CUSTOMER', 'SUPPLIER'], required: true, index: true },
    partyId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
    partyName: { type: String, required: true },
    date: { type: Date, required: true, default: Date.now, index: true },
    amount: { type: Number, required: true, min: 0.01 },
    method: {
      type: String,
      enum: ['Cash', 'UPI', 'Bank Transfer', 'Card', 'Cheque'],
      default: 'Cash',
    },
    reference: { type: String, default: '' },
    referenceType: { type: String, default: '' },
    referenceId: { type: mongoose.Schema.Types.ObjectId, index: true },
    allocations: [
      {
        docId: { type: mongoose.Schema.Types.ObjectId, required: true },
        amount: { type: Number, required: true, min: 0 },
      },
    ],
    notes: { type: String, default: '' },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    createdByName: { type: String, default: '' },
  },
  { timestamps: true }
);

partyPaymentSchema.index({ company: 1, receiptNo: 1 }, { unique: true });

export const PartyPayment = mongoose.models.PartyPayment || mongoose.model('PartyPayment', partyPaymentSchema);
