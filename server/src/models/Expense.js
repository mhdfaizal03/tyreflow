import mongoose from 'mongoose';

const expenseSchema = new mongoose.Schema(
  {
    company: { type: mongoose.Schema.Types.ObjectId, ref: 'BusinessProfile', required: true, index: true },
    voucherNo: { type: String, required: true },
    date: { type: Date, required: true, default: Date.now, index: true },
    category: {
      type: String,
      enum: ['Rent', 'Electricity', 'Salary', 'Transport', 'Maintenance', 'Marketing', 'Other'],
      required: true,
    },
    description: { type: String, required: true, trim: true },
    amount: { type: Number, required: true, min: 0.01 },
    paymentMode: {
      type: String,
      enum: ['Cash', 'Bank / UPI', 'Card'],
      default: 'Cash',
    },
    reference: { type: String, default: '' },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    createdByName: { type: String, default: '' },
  },
  { timestamps: true }
);

expenseSchema.index({ company: 1, voucherNo: 1 }, { unique: true });

export const Expense = mongoose.models.Expense || mongoose.model('Expense', expenseSchema);
