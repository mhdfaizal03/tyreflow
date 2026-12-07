import { BusinessProfile } from '../models/BusinessProfile.js';
import { User } from '../models/User.js';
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
import { Counter } from './sequence.js';

const TENANT_MODELS = [
  User,
  Counter,
  Product,
  StockLedger,
  Customer,
  Supplier,
  Sale,
  SalesReturn,
  Purchase,
  PurchaseReturn,
  PartyPayment,
  Expense,
  CashBankEntry,
  BackupRecord,
];

const LEGACY_UNIQUE_INDEXES = [
  [BusinessProfile, 'singletonKey_1'],
  [Product, 'sku_1'],
  [Sale, 'invoiceNo_1'],
  [Purchase, 'purchaseNo_1'],
  [SalesReturn, 'returnNo_1'],
  [PurchaseReturn, 'returnNo_1'],
  [Expense, 'voucherNo_1'],
  [PartyPayment, 'receiptNo_1'],
  [Counter, 'key_1'],
];

async function dropIndexSafe(Model, indexName) {
  try {
    await Model.collection.dropIndex(indexName);
  } catch (err) {
    if (err?.code === 27 || err?.code === 26 || /index not found|ns not found/i.test(err?.message || '')) {
      return;
    }
    throw err;
  }
}

export async function ensureMultiTenantMigration() {
  for (const [Model, indexName] of LEGACY_UNIQUE_INDEXES) {
    await dropIndexSafe(Model, indexName);
  }

  const missingChecks = await Promise.all(
    TENANT_MODELS.map((Model) => Model.exists({ company: { $exists: false } }))
  );
  const hasLegacyDocs = missingChecks.some(Boolean);

  if (hasLegacyDocs) {
    let profile = await BusinessProfile.findOne({}).sort({ createdAt: 1 });
    if (!profile) {
      profile = await BusinessProfile.create({});
    }
    await Promise.all(
      TENANT_MODELS.map((Model) =>
        Model.updateMany({ company: { $exists: false } }, { $set: { company: profile._id } })
      )
    );
  }

  const allModels = [BusinessProfile, ...TENANT_MODELS];
  for (const Model of allModels) {
    try {
      await Model.syncIndexes();
    } catch (err) {
      console.warn(`[Migration] syncIndexes warning for ${Model.modelName}:`, err?.message || err);
    }
  }
}

export function ensureMultiTenantMigrationOnce() {
  if (!globalThis.__tyreflowMigrationPromise) {
    globalThis.__tyreflowMigrationPromise = ensureMultiTenantMigration().catch((err) => {
      globalThis.__tyreflowMigrationPromise = null;
      throw err;
    });
  }
  return globalThis.__tyreflowMigrationPromise;
}
