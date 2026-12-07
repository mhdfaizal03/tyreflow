import mongoose from 'mongoose';

const cashBankEntrySchema = new mongoose.Schema(
  {
    company: { type: mongoose.Schema.Types.ObjectId, ref: 'BusinessProfile', required: true, index: true },
    date: { type: Date, required: true, default: Date.now, index: true },
    account: { type: String, enum: ['CASH', 'BANK'], required: true, index: true },
    direction: { type: String, enum: ['INFLOW', 'OUTFLOW'], required: true },
    amount: { type: Number, required: true, min: 0 },
    category: {
      type: String,
      enum: [
        'SALE',
        'PURCHASE',
        'EXPENSE',
        'CUSTOMER_RECEIPT',
        'SUPPLIER_PAYMENT',
        'SALES_RETURN',
        'PURCHASE_RETURN',
        'SALE_CANCEL',
        'PURCHASE_CANCEL',
        'CONTRA_TRANSFER',
      ],
      required: true,
    },
    referenceNo: { type: String, default: '' },
    referenceId: { type: mongoose.Schema.Types.ObjectId },
    description: { type: String, default: '' },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    createdByName: { type: String, default: '' },
  },
  { timestamps: true }
);

export const CashBankEntry = mongoose.models.CashBankEntry || mongoose.model('CashBankEntry', cashBankEntrySchema);
