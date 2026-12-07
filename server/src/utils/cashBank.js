import mongoose from 'mongoose';
import { CashBankEntry } from '../models/CashBankEntry.js';
import { BusinessProfile } from '../models/BusinessProfile.js';
import { round2 } from './gst.js';

/**
 * Map UI payment method to CASH or BANK account (returns null for Credit/Credit Note).
 * @param {string} method
 * @returns {'CASH' | 'BANK' | null}
 */
export function resolveAccountFromMethod(method = '') {
  const m = method.trim().toLowerCase();
  if (m === 'cash' || m === 'cash refund') return 'CASH';
  if (
    m === 'upi' ||
    m === 'card' ||
    m === 'bank transfer' ||
    m === 'bank / upi' ||
    m === 'upi / bank refund' ||
    m === 'bank / cash refund' ||
    m === 'cheque' ||
    m === 'neft' ||
    m === 'rtgs'
  ) {
    return 'BANK';
  }
  return null;
}

/**
 * Record cash/bank movement(s) inside an optional Mongoose session.
 */
export async function recordCashBankEntry(
  { company, date, account, direction, amount, category, referenceNo, referenceId, description, user },
  session = null
) {
  const cleanAmount = round2(amount);
  if (!account || cleanAmount <= 0) return null;

  const companyId = company || user?.company;
  if (!companyId) {
    throw new Error('Company ID is required to record cash/bank entry');
  }

  const [entry] = await CashBankEntry.create(
    [
      {
        company: companyId,
        date: date || new Date(),
        account,
        direction,
        amount: cleanAmount,
        category,
        referenceNo: referenceNo || '',
        referenceId,
        description: description || '',
        createdBy: user?._id,
        createdByName: user?.name || '',
      },
    ],
    session ? { session } : {}
  );
  return entry;
}

/**
 * Compute live Cash in Hand & Bank Balance from Opening Balances + CashBankEntry ledger.
 */
export async function getLiveCashBankBalances(companyId) {
  if (!companyId) {
    throw new Error('Company ID is required to compute cash/bank balances');
  }
  const companyObjectId = new mongoose.Types.ObjectId(companyId);
  const [profile, grouped] = await Promise.all([
    BusinessProfile.findById(companyObjectId).lean(),
    CashBankEntry.aggregate([
      { $match: { company: companyObjectId } },
      {
        $group: {
          _id: { account: '$account', direction: '$direction' },
          total: { $sum: '$amount' },
        },
      },
    ]),
  ]);

  let cashIn = 0;
  let cashOut = 0;
  let bankIn = 0;
  let bankOut = 0;

  for (const row of grouped) {
    if (row._id.account === 'CASH' && row._id.direction === 'INFLOW') cashIn = row.total;
    if (row._id.account === 'CASH' && row._id.direction === 'OUTFLOW') cashOut = row.total;
    if (row._id.account === 'BANK' && row._id.direction === 'INFLOW') bankIn = row.total;
    if (row._id.account === 'BANK' && row._id.direction === 'OUTFLOW') bankOut = row.total;
  }

  const openingCash = Number(profile?.openingCashBalance || 0);
  const openingBank = Number(profile?.openingBankBalance || 0);

  return {
    openingCash: round2(openingCash),
    openingBank: round2(openingBank),
    cashInflow: round2(cashIn),
    cashOutflow: round2(cashOut),
    bankInflow: round2(bankIn),
    bankOutflow: round2(bankOut),
    cashBalance: round2(openingCash + cashIn - cashOut),
    bankBalance: round2(openingBank + bankIn - bankOut),
    bankAccountName: profile?.bankAccountName || 'Current Bank Account',
  };
}
