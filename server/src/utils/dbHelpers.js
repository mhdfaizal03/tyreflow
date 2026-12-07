import mongoose from 'mongoose';
import { AppError } from '../middleware/errorHandler.js';

function isTransientMongoError(err) {
  if (!err) return false;
  if (err.code === 112 || err.codeName === 'WriteConflict') return true;
  if (typeof err.hasErrorLabel === 'function') {
    return (
      err.hasErrorLabel('TransientTransactionError') ||
      err.hasErrorLabel('UnknownTransactionCommitResult')
    );
  }
  const labels = err.errorLabelSet;
  if (labels instanceof Set) {
    return labels.has('TransientTransactionError') || labels.has('UnknownTransactionCommitResult');
  }
  return false;
}

/**
 * Execute an async callback inside a Mongoose transaction with automatic
 * retry on transient MongoDB Atlas WriteConflict / commit errors.
 */
export async function runInTransaction(fn, maxAttempts = 3) {
  let lastErr;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const session = await mongoose.startSession();
    try {
      session.startTransaction();
      const result = await fn(session);
      if (session.inTransaction()) {
        await session.commitTransaction();
      }
      return result;
    } catch (err) {
      if (session.inTransaction()) {
        await session.abortTransaction().catch(() => {});
      }
      lastErr = err;
      if (isTransientMongoError(err) && attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, 40 * attempt));
        continue;
      }
      throw err;
    } finally {
      await session.endSession().catch(() => {});
    }
  }
  throw lastErr;
}

/**
 * Parse an optional date string strictly, throwing HTTP 400 on malformed dates.
 */
export function parseDateSafe(val, fallback = new Date()) {
  if (val === undefined || val === null || val === '') return fallback;
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) {
    throw new AppError(`Invalid date value: ${val}`, 400);
  }
  return d;
}

/**
 * Parse a query date boundary (start or end of day) safely, throwing HTTP 400 if invalid.
 */
export function parseQueryDateRange(from, to) {
  if (!from && !to) return null;
  const range = {};
  if (from) range.$gte = parseDateSafe(from);
  if (to) {
    const end = parseDateSafe(to);
    end.setHours(23, 59, 59, 999);
    range.$lte = end;
  }
  return range;
}

/**
 * Assert a string is a valid 24-char Mongo ObjectId before querying.
 */
export function assertValidObjectId(id, label = 'ID') {
  if (!id || !mongoose.isValidObjectId(id)) {
    throw new AppError(`Invalid ${label}`, 400);
  }
}
