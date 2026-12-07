import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { BusinessProfile } from '../models/BusinessProfile.js';
import { User, FULL_OWNER_PERMISSIONS, EMPTY_PERMISSIONS } from '../models/User.js';
import { Product } from '../models/Product.js';
import { StockLedger } from '../models/StockLedger.js';
import { Customer } from '../models/Customer.js';
import { Supplier } from '../models/Supplier.js';
import { Sale } from '../models/Sale.js';
import { SalesReturn } from '../models/SalesReturn.js';
import { Purchase } from '../models/Purchase.js';
import { PurchaseReturn } from '../models/PurchaseReturn.js';
import { PartyPayment } from '../models/PartyPayment.js';
import { Expense } from '../models/Expense.js';
import { CashBankEntry } from '../models/CashBankEntry.js';
import { BackupRecord } from '../models/BackupRecord.js';
import { Counter } from '../utils/sequence.js';
import { AppError, asyncHandler } from '../middleware/errorHandler.js';
import { runInTransaction } from '../utils/dbHelpers.js';
import { destroyCloudinaryImage } from '../utils/cloudinary.js';

const BACKUP_DIR = process.env.BACKUP_DIR
  ? path.resolve(process.cwd(), process.env.BACKUP_DIR)
  : process.env.VERCEL
    ? path.join(os.tmpdir(), 'tyreflow-backups')
    : path.resolve(process.cwd(), './backups');

export const getProfile = asyncHandler(async (req, res) => {
  const profile = await BusinessProfile.findById(req.companyId).lean();
  if (!profile) {
    throw new AppError('Business profile not found', 404);
  }
  res.json({ profile });
});

const profileUpdateSchema = z.object({
  shopName: z.string().min(2).optional(),
  legalName: z.string().optional(),
  gstin: z.string().optional(),
  state: z.string().optional(),
  stateCode: z.string().optional(),
  phone: z.string().optional(),
  email: z.string().optional(),
  address: z.string().optional(),
  city: z.string().optional(),
  pincode: z.string().optional(),
  openingCashBalance: z.coerce.number().min(0).optional(),
  openingBankBalance: z.coerce.number().min(0).optional(),
  bankAccountName: z.string().optional(),
  bankAccountNumber: z.string().optional(),
  bankIfsc: z.string().optional(),
  upiId: z.string().optional(),
  invoicePrefix: z.string().min(1).optional(),
  purchasePrefix: z.string().min(1).optional(),
  defaultPrintFormat: z.enum(['80mm Thermal Receipt', '58mm Compact Thermal', 'A4 GST Tax Invoice']).optional(),
  autoPrintOnSave: z.coerce.boolean().optional(),
  showWarrantyOnInvoice: z.coerce.boolean().optional(),
  showHsnOnThermal: z.coerce.boolean().optional(),
  termsAndNotes: z.string().optional(),
  backupFrequency: z.enum(['Daily 09:00 PM', 'Every 12 Hours', 'Weekly Sunday', 'Manual Only']).optional(),
  retentionDays: z.coerce.number().min(1).optional(),
  logoUrl: z.string().trim().optional(),
  logoPublicId: z.string().trim().optional(),
});

export const updateProfile = asyncHandler(async (req, res) => {
  const data = profileUpdateSchema.parse(req.body);
  const existing = await BusinessProfile.findById(req.companyId).select('logoPublicId').lean();
  if (!existing) {
    throw new AppError('Business profile not found', 404);
  }
  const prevLogoPublicId = existing.logoPublicId || '';

  const profile = await BusinessProfile.findByIdAndUpdate(
    req.companyId,
    { $set: data },
    { new: true, runValidators: true }
  );
  if (!profile) {
    throw new AppError('Business profile not found', 404);
  }

  if (prevLogoPublicId && data.logoPublicId !== undefined && data.logoPublicId !== prevLogoPublicId) {
    await destroyCloudinaryImage(prevLogoPublicId);
  }

  res.json({ profile });
});

/* ---------------- Staff & Permissions ---------------- */

const permissionsSchemaZ = z.object({
  viewPurchaseCost: z.boolean().optional(),
  viewProfitMargins: z.boolean().optional(),
  editStock: z.boolean().optional(),
  applyDiscounts: z.boolean().optional(),
  manageUsers: z.boolean().optional(),
  manageBackups: z.boolean().optional(),
  deleteTransactions: z.boolean().optional(),
});

function normalizeRoleName(roleInput) {
  const trimmed = String(roleInput || '').trim();
  if (trimmed.toLowerCase() === 'owner') return 'Owner';
  return trimmed || 'Staff';
}

export const listUsers = asyncHandler(async (req, res) => {
  const users = await User.find({ company: req.companyId }).sort({ createdAt: 1 }).lean();
  res.json({ users });
});

const createUserSchema = z.object({
  name: z.string().trim().min(2),
  mobile: z.string().trim().min(5),
  email: z.string().trim().optional().default(''),
  password: z.string().min(4),
  role: z.string().trim().min(2, 'Please enter a role or job title').max(50).default('Staff'),
  avatarUrl: z.string().trim().optional(),
  avatarPublicId: z.string().trim().optional(),
  permissions: permissionsSchemaZ.optional(),
});

export const createUser = asyncHandler(async (req, res) => {
  const data = createUserSchema.parse(req.body);
  const normalizedRole = normalizeRoleName(data.role);

  if (normalizedRole === 'Owner' && req.user.role !== 'Owner') {
    throw new AppError('Only an Owner can create another Owner account', 403);
  }

  const cleanMobile = data.mobile.trim();
  const cleanEmail = (data.email || '').trim().toLowerCase();
  const duplicate = await User.findOne({
    $or: [{ mobile: cleanMobile }, ...(cleanEmail ? [{ email: cleanEmail }] : [])],
  }).lean();
  if (duplicate) {
    throw new AppError('A user with this mobile number or email already exists', 409);
  }

  const passwordHash = await bcrypt.hash(data.password, 10);
  const effectivePerms =
    normalizedRole === 'Owner'
      ? { ...FULL_OWNER_PERMISSIONS }
      : { ...EMPTY_PERMISSIONS, ...(data.permissions || {}) };

  const user = await User.create({
    company: req.companyId,
    name: data.name,
    mobile: cleanMobile,
    email: cleanEmail,
    passwordHash,
    role: normalizedRole,
    avatarUrl: data.avatarUrl || '',
    avatarPublicId: data.avatarPublicId || '',
    permissions: effectivePerms,
    active: true,
  });

  const clean = user.toObject();
  delete clean.passwordHash;
  res.status(201).json({ user: clean });
});

const updateUserSchema = z.object({
  name: z.string().trim().min(2).optional(),
  mobile: z.string().trim().min(5).optional(),
  email: z.string().trim().optional(),
  role: z.string().trim().min(2).max(50).optional(),
  active: z.boolean().optional(),
  password: z.string().min(4).optional(),
  avatarUrl: z.string().trim().optional(),
  avatarPublicId: z.string().trim().optional(),
  permissions: permissionsSchemaZ.optional(),
});

export const updateUser = asyncHandler(async (req, res) => {
  const user = await User.findOne({ _id: req.params.id, company: req.companyId });
  if (!user) throw new AppError('User not found', 404);
  const prevAvatarPublicId = user.avatarPublicId || '';

  const data = updateUserSchema.parse(req.body);
  const nextRole = data.role !== undefined ? normalizeRoleName(data.role) : user.role;

  if ((user.role === 'Owner' || nextRole === 'Owner') && req.user.role !== 'Owner') {
    throw new AppError('Only an Owner can modify an Owner account or assign the Owner role', 403);
  }
  if (user._id.toString() === req.user._id.toString() && data.active === false) {
    throw new AppError('You cannot deactivate your own logged-in account', 400);
  }

  const removingOwnerStatus =
    user.role === 'Owner' && (nextRole !== 'Owner' || data.active === false);
  if (removingOwnerStatus) {
    const otherActiveOwners = await User.countDocuments({
      company: req.companyId,
      _id: { $ne: user._id },
      role: 'Owner',
      active: true,
    });
    if (otherActiveOwners === 0) {
      throw new AppError('At least one active Owner account must remain in the system', 400);
    }
  }

  const nextMobile = data.mobile !== undefined ? data.mobile.trim() : undefined;
  const nextEmail = data.email !== undefined ? data.email.trim().toLowerCase() : undefined;
  const dupOr = [];
  if (nextMobile !== undefined && nextMobile !== user.mobile) dupOr.push({ mobile: nextMobile });
  if (nextEmail !== undefined && nextEmail !== '' && nextEmail !== user.email) dupOr.push({ email: nextEmail });
  if (dupOr.length > 0) {
    const duplicate = await User.findOne({ _id: { $ne: user._id }, $or: dupOr }).lean();
    if (duplicate) {
      throw new AppError('A user with this mobile number or email already exists', 409);
    }
  }

  if (data.name !== undefined) user.name = data.name;
  if (nextMobile !== undefined) user.mobile = nextMobile;
  if (nextEmail !== undefined) user.email = nextEmail;
  if (data.role !== undefined) user.role = nextRole;
  if (data.active !== undefined) user.active = data.active;
  if (data.avatarUrl !== undefined) user.avatarUrl = data.avatarUrl;
  if (data.avatarPublicId !== undefined) user.avatarPublicId = data.avatarPublicId;

  if (user.role === 'Owner') {
    user.permissions = { ...FULL_OWNER_PERMISSIONS };
  } else if (data.permissions) {
    user.permissions = {
      ...EMPTY_PERMISSIONS,
      ...(user.permissions?.toObject?.() || user.permissions || {}),
      ...data.permissions,
    };
  }
  if (data.password) {
    user.passwordHash = await bcrypt.hash(data.password, 10);
  }

  await user.save();
  if (prevAvatarPublicId && data.avatarPublicId !== undefined && data.avatarPublicId !== prevAvatarPublicId) {
    await destroyCloudinaryImage(prevAvatarPublicId);
  }
  const clean = user.toObject();
  delete clean.passwordHash;
  res.json({ user: clean });
});

/* ---------------- Real Database Backup & Restore ---------------- */

const COMPANY_COLLECTIONS = [
  ['users', User],
  ['counters', Counter],
  ['products', Product],
  ['stockLedgers', StockLedger],
  ['customers', Customer],
  ['suppliers', Supplier],
  ['sales', Sale],
  ['salesReturns', SalesReturn],
  ['purchases', Purchase],
  ['purchaseReturns', PurchaseReturn],
  ['partyPayments', PartyPayment],
  ['expenses', Expense],
  ['cashBankEntries', CashBankEntry],
];

export async function generateBackupSnapshot({ companyId, type = 'Manual', user = null } = {}) {
  const targetCompanyId = companyId || user?.company;
  if (!targetCompanyId) {
    throw new AppError('Company ID is required for backup snapshot', 400);
  }

  const profile = await BusinessProfile.findById(targetCompanyId).lean();
  if (!profile) {
    throw new AppError('Business profile not found', 404);
  }

  const payload = {
    app: 'TyreFlow ERP',
    version: '2.0.0',
    companyId: String(targetCompanyId),
    exportedAt: new Date().toISOString(),
    data: {
      businessProfile: profile,
    },
  };
  const counts = {
    businessProfiles: 1,
  };

  for (const [key, Model] of COMPANY_COLLECTIONS) {
    const query =
      key === 'users'
        ? Model.find({ company: targetCompanyId }).select('+passwordHash').lean()
        : Model.find({ company: targetCompanyId }).lean();
    const docs = await query;
    payload.data[key] = docs;
    counts[key] = docs.length;
  }

  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const companyTag = String(targetCompanyId).slice(-6);
  const fileName = `tyreflow-${companyTag}-${stamp}-${type.toLowerCase()}.json`;
  const filePath = path.join(BACKUP_DIR, fileName);
  const jsonText = JSON.stringify(payload, null, 2);

  try {
    await fs.mkdir(BACKUP_DIR, { recursive: true });
    await fs.writeFile(filePath, jsonText, 'utf8');
  } catch (fsErr) {
    console.warn('[Backup] Local filesystem write skipped:', fsErr?.message || fsErr);
  }

  const record = await BackupRecord.create({
    company: targetCompanyId,
    fileName,
    type,
    sizeBytes: Buffer.byteLength(jsonText, 'utf8'),
    collectionCounts: counts,
    snapshotJson: jsonText,
    status: 'Verified',
    createdBy: user?._id,
    createdByName: user?.name || 'Scheduler',
  });

  const cleanRecord = record.toObject();
  delete cleanRecord.snapshotJson;
  return { record: cleanRecord, filePath, jsonText };
}

export const listBackups = asyncHandler(async (req, res) => {
  const records = await BackupRecord.find({ company: req.companyId })
    .sort({ createdAt: -1 })
    .limit(50)
    .lean();
  res.json({ backups: records });
});

export const createBackup = asyncHandler(async (req, res) => {
  const { record } = await generateBackupSnapshot({
    companyId: req.companyId,
    type: 'Manual',
    user: req.user,
  });
  res.status(201).json({ backup: record });
});

export const downloadBackup = asyncHandler(async (req, res) => {
  const record = await BackupRecord.findOne({ _id: req.params.id, company: req.companyId })
    .select('+snapshotJson')
    .lean();
  if (!record) throw new AppError('Backup record not found', 404);
  if (record.snapshotJson) {
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename="${record.fileName}"`);
    return res.send(record.snapshotJson);
  }
  const filePath = path.join(BACKUP_DIR, path.basename(record.fileName));
  try {
    await fs.access(filePath);
    return res.download(filePath, record.fileName);
  } catch {
    // If file is missing on disk, regenerate live snapshot for download
    const { jsonText } = await generateBackupSnapshot({
      companyId: req.companyId,
      type: 'Manual',
      user: req.user,
    });
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename="${record.fileName}"`);
    return res.send(jsonText);
  }
});

export const restoreBackup = asyncHandler(async (req, res) => {
  let rawJson = '';
  if (req.file?.buffer) {
    rawJson = req.file.buffer.toString('utf8');
  } else if (req.params.id) {
    const record = await BackupRecord.findOne({ _id: req.params.id, company: req.companyId })
      .select('+snapshotJson')
      .lean();
    if (!record) throw new AppError('Backup record not found', 404);
    if (record.snapshotJson) {
      rawJson = record.snapshotJson;
    } else {
      const filePath = path.join(BACKUP_DIR, path.basename(record.fileName));
      try {
        rawJson = await fs.readFile(filePath, 'utf8');
      } catch (err) {
        if (err?.code === 'ENOENT') {
          throw new AppError(
            'Backup snapshot file is no longer on disk. Please upload the JSON backup file directly.',
            404
          );
        }
        throw err;
      }
    }
  } else {
    throw new AppError('Please provide a backup JSON file or select a saved backup', 400);
  }

  let parsed;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new AppError('Invalid JSON backup file', 400);
  }

  if (parsed?.app !== 'TyreFlow ERP' || !parsed?.data || typeof parsed.data !== 'object') {
    throw new AppError('File is not a valid TyreFlow ERP backup archive', 400);
  }

  await runInTransaction(async (session) => {
    const profileSnapshot =
      parsed.data.businessProfile ||
      (Array.isArray(parsed.data.businessProfiles) ? parsed.data.businessProfiles[0] : null);
    if (profileSnapshot && typeof profileSnapshot === 'object') {
      const { _id, singletonKey, createdAt, updatedAt, __v, ...cleanProfile } = profileSnapshot;
      await BusinessProfile.findByIdAndUpdate(
        req.companyId,
        { $set: cleanProfile },
        { session }
      );
    }

    for (const [key, Model] of COMPANY_COLLECTIONS) {
      const docs = parsed.data[key];
      if (Array.isArray(docs)) {
        await Model.deleteMany({ company: req.companyId }, { session });
        if (docs.length > 0) {
          const scopedDocs = docs.map((doc) => ({ ...doc, company: req.companyId }));
          await Model.insertMany(scopedDocs, { session, ordered: true });
        }
      }
    }
  });

  if (req.params.id) {
    await BackupRecord.findOneAndUpdate(
      { _id: req.params.id, company: req.companyId },
      { status: 'Restored' }
    );
  }

  res.json({ restored: true, message: 'Company database successfully restored from backup snapshot.' });
});

export async function pruneExpiredBackups(retentionDays = 30, companyId = null) {
  const cutoff = new Date(Date.now() - Math.max(1, retentionDays) * 86400000);
  const filter = {
    createdAt: { $lt: cutoff },
    ...(companyId ? { company: companyId } : {}),
  };
  const expired = await BackupRecord.find(filter).lean();
  for (const rec of expired) {
    const filePath = path.join(BACKUP_DIR, path.basename(rec.fileName));
    await fs.unlink(filePath).catch(() => {});
  }
  if (expired.length > 0) {
    await BackupRecord.deleteMany({ _id: { $in: expired.map((r) => r._id) } });
  }
}

export async function runScheduledBackupsJob({ forceHourCheck = true } = {}) {
  const profiles = await BusinessProfile.find({}).lean();
  const now = new Date();
  const hour = now.getHours();
  const day = now.getDay();

  let processed = 0;
  let failed = 0;

  for (const profile of profiles) {
    if (!profile || profile.backupFrequency === 'Manual Only') continue;
    if (forceHourCheck && profile.backupFrequency === 'Daily 09:00 PM' && hour !== 21) continue;
    if (profile.backupFrequency === 'Weekly Sunday') {
      if (day !== 0) continue;
      if (forceHourCheck && hour !== 21) continue;
    }
    try {
      await generateBackupSnapshot({ companyId: profile._id, type: 'Auto' });
      await pruneExpiredBackups(profile.retentionDays || 30, profile._id);
      processed += 1;
    } catch (companyErr) {
      failed += 1;
      console.error(`[Backup] Scheduled backup failed for ${profile._id}:`, companyErr.message);
    }
  }

  return { totalProfiles: profiles.length, processed, failed };
}
