import mongoose from 'mongoose';

export const FULL_OWNER_PERMISSIONS = {
  viewPurchaseCost: true,
  viewProfitMargins: true,
  editStock: true,
  applyDiscounts: true,
  manageUsers: true,
  manageBackups: true,
  deleteTransactions: true,
};

export const EMPTY_PERMISSIONS = {
  viewPurchaseCost: false,
  viewProfitMargins: false,
  editStock: false,
  applyDiscounts: false,
  manageUsers: false,
  manageBackups: false,
  deleteTransactions: false,
};

export const permissionsSchema = new mongoose.Schema(
  {
    viewPurchaseCost: { type: Boolean, default: false },
    viewProfitMargins: { type: Boolean, default: false },
    editStock: { type: Boolean, default: false },
    applyDiscounts: { type: Boolean, default: false },
    manageUsers: { type: Boolean, default: false },
    manageBackups: { type: Boolean, default: false },
    deleteTransactions: { type: Boolean, default: false },
  },
  { _id: false }
);

const userSchema = new mongoose.Schema(
  {
    company: { type: mongoose.Schema.Types.ObjectId, ref: 'BusinessProfile', required: true, index: true },
    name: { type: String, required: true, trim: true },
    mobile: { type: String, required: true, unique: true, trim: true },
    email: { type: String, trim: true, lowercase: true, default: '' },
    passwordHash: { type: String, required: true, select: false },
    role: {
      type: String,
      required: true,
      trim: true,
      default: 'Staff',
    },
    permissions: { type: permissionsSchema, default: () => ({ ...EMPTY_PERMISSIONS }) },
    avatarUrl: { type: String, trim: true, default: '' },
    avatarPublicId: { type: String, trim: true, default: '' },
    active: { type: Boolean, default: true },
  },
  { timestamps: true }
);

export const User = mongoose.models.User || mongoose.model('User', userSchema);
