import 'dotenv/config';
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import { BackupRecord } from '../src/models/BackupRecord.js';
import { calculateDocumentTotals, resolveTaxType } from '../src/utils/gst.js';
import {
  signCloudinaryParams,
  applyDeliveryTransforms,
  optimizeDeliveryUrl,
} from '../src/utils/cloudinary.js';
import { createApp } from '../src/app.js';
import { ensureMultiTenantMigration } from '../src/utils/migration.js';

test('GST Calculation Engine — Inclusive CGST+SGST', () => {
  const res = calculateDocumentTotals({
    taxMode: 'INCLUSIVE',
    taxType: 'CGST_SGST',
    items: [
      { qty: 4, unitPrice: 5600, discount: 400, gstRate: 28 },
      { qty: 1, unitPrice: 800, discount: 0, gstRate: 18 },
    ],
  });
  assert.equal(res.subtotal, 23200);
  assert.equal(res.totalDiscount, 400);
  assert.equal(res.grandTotal, 22800);
  assert.equal(res.igstTotal, 0);
  assert.equal(Math.round((res.taxableTotal + res.cgstTotal + res.sgstTotal) * 100) / 100, 22800);
});

test('GST Calculation Engine — Exclusive IGST with Freight', () => {
  assert.equal(resolveTaxType('Maharashtra', 'Kerala'), 'IGST');
  assert.equal(resolveTaxType('Kerala', 'kerala'), 'CGST_SGST');

  const res = calculateDocumentTotals({
    taxMode: 'EXCLUSIVE',
    taxType: 'IGST',
    freightCost: 1200,
    items: [{ qty: 10, unitPrice: 4062, discount: 620, gstRate: 28 }],
  });
  assert.equal(res.taxableTotal, 40000);
  assert.equal(res.igstTotal, 11200);
  assert.equal(res.cgstTotal, 0);
  assert.equal(res.grandTotal, 52400);
});

test('Cloudinary Utils — Deterministic Signing & Delivery Transforms', () => {
  const secret = 'test_api_secret_123';
  const sigA = signCloudinaryParams(
    {
      transformation: 'c_limit,w_1600,h_1600,q_auto:good',
      timestamp: 1700000000,
      folder: 'tyreflow/abc/products',
      emptyField: '',
      nullField: null,
      undefField: undefined,
    },
    secret
  );
  const sigB = signCloudinaryParams(
    {
      folder: 'tyreflow/abc/products',
      timestamp: 1700000000,
      transformation: 'c_limit,w_1600,h_1600,q_auto:good',
    },
    secret
  );
  const expected = crypto
    .createHash('sha1')
    .update(`folder=tyreflow/abc/products&timestamp=1700000000&transformation=c_limit,w_1600,h_1600,q_auto:good${secret}`)
    .digest('hex');

  assert.equal(sigA, expected);
  assert.equal(sigB, expected);

  const rawCloudUrl = 'https://res.cloudinary.com/demo/image/upload/v1700000000/tyreflow/123/products/tyre.webp';
  const transformed = optimizeDeliveryUrl(rawCloudUrl);
  assert.equal(
    transformed,
    'https://res.cloudinary.com/demo/image/upload/f_auto,q_auto:good,dpr_auto/v1700000000/tyreflow/123/products/tyre.webp'
  );
  // Idempotent when already transformed
  assert.equal(applyDeliveryTransforms(transformed), transformed);

  // Never mutates non-Cloudinary URLs or falsy values
  assert.equal(optimizeDeliveryUrl('https://example.com/images/tyre.png'), 'https://example.com/images/tyre.png');
  assert.equal(applyDeliveryTransforms('/uploads/logo.png'), '/uploads/logo.png');
  assert.equal(optimizeDeliveryUrl(''), '');
  assert.equal(optimizeDeliveryUrl(null), null);
});

test('Vercel Services — Root config routes /api, /assets, static files, and SPA /index.html fallback', async () => {
  const rootVercelPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../vercel.json');
  const raw = await fs.readFile(rootVercelPath, 'utf8');
  const cfg = JSON.parse(raw);

  assert.equal(cfg.services?.client?.root, 'client');
  assert.equal(cfg.services?.client?.framework, 'vite');
  assert.equal(cfg.services?.server?.root, 'server');
  assert.equal(cfg.services?.server?.framework, 'express');
  assert.equal(cfg.services?.server?.entrypoint, 'src/vercel.js');

  assert.equal(cfg.rewrites?.length, 4);
  assert.deepEqual(cfg.rewrites[0], { source: '/api/(.*)', destination: { service: 'server' } });
  assert.deepEqual(cfg.rewrites[1], { source: '/assets/(.*)', destination: { service: 'client' } });
  assert.equal(
    cfg.rewrites[2].source,
    '/(.*\\.(?:js|css|svg|png|jpg|jpeg|webp|ico|woff2?|json|txt|map))'
  );
  assert.deepEqual(cfg.rewrites[2].destination, { service: 'client' });
  assert.deepEqual(cfg.rewrites[3], {
    source: '/(.*)',
    destination: { service: 'client', path: '/index.html' },
  });

  const headerSources = new Map((cfg.headers || []).map((h) => [h.source, h.headers]));
  assert.ok(headerSources.has('/assets/(.*)'));
  assert.ok(headerSources.has('/index.html'));
  assert.ok(headerSources.has('/'));
  assert.ok(headerSources.has('/((?!api/|assets/).*)'));
  assert.ok(headerSources.has('/api/(.*)'));
  assert.equal(
    headerSources.get('/((?!api/|assets/).*)')?.[0]?.value,
    'no-cache, no-store, must-revalidate'
  );
});

test('End-to-End API Integration against MongoDB Atlas (isolated test DB)', async (t) => {
  // Replace DB name with tyreflow_erp_test so primary DB stays clean
  const baseUri = process.env.MONGO_URI;
  assert.ok(baseUri, 'MONGO_URI must be set in server/.env');
  const testUri = baseUri.replace('/tyreflow_erp?', '/tyreflow_erp_test?');

  await mongoose.connect(testUri, { serverSelectionTimeoutMS: 12000 });
  await mongoose.connection.db.dropDatabase();
  await ensureMultiTenantMigration();

  const app = createApp();
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));
  const port = server.address().port;
  const baseUrl = `http://127.0.0.1:${port}/api/v1`;

  t.after(async () => {
    await mongoose.connection.db.dropDatabase();
    await mongoose.disconnect();
    await new Promise((resolve) => server.close(resolve));
  });

  async function apiCall(path, { method = 'GET', body, token } = {}) {
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const data = await res.json();
    return { status: res.status, data };
  }

  // 1. Auth status needsSetup = true
  const st1 = await apiCall('/auth/status');
  assert.equal(st1.status, 200);
  assert.equal(st1.data.needsSetup, true);

  // 2. Setup Owner
  const setup = await apiCall('/auth/setup', {
    method: 'POST',
    body: {
      ownerName: 'Test Owner',
      mobile: '9999900001',
      password: 'pass1234',
      shopName: 'Test Tyres',
      state: 'Kerala',
      openingCashBalance: 10000,
      openingBankBalance: 50000,
    },
  });
  assert.equal(setup.status, 201);
  const ownerToken = setup.data.token;
  assert.ok(ownerToken);

  // 3. Create Cashier Staff directly with custom role label & selected permissions -> test RBAC
  const staff = await apiCall('/settings/users', {
    method: 'POST',
    token: ownerToken,
    body: {
      name: 'Cashier One',
      mobile: '9999900002',
      password: 'cash1234',
      role: 'Counter Billing',
      permissions: { applyDiscounts: true },
    },
  });
  assert.equal(staff.status, 201);
  assert.equal(staff.data.user.role, 'Counter Billing');
  assert.equal(staff.data.user.permissions.viewPurchaseCost, false);
  assert.equal(staff.data.user.permissions.applyDiscounts, true);

  const cashierLogin = await apiCall('/auth/login', {
    method: 'POST',
    body: { mobile: '9999900002', password: 'cash1234' },
  });
  assert.equal(cashierLogin.status, 200);
  const cashierToken = cashierLogin.data.token;

  // 4. Create Tyre Product
  const prodRes = await apiCall('/products', {
    method: 'POST',
    token: ownerToken,
    body: {
      name: 'MRF ZVTV Tubeless',
      brand: 'MRF',
      width: 195,
      aspectRatio: 65,
      rim: 15,
      sku: 'MRF-1956515',
      gstRate: 28,
      purchaseCost: 4000,
      sellingPrice: 5600,
      minStockQty: 5,
      openingStock: 4,
    },
  });
  assert.equal(prodRes.status, 201);
  assert.equal(prodRes.data.product.tyreSize, '195/65 R15');
  const productId = prodRes.data.product._id;

  // Verify Cashier cannot see purchaseCost, lastPurchaseCost, or access /purchases
  const cashierProds = await apiCall('/products', { token: cashierToken });
  assert.equal(cashierProds.data.products[0].purchaseCost, undefined);
  assert.equal(cashierProds.data.products[0].lastPurchaseCost, undefined);
  const cashierPur = await apiCall('/purchases', { token: cashierToken });
  assert.equal(cashierPur.status, 403);

  // 5. Create Supplier & Purchase 10 units @ 4000 + 28% GST + 1400 freight = 52600, pay 20000 via Bank Transfer
  const supRes = await apiCall('/suppliers', {
    method: 'POST',
    token: ownerToken,
    body: { name: 'MRF Regional Depot', mobile: '9888877777', state: 'Kerala' },
  });
  assert.equal(supRes.status, 201);
  const supplierId = supRes.data.supplier._id;

  const purRes = await apiCall('/purchases', {
    method: 'POST',
    token: ownerToken,
    body: {
      supplierId,
      taxMode: 'EXCLUSIVE',
      freightCost: 1400,
      paymentMethod: 'Bank Transfer',
      paidAmount: 20000,
      items: [{ productId, qty: 10, purchasePrice: 4000, discount: 0, gstRate: 28 }],
    },
  });
  assert.equal(purRes.status, 201);
  assert.equal(purRes.data.purchase.grandTotal, 52600);
  assert.equal(purRes.data.purchase.balanceDue, 32600);

  // Stock = 4 + 10 = 14; WAC = (4*4000 + 10*4140) / 14 = 4100; lastPurchaseCost = 4140
  const prodAfterPur = await apiCall(`/products/${productId}`, { token: ownerToken });
  assert.equal(prodAfterPur.data.product.currentStock, 14);
  assert.equal(prodAfterPur.data.product.purchaseCost, 4100);
  assert.equal(prodAfterPur.data.product.lastPurchaseCost, 4140);

  // 6. Create Customer & Sale (4 units @ 5600 - 400 disc = 22000 incl 28% GST, paid 12000 Cash)
  const custRes = await apiCall('/customers', {
    method: 'POST',
    token: ownerToken,
    body: { name: 'Kochi Fleet', mobile: '9777766666', type: 'Fleet', state: 'Kerala' },
  });
  assert.equal(custRes.status, 201);
  const customerId = custRes.data.customer._id;

  const saleRes = await apiCall('/sales', {
    method: 'POST',
    token: ownerToken,
    body: {
      customerId,
      customerName: 'Kochi Fleet',
      vehicleRegNo: 'KL 07 AB 1234',
      taxMode: 'INCLUSIVE',
      paymentMethod: 'Cash',
      paidAmount: 12000,
      items: [{ productId, qty: 4, unitPrice: 5600, discount: 400, gstRate: 28 }],
    },
  });
  assert.equal(saleRes.status, 201);
  assert.equal(saleRes.data.sale.grandTotal, 22000);
  assert.equal(saleRes.data.sale.taxableTotal, 17187.5);
  assert.equal(saleRes.data.sale.costTotal, 16400);
  assert.equal(saleRes.data.sale.grossMargin, 787.5);
  assert.equal(saleRes.data.sale.balanceDue, 10000);
  assert.equal(saleRes.data.sale.status, 'Partial');
  const saleId = saleRes.data.sale._id;

  // Verify Cashier cannot see grossMargin or costTotal
  const cashierSale = await apiCall(`/sales/${saleId}`, { token: cashierToken });
  assert.equal(cashierSale.data.sale.costTotal, undefined);
  assert.equal(cashierSale.data.sale.grossMargin, undefined);

  // Stock should be 14 - 4 = 10
  const prodAfterSale = await apiCall(`/products/${productId}`, { token: ownerToken });
  assert.equal(prodAfterSale.data.product.currentStock, 10);

  // 7. Sales Return (1 unit, restock=true, Cash Refund -> 5500)
  const srRes = await apiCall('/sales-returns', {
    method: 'POST',
    token: ownerToken,
    body: {
      saleId,
      reason: 'Wrong Tyre Size Selected',
      refundMode: 'Cash Refund',
      items: [{ productId, returnQty: 1, restock: true }],
    },
  });
  assert.equal(srRes.status, 201);
  assert.equal(srRes.data.salesReturn.grandTotal, 5500);

  // Stock back to 11
  const prodAfterRet = await apiCall(`/products/${productId}`, { token: ownerToken });
  assert.equal(prodAfterRet.data.product.currentStock, 11);

  // 8. Stock Adjustment (-1) -> Stock 10
  const adjRes = await apiCall('/stocks/adjust', {
    method: 'POST',
    token: ownerToken,
    body: { productId, mode: 'SUBTRACT', qty: 1, reason: 'Sample check' },
  });
  assert.equal(adjRes.status, 201);
  assert.equal(adjRes.data.product.currentStock, 10);

  // 9. Customer Receipt (5000 via UPI) -> Bank +5000, Invoice balanceDue = 5000
  const payRes = await apiCall(`/customers/${customerId}/payments`, {
    method: 'POST',
    token: ownerToken,
    body: { amount: 5000, method: 'UPI', reference: 'UPI-123' },
  });
  assert.equal(payRes.status, 201);

  // 10. Expense (1500 Cash)
  const expRes = await apiCall('/expenses', {
    method: 'POST',
    token: ownerToken,
    body: { category: 'Transport', description: 'Tempo freight', amount: 1500, paymentMode: 'Cash' },
  });
  assert.equal(expRes.status, 201);

  // 11. Cash <-> Bank Transfer (5000 CASH -> BANK)
  const trfRes = await apiCall('/reports/cash-bank/transfer', {
    method: 'POST',
    token: ownerToken,
    body: { fromAccount: 'CASH', toAccount: 'BANK', amount: 5000, notes: 'Bank deposit' },
  });
  assert.equal(trfRes.status, 201);
  // Cash: 10000 + 12000 (sale) - 5500 (return) - 1500 (expense) - 5000 (transfer) = 10000
  // Bank: 50000 - 20000 (purchase) + 5000 (cust UPI) + 5000 (transfer) = 40000
  assert.equal(trfRes.data.balances.cashBalance, 10000);
  assert.equal(trfRes.data.balances.bankBalance, 40000);

  // 12. Dashboard Regular GST Profit, Net Worth & Backup Snapshot
  const dash = await apiCall('/dashboard?range=month', { token: ownerToken });
  assert.equal(dash.status, 200);
  assert.equal(dash.data.kpis.cashInHand, 10000);
  assert.equal(dash.data.kpis.bankBalance, 40000);
  // Net Taxable Sales = 17187.50 - 4296.88 = 12890.62; COGS = 16400 - 4100 = 12300; Gross Margin = 590.62
  assert.equal(dash.data.kpis.netTaxableSales, 12890.62);
  assert.equal(dash.data.kpis.cogs, 12300);
  assert.equal(dash.data.kpis.grossProfit, 590.62);
  assert.equal(dash.data.kpis.netProfit, -909.38); // 590.62 - 1500 expense
  // Net Worth = Cash(10000) + Bank(40000) + Stock(10 * 4100 = 41000) + Receivables(5000) - Payables(32600) = 63400
  assert.equal(dash.data.kpis.totalStockValue, 41000);
  assert.equal(dash.data.kpis.netWorth, 63400);

  // 13. Cancel / Void Sale restores stock & reverses cash
  const tempSale = await apiCall('/sales', {
    method: 'POST',
    token: ownerToken,
    body: {
      customerName: 'Walk-in Cash Customer',
      taxMode: 'INCLUSIVE',
      paymentMethod: 'Cash',
      paidAmount: 5600,
      items: [{ productId, qty: 1, unitPrice: 5600, discount: 0, gstRate: 28 }],
    },
  });
  assert.equal(tempSale.status, 201);
  const cancelRes = await apiCall(`/sales/${tempSale.data.sale._id}/cancel`, {
    method: 'POST',
    token: ownerToken,
    body: {},
  });
  assert.equal(cancelRes.status, 200);
  assert.equal(cancelRes.data.sale.status, 'Cancelled');
  const prodAfterCancel = await apiCall(`/products/${productId}`, { token: ownerToken });
  assert.equal(prodAfterCancel.data.product.currentStock, 10);

  // 14. Cancel Purchase deducts stock & reverses bank
  const tempPur = await apiCall('/purchases', {
    method: 'POST',
    token: ownerToken,
    body: {
      supplierId,
      taxMode: 'EXCLUSIVE',
      paymentMethod: 'Bank Transfer',
      paidAmount: 4000,
      items: [{ productId, qty: 2, purchasePrice: 4100, discount: 0, gstRate: 28 }],
    },
  });
  assert.equal(tempPur.status, 201);
  const cancelPurRes = await apiCall(`/purchases/${tempPur.data.purchase._id}/cancel`, {
    method: 'POST',
    token: ownerToken,
    body: {},
  });
  assert.equal(cancelPurRes.status, 200);
  assert.equal(cancelPurRes.data.purchase.status, 'Cancelled');
  const prodAfterPurCancel = await apiCall(`/products/${productId}`, { token: ownerToken });
  assert.equal(prodAfterPurCancel.data.product.currentStock, 10);

  // 15. Opening Balance Payment Invariant (immutable openingBalance)
  const obCust = await apiCall('/customers', {
    method: 'POST',
    token: ownerToken,
    body: { name: 'OB Fleet', mobile: '9666655555', type: 'Fleet', openingBalance: 10000, creditLimit: 25000 },
  });
  assert.equal(obCust.status, 201);
  const obCustId = obCust.data.customer._id;

  const obPay = await apiCall(`/customers/${obCustId}/payments`, {
    method: 'POST',
    token: ownerToken,
    body: { amount: 4000, method: 'Cash', reference: 'OB-PAY-1' },
  });
  assert.equal(obPay.status, 201);
  const obDetail = await apiCall(`/customers/${obCustId}`, { token: ownerToken });
  assert.equal(obDetail.data.customer.openingBalance, 10000);
  assert.equal(obDetail.data.customer.openingBalancePaid, 4000);
  assert.equal(obDetail.data.kpis.totalBilled, 10000);
  assert.equal(obDetail.data.kpis.totalPaid, 4000);
  assert.equal(obDetail.data.kpis.outstandingDue, 6000);

  // 16. Return Credit + Subsequent Payment Invariant
  const creditSale = await apiCall('/sales', {
    method: 'POST',
    token: ownerToken,
    body: {
      customerId: obCustId,
      customerName: 'OB Fleet',
      taxMode: 'INCLUSIVE',
      paymentMethod: 'Credit',
      paidAmount: 0,
      items: [{ productId, qty: 2, unitPrice: 5600, discount: 0, gstRate: 28 }],
    },
  });
  assert.equal(creditSale.status, 201);
  assert.equal(creditSale.data.sale.balanceDue, 11200);
  const creditSaleId = creditSale.data.sale._id;

  const adjRet = await apiCall('/sales-returns', {
    method: 'POST',
    token: ownerToken,
    body: {
      saleId: creditSaleId,
      reason: 'Unused Tyre Exchange',
      refundMode: 'Adjust Against Customer Credit',
      items: [{ productId, returnQty: 1, restock: true }],
    },
  });
  assert.equal(adjRet.status, 201);

  const partPay = await apiCall(`/sales/${creditSaleId}/pay`, {
    method: 'POST',
    token: ownerToken,
    body: { amount: 2000, method: 'UPI', reference: 'PART-1' },
  });
  assert.equal(partPay.status, 200);
  assert.equal(partPay.data.sale.creditNoteAdjusted, 5600);
  assert.equal(partPay.data.sale.balanceDue, 3600);

  // 17. Stock Ledger Integrity Audit (Product.currentStock == SUM(StockLedger.qtyChange))
  const auditRes = await apiCall('/stocks/audit', { token: ownerToken });
  assert.equal(auditRes.status, 200);
  assert.equal(auditRes.data.verified, true);
  assert.equal(auditRes.data.mismatchCount, 0);

  // 18. Split overpayment rejection + cancelled purchase alert exclusion
  const badSplit = await apiCall('/sales', {
    method: 'POST',
    token: ownerToken,
    body: {
      customerName: 'Walk-in Cash Customer',
      taxMode: 'INCLUSIVE',
      paymentMethod: 'Split',
      splitPayments: [
        { method: 'Cash', amount: 4000 },
        { method: 'UPI', amount: 2500 },
      ],
      items: [{ productId, qty: 1, unitPrice: 5600, discount: 0, gstRate: 28 }],
    },
  });
  assert.equal(badSplit.status, 400);

  const alertsRes = await apiCall('/search/alerts', { token: ownerToken });
  assert.equal(alertsRes.status, 200);
  assert.equal(
    (alertsRes.data.alerts || []).some((a) => a.detail.includes(tempPur.data.purchase.purchaseNo)),
    false
  );

  const bkp = await apiCall('/settings/backups', { method: 'POST', token: ownerToken, body: {} });
  assert.equal(bkp.status, 201);
  assert.equal(bkp.data.backup.status, 'Verified');

  // 19. Regression checks: duplicate purchase lines, Credit w/ paidAmount > 0, empty Split, unknown report, RBAC stock cost strip
  const dupPur = await apiCall('/purchases', {
    method: 'POST',
    token: ownerToken,
    body: {
      supplierId,
      taxMode: 'EXCLUSIVE',
      paymentMethod: 'Credit',
      paidAmount: 0,
      items: [
        { productId, qty: 1, purchasePrice: 4100, discount: 0, gstRate: 28 },
        { productId, qty: 2, purchasePrice: 4100, discount: 0, gstRate: 28 },
      ],
    },
  });
  assert.equal(dupPur.status, 201);
  const prodAfterDup = await apiCall(`/products/${productId}`, { token: ownerToken });
  assert.equal(prodAfterDup.data.product.currentStock, 12);

  const cancelDup = await apiCall(`/purchases/${dupPur.data.purchase._id}/cancel`, {
    method: 'POST',
    token: ownerToken,
    body: {},
  });
  assert.equal(cancelDup.status, 200);
  const prodAfterDupCancel = await apiCall(`/products/${productId}`, { token: ownerToken });
  assert.equal(prodAfterDupCancel.data.product.currentStock, 9);

  const badCredit = await apiCall('/sales', {
    method: 'POST',
    token: ownerToken,
    body: {
      customerId: obCustId,
      customerName: 'OB Fleet',
      paymentMethod: 'Credit',
      paidAmount: 500,
      items: [{ productId, qty: 1, unitPrice: 5600, discount: 0, gstRate: 28 }],
    },
  });
  assert.equal(badCredit.status, 400);

  const emptySplit = await apiCall('/sales', {
    method: 'POST',
    token: ownerToken,
    body: {
      customerName: 'Walk-in Cash Customer',
      paymentMethod: 'Split',
      splitPayments: [],
      items: [{ productId, qty: 1, unitPrice: 5600, discount: 0, gstRate: 28 }],
    },
  });
  assert.equal(emptySplit.status, 400);

  const cashierStockHist = await apiCall('/stocks/history', { token: cashierToken });
  assert.equal(cashierStockHist.status, 200);
  assert.equal(cashierStockHist.data.entries[0]?.unitCost, undefined);

  const badReport = await apiCall('/reports?type=nonexistent', { token: ownerToken });
  assert.equal(badReport.status, 400);

  const auditAfter = await apiCall('/stocks/audit', { token: ownerToken });
  assert.equal(auditAfter.status, 200);
  assert.equal(auditAfter.data.verified, true);

  // 20. Direct Staff Role & Permission lifecycle: Owner protection, non-Owner guard, direct custom role & permission edits
  const ownerId = setup.data.user._id;
  const demoteLastOwner = await apiCall(`/settings/users/${ownerId}`, {
    method: 'PUT',
    token: ownerToken,
    body: { role: 'Counter Billing' },
  });
  assert.equal(demoteLastOwner.status, 400);

  const mgrRes = await apiCall('/settings/users', {
    method: 'POST',
    token: ownerToken,
    body: {
      name: 'Branch Admin',
      mobile: '9999900003',
      password: 'mgr1234',
      role: 'Shop Supervisor',
      permissions: { viewPurchaseCost: true, viewProfitMargins: true, editStock: true, manageUsers: true, applyDiscounts: true },
    },
  });
  assert.equal(mgrRes.status, 201);
  const mgrId = mgrRes.data.user._id;

  const mgrLogin = await apiCall('/auth/login', {
    method: 'POST',
    body: { mobile: '9999900003', password: 'mgr1234' },
  });
  const mgrToken = mgrLogin.data.token;
  assert.equal(mgrLogin.data.user.role, 'Shop Supervisor');
  assert.equal(mgrLogin.data.user.permissions.applyDiscounts, true);

  const mgrCreateOwner = await apiCall('/settings/users', {
    method: 'POST',
    token: mgrToken,
    body: { name: 'Rogue Owner', mobile: '9999900004', password: 'pass1234', role: 'Owner' },
  });
  assert.equal(mgrCreateOwner.status, 403);

  const mgrEditOwner = await apiCall(`/settings/users/${ownerId}`, {
    method: 'PUT',
    token: mgrToken,
    body: { name: 'Hacked' },
  });
  assert.equal(mgrEditOwner.status, 403);

  const demoteMgr = await apiCall(`/settings/users/${mgrId}`, {
    method: 'PUT',
    token: ownerToken,
    body: {
      role: 'Counter Billing',
      permissions: { viewPurchaseCost: false, manageUsers: false },
    },
  });
  assert.equal(demoteMgr.status, 200);
  assert.equal(demoteMgr.data.user.role, 'Counter Billing');
  assert.equal(demoteMgr.data.user.permissions.viewPurchaseCost, false);
  assert.equal(demoteMgr.data.user.permissions.manageUsers, false);

  // 21. 500-prevention edge cases: invalid JSON, invalid ObjectId, invalid date, missing backup
  const badJsonRes = await fetch(`${baseUrl}/expenses`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerToken}` },
    body: '{bad json',
  });
  assert.equal(badJsonRes.status, 400);

  const badIdRes = await apiCall('/products/not-an-object-id', { token: ownerToken });
  assert.equal(badIdRes.status, 400);

  const badDateExp = await apiCall('/expenses', {
    method: 'POST',
    token: ownerToken,
    body: { category: 'Other', description: 'Bad date test', amount: 100, date: 'not-a-date' },
  });
  assert.equal(badDateExp.status, 400);

  const badDateRpt = await apiCall('/reports?type=daily-sales&from=not-a-date', { token: ownerToken });
  assert.equal(badDateRpt.status, 400);

  const missingRestore = await apiCall('/settings/backups/64b146699839fe94e477ffff/restore', {
    method: 'POST',
    token: ownerToken,
    body: {},
  });
  assert.equal(missingRestore.status, 404);

  // 22. Role-based data isolation: dashboard, reports, and profit-only netMargin
  const cashierDash = await apiCall('/dashboard?range=month', { token: cashierToken });
  assert.equal(cashierDash.status, 200);
  assert.equal(cashierDash.data.kpis.cashInHand, null);
  assert.equal(cashierDash.data.kpis.bankBalance, null);
  assert.equal(cashierDash.data.kpis.bankAccountName, null);
  assert.equal(cashierDash.data.kpis.netWorth, null);
  assert.equal(cashierDash.data.kpis.grossProfit, null);
  assert.equal(cashierDash.data.kpis.totalStockValue, null);
  assert.deepEqual(cashierDash.data.charts.monthlySeries, []);

  for (const restrictedType of ['cash-bank', 'monthly-sales', 'purchase', 'profit', 'supplier-outstanding']) {
    const deniedRpt = await apiCall(`/reports?type=${restrictedType}`, { token: cashierToken });
    assert.equal(deniedRpt.status, 403, `Expected 403 for cashier on report=${restrictedType}`);
  }

  const cashierStockRpt = await apiCall('/reports?type=stock', { token: cashierToken });
  assert.equal(cashierStockRpt.status, 200);
  assert.equal(
    (cashierStockRpt.data.kpis || []).some((k) => k.label === 'Stock Value (Cost)'),
    false
  );
  assert.equal(
    (cashierStockRpt.data.columns || []).some((c) => c.key === 'purchaseCost'),
    false
  );

  // Profit-only user (viewProfitMargins: true, viewPurchaseCost: false) sees netMargin without costTotal
  const customPermRes = await apiCall(`/settings/users/${mgrId}`, {
    method: 'PUT',
    token: ownerToken,
    body: {
      permissions: {
        viewPurchaseCost: false,
        viewProfitMargins: true,
        editStock: false,
        applyDiscounts: false,
        manageUsers: false,
        manageBackups: false,
        deleteTransactions: false,
      },
    },
  });
  assert.equal(customPermRes.status, 200);

  const profitOnlySales = await apiCall('/sales', { token: mgrToken });
  assert.equal(profitOnlySales.status, 200);
  assert.ok(profitOnlySales.data.sales.length > 0);
  assert.equal(profitOnlySales.data.sales[0].costTotal, undefined);
  assert.equal(typeof profitOnlySales.data.sales[0].netMargin, 'number');

  // 23. Multi-Company Registration & Isolation
  const dupCompanyRes = await apiCall('/auth/register-company', {
    method: 'POST',
    body: {
      ownerName: 'Duplicate Owner',
      mobile: '9999900001',
      password: 'beta1234',
      shopName: 'Duplicate Tyres',
      state: 'Karnataka',
    },
  });
  assert.equal(dupCompanyRes.status, 409);

  const betaReg = await apiCall('/auth/register-company', {
    method: 'POST',
    body: {
      ownerName: 'Beta Owner',
      mobile: '9999900077',
      password: 'beta1234',
      shopName: 'Beta Tyres',
      state: 'Karnataka',
      openingCashBalance: 5000,
      openingBankBalance: 15000,
    },
  });
  assert.equal(betaReg.status, 201);
  const betaToken = betaReg.data.token;
  assert.ok(betaToken);
  assert.equal(betaReg.data.profile.shopName, 'Beta Tyres');

  const [betaProds, betaSales, betaCusts, betaSups, betaUsers, betaDash] = await Promise.all([
    apiCall('/products', { token: betaToken }),
    apiCall('/sales', { token: betaToken }),
    apiCall('/customers', { token: betaToken }),
    apiCall('/suppliers', { token: betaToken }),
    apiCall('/settings/users', { token: betaToken }),
    apiCall('/dashboard?range=month', { token: betaToken }),
  ]);
  assert.equal(betaProds.status, 200);
  assert.equal(betaProds.data.products.length, 0);
  assert.equal(betaSales.status, 200);
  assert.equal(betaSales.data.sales.length, 0);
  assert.equal(betaCusts.status, 200);
  assert.equal(betaCusts.data.customers.length, 0);
  assert.equal(betaSups.status, 200);
  assert.equal(betaSups.data.suppliers.length, 0);
  assert.equal(betaUsers.status, 200);
  assert.equal(betaUsers.data.users.length, 1);
  assert.equal(betaDash.status, 200);
  assert.equal(betaDash.data.kpis.cashInHand, 5000);
  assert.equal(betaDash.data.kpis.bankBalance, 15000);

  // Cross-company access must return 404
  const [xProd, xSale, xCust, xSup, xUser] = await Promise.all([
    apiCall(`/products/${productId}`, { token: betaToken }),
    apiCall(`/sales/${saleId}`, { token: betaToken }),
    apiCall(`/customers/${customerId}`, { token: betaToken }),
    apiCall(`/suppliers/${supplierId}`, { token: betaToken }),
    apiCall(`/settings/users/${ownerId}`, { method: 'PUT', token: betaToken, body: { name: 'Cross Hack' } }),
  ]);
  assert.equal(xProd.status, 404);
  assert.equal(xSale.status, 404);
  assert.equal(xCust.status, 404);
  assert.equal(xSup.status, 404);
  assert.equal(xUser.status, 404);

  // Beta can create product with identical SKU and independent Sale counter without duplicate key error
  const betaProdRes = await apiCall('/products', {
    method: 'POST',
    token: betaToken,
    body: {
      name: 'Beta MRF ZVTV',
      brand: 'MRF',
      tyreSize: '195/65 R15',
      sku: 'MRF-1956515',
      gstRate: 28,
      purchaseCost: 3900,
      sellingPrice: 5400,
      minStockQty: 2,
      openingStock: 6,
    },
  });
  assert.equal(betaProdRes.status, 201);
  const betaProductId = betaProdRes.data.product._id;

  const betaSaleRes = await apiCall('/sales', {
    method: 'POST',
    token: betaToken,
    body: {
      customerName: 'Beta Walk-in',
      taxMode: 'INCLUSIVE',
      paymentMethod: 'Cash',
      paidAmount: 5400,
      items: [{ productId: betaProductId, qty: 1, unitPrice: 5400, discount: 0, gstRate: 28 }],
    },
  });
  assert.equal(betaSaleRes.status, 201);
  assert.ok(betaSaleRes.data.sale.invoiceNo.endsWith('-0001'));

  // Beta backup exports ONLY Beta's data, and Company 1 remains completely intact
  const betaBkp = await apiCall('/settings/backups', { method: 'POST', token: betaToken, body: {} });
  assert.equal(betaBkp.status, 201);
  assert.equal(betaBkp.data.backup.collectionCounts.users, 1);
  assert.equal(betaBkp.data.backup.collectionCounts.products, 1);
  assert.equal(betaBkp.data.backup.collectionCounts.sales, 1);
  assert.equal(betaBkp.data.backup.collectionCounts.customers, 0);
  assert.equal(betaBkp.data.backup.collectionCounts.suppliers, 0);

  const betaBkpDl = await apiCall(`/settings/backups/${betaBkp.data.backup._id}/download`, { token: betaToken });
  assert.equal(betaBkpDl.status, 200);
  assert.equal(betaBkpDl.data.data.businessProfile.shopName, 'Beta Tyres');
  assert.equal(betaBkpDl.data.data.products.length, 1);
  assert.equal(betaBkpDl.data.data.sales.length, 1);

  const c1ProdCheck = await apiCall(`/products/${productId}`, { token: ownerToken });
  assert.equal(c1ProdCheck.status, 200);
  const c1SaleCheck = await apiCall(`/sales/${saleId}`, { token: ownerToken });
  assert.equal(c1SaleCheck.status, 200);

  // 24. Cloudinary Upload Validation & Image Metadata
  async function uploadCall({ token, folder, fileBlob, filename }) {
    const form = new FormData();
    if (folder !== undefined) form.append('folder', folder);
    if (fileBlob) form.append('image', fileBlob, filename || 'test.png');
    const res = await fetch(`${baseUrl}/uploads/image`, {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: form,
    });
    const data = await res.json();
    return { status: res.status, data };
  }

  const tinyPng = new Blob([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])], {
    type: 'image/png',
  });

  // Unauthenticated upload -> 401
  const upUnauth = await uploadCall({ folder: 'products', fileBlob: tinyPng, filename: 'tyre.png' });
  assert.equal(upUnauth.status, 401);

  // Cashier lacks editStock & manageUsers -> 403 on products and logos
  const upCashierProd = await uploadCall({
    token: cashierToken,
    folder: 'products',
    fileBlob: tinyPng,
    filename: 'tyre.png',
  });
  assert.equal(upCashierProd.status, 403);

  const upCashierLogo = await uploadCall({
    token: cashierToken,
    folder: 'logos',
    fileBlob: tinyPng,
    filename: 'logo.png',
  });
  assert.equal(upCashierLogo.status, 403);

  // Invalid MIME & missing file -> 400
  const upBadMime = await uploadCall({
    token: cashierToken,
    folder: 'avatars',
    fileBlob: new Blob(['plain text'], { type: 'text/plain' }),
    filename: 'notes.txt',
  });
  assert.equal(upBadMime.status, 400);

  const upMissingFile = await uploadCall({
    token: cashierToken,
    folder: 'avatars',
  });
  assert.equal(upMissingFile.status, 400);

  // Self-service profile update as Cashier preserves avatarUrl & avatarPublicId
  const avatarUrl = 'https://res.cloudinary.com/demo/image/upload/v1700000000/tyreflow/avatars/cashier.webp';
  const avatarPublicId = 'tyreflow/avatars/cashier';
  const myProfRes = await apiCall('/auth/me/profile', {
    method: 'PUT',
    token: cashierToken,
    body: {
      name: 'Cashier Updated',
      avatarUrl,
      avatarPublicId,
    },
  });
  assert.equal(myProfRes.status, 200);
  assert.equal(myProfRes.data.user.name, 'Cashier Updated');
  assert.equal(myProfRes.data.user.avatarUrl, avatarUrl);
  assert.equal(myProfRes.data.user.avatarPublicId, avatarPublicId);

  const cashierMe = await apiCall('/auth/me', { token: cashierToken });
  assert.equal(cashierMe.status, 200);
  assert.equal(cashierMe.data.user.avatarUrl, avatarUrl);

  // Product create & update preserve imageUrl & imagePublicId
  const img1Url = 'https://res.cloudinary.com/demo/image/upload/v1700000000/tyreflow/products/tyre1.webp';
  const img1Id = 'tyreflow/products/tyre1';
  const imgProdCreate = await apiCall('/products', {
    method: 'POST',
    token: ownerToken,
    body: {
      name: 'Apollo Alnac 4G',
      brand: 'Apollo',
      tyreSize: '205/55 R16',
      sku: 'APO-2055516-IMG',
      gstRate: 28,
      purchaseCost: 4500,
      sellingPrice: 6200,
      imageUrl: img1Url,
      imagePublicId: img1Id,
    },
  });
  assert.equal(imgProdCreate.status, 201);
  assert.equal(imgProdCreate.data.product.imageUrl, img1Url);
  assert.equal(imgProdCreate.data.product.imagePublicId, img1Id);

  const img2Url = 'https://res.cloudinary.com/demo/image/upload/v1700000000/tyreflow/products/tyre2.webp';
  const img2Id = 'tyreflow/products/tyre2';
  const imgProdUpdate = await apiCall(`/products/${imgProdCreate.data.product._id}`, {
    method: 'PUT',
    token: ownerToken,
    body: {
      imageUrl: img2Url,
      imagePublicId: img2Id,
    },
  });
  assert.equal(imgProdUpdate.status, 200);
  assert.equal(imgProdUpdate.data.product.imageUrl, img2Url);
  assert.equal(imgProdUpdate.data.product.imagePublicId, img2Id);

  // Settings profile update preserves logoUrl & logoPublicId
  const logoUrl = 'https://res.cloudinary.com/demo/image/upload/v1700000000/tyreflow/logos/shop-logo.webp';
  const logoPublicId = 'tyreflow/logos/shop-logo';
  const profLogoRes = await apiCall('/settings/profile', {
    method: 'PUT',
    token: ownerToken,
    body: {
      logoUrl,
      logoPublicId,
    },
  });
  assert.equal(profLogoRes.status, 200);
  assert.equal(profLogoRes.data.profile.logoUrl, logoUrl);
  assert.equal(profLogoRes.data.profile.logoPublicId, logoPublicId);

  const profCheck = await apiCall('/settings/profile', { token: ownerToken });
  assert.equal(profCheck.status, 200);
  assert.equal(profCheck.data.profile.logoUrl, logoUrl);
  assert.equal(profCheck.data.profile.logoPublicId, logoPublicId);

  // 25. Vercel Serverless Readiness: DB snapshotJson backup/restore without disk file, cron auth, Cache-Control headers
  const healthRes = await fetch(`${baseUrl}/health`);
  assert.equal(healthRes.status, 200);
  assert.ok((healthRes.headers.get('cache-control') || '').includes('no-store'));
  assert.ok((healthRes.headers.get('vary') || '').toLowerCase().includes('authorization'));

  // Create Beta backup, verify snapshotJson is stored in MongoDB, delete local disk file, create extra product, then restore from DB snapshotJson
  const betaSnapBkp = await apiCall('/settings/backups', { method: 'POST', token: betaToken, body: {} });
  assert.equal(betaSnapBkp.status, 201);
  assert.equal(betaSnapBkp.data.backup.snapshotJson, undefined);
  const betaSnapId = betaSnapBkp.data.backup._id;

  const storedBkpDoc = await BackupRecord.findById(betaSnapId).select('+snapshotJson').lean();
  assert.ok(storedBkpDoc?.snapshotJson && storedBkpDoc.snapshotJson.includes('Beta Tyres'));

  const backupFilePath = path.resolve(
    process.cwd(),
    process.env.BACKUP_DIR || './backups',
    path.basename(betaSnapBkp.data.backup.fileName)
  );
  await fs.unlink(backupFilePath).catch(() => {});

  const extraBetaProd = await apiCall('/products', {
    method: 'POST',
    token: betaToken,
    body: {
      name: 'Temp Post-Backup Tyre',
      brand: 'CEAT',
      tyreSize: '185/65 R15',
      sku: 'CEAT-TEMP-BKP',
      gstRate: 28,
      purchaseCost: 3000,
      sellingPrice: 4200,
    },
  });
  assert.equal(extraBetaProd.status, 201);

  const betaDlFromDb = await apiCall(`/settings/backups/${betaSnapId}/download`, { token: betaToken });
  assert.equal(betaDlFromDb.status, 200);
  assert.equal(betaDlFromDb.data.data.products.length, 1);

  const betaRestoreFromDb = await apiCall(`/settings/backups/${betaSnapId}/restore`, {
    method: 'POST',
    token: betaToken,
    body: {},
  });
  assert.equal(betaRestoreFromDb.status, 200);
  assert.equal(betaRestoreFromDb.data.restored, true);

  const betaProdsAfterRestore = await apiCall('/products', { token: betaToken });
  assert.equal(betaProdsAfterRestore.status, 200);
  assert.equal(betaProdsAfterRestore.data.products.length, 1);

  // Cron route security: 401 on missing/bad CRON_SECRET, 200 on valid Bearer CRON_SECRET
  const prevCronSecret = process.env.CRON_SECRET;
  process.env.CRON_SECRET = 'test-cron-secret-xyz';
  try {
    const cronUnauth = await fetch(`${baseUrl}/cron/backups`);
    assert.equal(cronUnauth.status, 401);

    const cronWrong = await fetch(`${baseUrl}/cron/backups`, {
      headers: { Authorization: 'Bearer wrong-secret' },
    });
    assert.equal(cronWrong.status, 401);

    const cronOk = await fetch(`${baseUrl}/cron/backups`, {
      headers: { Authorization: 'Bearer test-cron-secret-xyz' },
    });
    assert.equal(cronOk.status, 200);
    const cronData = await cronOk.json();
    assert.equal(cronData.ok, true);
    assert.ok(cronData.processed >= 1);
  } finally {
    if (prevCronSecret === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = prevCronSecret;
  }

  // Verify Vercel Express service entrypoint exports default callable app and serves /api/v1/health
  const { default: vercelExpressApp } = await import('../src/vercel.js');
  assert.equal(typeof vercelExpressApp, 'function');
  const vercelServer = http.createServer(vercelExpressApp);
  await new Promise((resolve) => vercelServer.listen(0, '127.0.0.1', resolve));
  try {
    const vAddr = vercelServer.address();
    const vRes = await fetch(`http://127.0.0.1:${vAddr.port}/api/v1/health`);
    assert.equal(vRes.status, 200);
    const vData = await vRes.json();
    assert.equal(vData.ok, true);
  } finally {
    await new Promise((resolve) => vercelServer.close(resolve));
  }
});
