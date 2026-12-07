import mongoose from 'mongoose';

const counterSchema = new mongoose.Schema(
  {
    company: { type: mongoose.Schema.Types.ObjectId, ref: 'BusinessProfile', required: true, index: true },
    key: { type: String, required: true },
    seq: { type: Number, default: 0 },
  },
  { timestamps: true }
);

counterSchema.index({ company: 1, key: 1 }, { unique: true });

export const Counter = mongoose.models.Counter || mongoose.model('Counter', counterSchema);

/**
 * Generate an atomic sequential document number such as INV-2026-0001.
 * @param {string|mongoose.Types.ObjectId} companyId
 * @param {string} prefix e.g. 'INV', 'PUR', 'SR', 'PR', 'EXP', 'PAY'
 * @param {object} [session] Optional Mongoose ClientSession
 * @param {boolean} [includeYear=true]
 * @returns {Promise<string>}
 */
export async function nextSequence(companyId, prefix, session = null, includeYear = true) {
  if (!companyId) {
    throw new Error('companyId is required for nextSequence');
  }
  const year = new Date().getFullYear();
  const key = includeYear ? `${prefix}-${year}` : prefix;
  const doc = await Counter.findOneAndUpdate(
    { company: companyId, key },
    { $inc: { seq: 1 } },
    { new: true, upsert: true, session }
  );
  const padded = String(doc.seq).padStart(4, '0');
  return includeYear ? `${prefix}-${year}-${padded}` : `${prefix}-${padded}`;
}
