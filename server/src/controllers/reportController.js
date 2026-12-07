import mongoose from 'mongoose';
import { z } from 'zod';
import { Sale } from '../models/Sale.js';
import { SalesReturn } from '../models/SalesReturn.js';
import { Purchase } from '../models/Purchase.js';
import { Product } from '../models/Product.js';
import { Customer } from '../models/Customer.js';
import { Supplier } from '../models/Supplier.js';
import { Expense } from '../models/Expense.js';
import { CashBankEntry } from '../models/CashBankEntry.js';
import { getLiveCashBankBalances, recordCashBankEntry } from '../utils/cashBank.js';
import { round2 } from '../utils/gst.js';
import { AppError, asyncHandler } from '../middleware/errorHandler.js';
import { hasPermission } from '../middleware/auth.js';
import { parseDateSafe, parseQueryDateRange, runInTransaction } from '../utils/dbHelpers.js';

function formatINRSimple(val) {
  return '₹' + Number(val || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
}

function parseDateBounds(from, to) {
  return parseQueryDateRange(from, to);
}

/**
 * GET /api/v1/reports?type=...&from=...&to=...
 */
export const getReport = asyncHandler(async (req, res) => {
  const { type = 'daily-sales', from = '', to = '' } = req.query;
  const dateRange = parseDateBounds(from, to);
  const companyId = req.companyId;
  const companyObjId = new mongoose.Types.ObjectId(companyId);

  const canCost = hasPermission(req.user, 'viewPurchaseCost');
  const canProfit = hasPermission(req.user, 'viewProfitMargins');

  if (type === 'purchase' && !canCost) {
    throw new AppError('Permission denied for purchase report', 403);
  }
  if (type === 'profit' && !canProfit) {
    throw new AppError('Permission denied for profit report', 403);
  }
  if (type === 'supplier-outstanding' && !canCost) {
    throw new AppError('Permission denied for supplier outstanding report', 403);
  }
  if ((type === 'monthly-sales' || type === 'cash-bank') && !canCost && !canProfit) {
    throw new AppError('Permission denied for this financial report', 403);
  }

  if (type === 'daily-sales') {
    const match = { company: companyId, status: { $ne: 'Cancelled' } };
    if (dateRange) match.date = dateRange;
    const sales = await Sale.find(match).sort({ date: -1 }).lean();
    const canProfit = hasPermission(req.user, 'viewProfitMargins');
    const gross = round2(sales.reduce((s, x) => s + x.grandTotal, 0));
    const collected = round2(sales.reduce((s, x) => s + x.paidAmount, 0));
    const pending = round2(sales.reduce((s, x) => s + x.balanceDue, 0));
    return res.json({
      type,
      title: 'Daily Sales Report',
      kpis: [
        { label: 'Total Invoices', value: `${sales.length} Bills` },
        { label: 'Gross Sales (incl. GST)', value: gross, isCurrency: true },
        { label: 'Amount Collected', value: collected, isCurrency: true, tone: 'success' },
        { label: 'Credit / Pending', value: pending, isCurrency: true, tone: 'warning' },
      ],
      columns: canProfit
        ? ['Invoice No.', 'Date', 'Customer', 'Taxable (₹)', 'GST (₹)', 'Margin (₹)', 'Total (₹)']
        : ['Invoice No.', 'Date', 'Customer', 'Tyres / Items', 'Payment', 'Total (₹)'],
      rows: sales.map((s) =>
        canProfit
          ? [
              s.invoiceNo,
              new Date(s.date).toLocaleDateString('en-IN'),
              s.customerName,
              s.taxableTotal,
              s.gstTotal,
              round2((s.taxableTotal || 0) - (s.costTotal || 0)),
              s.grandTotal,
            ]
          : [
              s.invoiceNo,
              new Date(s.date).toLocaleDateString('en-IN'),
              s.customerName,
              s.items.map((i) => `${i.qty} x ${i.name} ${i.tyreSize || ''}`.trim()).join(', '),
              s.paymentMethod,
              s.grandTotal,
            ]
      ),
    });
  }

  if (type === 'monthly-sales') {
    const match = { company: companyObjId, status: { $ne: 'Cancelled' } };
    if (dateRange) match.date = dateRange;
    const agg = await Sale.aggregate([
      { $match: match },
      {
        $group: {
          _id: { year: { $year: '$date' }, month: { $month: '$date' } },
          invoices: { $sum: 1 },
          taxable: { $sum: '$taxableTotal' },
          gst: { $sum: '$gstTotal' },
          total: { $sum: '$grandTotal' },
          tyres: {
            $sum: {
              $sum: {
                $map: {
                  input: '$items',
                  as: 'it',
                  in: { $cond: [{ $eq: ['$$it.isService', true] }, 0, '$$it.qty'] },
                },
              },
            },
          },
        },
      },
      { $sort: { '_id.year': -1, '_id.month': -1 } },
    ]);

    const totalBills = agg.reduce((s, r) => s + r.invoices, 0);
    const totalRev = round2(agg.reduce((s, r) => s + r.total, 0));
    const totalGst = round2(agg.reduce((s, r) => s + r.gst, 0));
    const avgBill = totalBills > 0 ? round2(totalRev / totalBills) : 0;

    return res.json({
      type,
      title: 'Monthly Sales Report',
      kpis: [
        { label: 'Total Bills', value: `${totalBills} Bills` },
        { label: 'Total Revenue', value: totalRev, isCurrency: true },
        { label: 'GST Collected', value: totalGst, isCurrency: true },
        { label: 'Avg Bill Value', value: avgBill, isCurrency: true },
      ],
      columns: ['Month / Year', 'Invoices', 'Tyres Sold', 'Taxable Value (₹)', 'GST (₹)', 'Net Total (₹)'],
      rows: agg.map((r) => {
        const label = new Date(r._id.year, r._id.month - 1, 1).toLocaleString('en-IN', {
          month: 'short',
          year: 'numeric',
        });
        return [label, r.invoices, `${r.tyres} units`, round2(r.taxable), round2(r.gst), round2(r.total)];
      }),
    });
  }

  if (type === 'purchase') {
    const match = { company: companyId, status: { $ne: 'Cancelled' } };
    if (dateRange) match.date = dateRange;
    const purchases = await Purchase.find(match).sort({ date: -1 }).lean();
    const totalPur = round2(purchases.reduce((s, p) => s + p.grandTotal, 0));
    const paid = round2(purchases.reduce((s, p) => s + p.paidAmount, 0));
    const due = round2(purchases.reduce((s, p) => s + p.balanceDue, 0));
    return res.json({
      type,
      title: 'Purchase Report',
      kpis: [
        { label: 'Purchase Bills', value: `${purchases.length} Bills` },
        { label: 'Total Purchase', value: totalPur, isCurrency: true },
        { label: 'Paid to Suppliers', value: paid, isCurrency: true, tone: 'success' },
        { label: 'Payables Due', value: due, isCurrency: true, tone: 'danger' },
      ],
      columns: ['PO / Bill No.', 'Date', 'Supplier', 'Qty', 'Status', 'Total (₹)'],
      rows: purchases.map((p) => [
        p.purchaseNo,
        new Date(p.date).toLocaleDateString('en-IN'),
        p.supplierName,
        `${p.items.reduce((a, b) => a + b.qty, 0)} units`,
        p.status,
        p.grandTotal,
      ]),
    });
  }

  if (type === 'profit') {
    const match = { company: companyId, status: { $ne: 'Cancelled' } };
    if (dateRange) match.date = dateRange;
    const retMatch = dateRange ? { company: companyId, date: dateRange } : { company: companyId };
    const [sales, returns, expenses] = await Promise.all([
      Sale.find(match).lean(),
      SalesReturn.find(retMatch).lean(),
      Expense.find(retMatch).lean(),
    ]);

    const byProd = new Map();
    let netTaxableSales = 0;
    let totalCogs = 0;

    for (const s of sales) {
      netTaxableSales += s.taxableTotal;
      for (const it of s.items || []) {
        const key = it.product ? it.product.toString() : it.name;
        const itemCost = Number(it.costAtSale || 0) * it.qty;
        totalCogs += itemCost;
        const curr = byProd.get(key) || {
          name: `${it.name} ${it.tyreSize || ''}`.trim(),
          qty: 0,
          costSum: 0,
          taxableSum: 0,
        };
        curr.qty += it.qty;
        curr.costSum += itemCost;
        curr.taxableSum += Number(it.taxableAmount || 0);
        byProd.set(key, curr);
      }
    }

    for (const r of returns) {
      netTaxableSales -= Number(r.taxableTotal || 0);
      totalCogs -= Number(r.costTotal || 0);
      for (const it of r.items || []) {
        const key = it.product ? it.product.toString() : it.name;
        const curr = byProd.get(key);
        if (curr) {
          const avgUnitCost = curr.qty > 0 ? curr.costSum / curr.qty : 0;
          curr.qty = Math.max(0, curr.qty - it.returnQty);
          curr.taxableSum = Math.max(0, curr.taxableSum - Number(it.taxableAmount || 0));
          if (it.restock) {
            curr.costSum = Math.max(0, curr.costSum - avgUnitCost * it.returnQty);
          }
        }
      }
    }

    netTaxableSales = round2(netTaxableSales);
    totalCogs = round2(Math.max(0, totalCogs));
    const grossProfit = round2(netTaxableSales - totalCogs);
    const totalExpenses = round2(expenses.reduce((s, e) => s + e.amount, 0));
    const netProfit = round2(grossProfit - totalExpenses);
    const avgMargin = netTaxableSales > 0 ? round2((grossProfit / netTaxableSales) * 100) : 0;

    return res.json({
      type,
      title: 'Profit & Margin Report (Excl. GST)',
      kpis: [
        { label: 'Net Taxable Sales', value: netTaxableSales, isCurrency: true },
        { label: 'Cost of Goods (COGS)', value: totalCogs, isCurrency: true },
        { label: 'Gross Margin', value: `${formatINRSimple(grossProfit)} (${avgMargin}%)` },
        { label: 'Net Profit (After Expenses)', value: netProfit, isCurrency: true, tone: netProfit >= 0 ? 'success' : 'danger' },
      ],
      columns: ['Product / Tyre', 'Net Qty', 'Avg Cost Excl GST (₹)', 'Avg Sell Excl GST (₹)', 'Margin %', 'Total Margin (₹)'],
      rows: Array.from(byProd.values())
        .filter((r) => r.qty > 0)
        .map((r) => {
          const avgCost = r.qty > 0 ? round2(r.costSum / r.qty) : 0;
          const avgSell = r.qty > 0 ? round2(r.taxableSum / r.qty) : 0;
          const profit = round2(r.taxableSum - r.costSum);
          const margin = r.taxableSum > 0 ? round2((profit / r.taxableSum) * 100) : 0;
          return [r.name, `${r.qty} units`, avgCost, avgSell, `${margin}%`, profit];
        }),
    });
  }

  if (type === 'stock') {
    const products = await Product.find({ company: companyId, isService: false, active: true }).sort({ brand: 1, name: 1 }).lean();
    const canCost = hasPermission(req.user, 'viewPurchaseCost');
    const totalUnits = products.reduce((s, p) => s + p.currentStock, 0);
    const costVal = canCost ? round2(products.reduce((s, p) => s + p.currentStock * (p.purchaseCost || 0), 0)) : 0;
    const retailVal = round2(products.reduce((s, p) => s + p.currentStock * p.sellingPrice, 0));

    return res.json({
      type,
      title: 'Stock Valuation Report',
      kpis: [
        { label: 'Total SKUs', value: `${products.length} SKUs` },
        { label: 'Units in Stock', value: `${totalUnits} Tyres` },
        ...(canCost ? [{ label: 'Stock Value (Cost)', value: costVal, isCurrency: true }] : []),
        { label: 'Est. Retail Value', value: retailVal, isCurrency: true },
      ],
      columns: canCost
        ? ['SKU', 'Brand & Tyre Size', 'In Stock', 'Cost / Unit (₹)', 'Sell Price (₹)', 'Stock Value (₹)']
        : ['SKU', 'Brand & Tyre Size', 'In Stock', 'Sell Price (₹)', 'Retail Value (₹)'],
      rows: products.map((p) =>
        canCost
          ? [
              p.sku,
              `${p.name} ${p.tyreSize || ''}`.trim(),
              `${p.currentStock} units`,
              p.purchaseCost,
              p.sellingPrice,
              round2(p.currentStock * p.purchaseCost),
            ]
          : [
              p.sku,
              `${p.name} ${p.tyreSize || ''}`.trim(),
              `${p.currentStock} units`,
              p.sellingPrice,
              round2(p.currentStock * p.sellingPrice),
            ]
      ),
    });
  }

  if (type === 'low-stock') {
    const low = await Product.find({
      company: companyId,
      isService: false,
      active: true,
      $expr: { $lte: ['$currentStock', '$minStockQty'] },
    })
      .sort({ currentStock: 1 })
      .lean();
    const critical = low.filter((p) => p.currentStock <= 2).length;
    const suggestedTotal = low.reduce((s, p) => s + Math.max(0, p.minStockQty * 2 - p.currentStock), 0);
    const canCostLow = hasPermission(req.user, 'viewPurchaseCost');
    const estCost = canCostLow
      ? round2(low.reduce((s, p) => s + Math.max(0, p.minStockQty * 2 - p.currentStock) * (p.purchaseCost || 0), 0))
      : null;

    return res.json({
      type,
      title: 'Low Stock Report',
      kpis: [
        { label: 'Critical (0–2)', value: `${critical} SKUs` },
        { label: 'Low Stock SKUs', value: `${low.length} SKUs` },
        { label: 'Suggested Reorder', value: `${suggestedTotal} Tyres` },
        ...(canCostLow ? [{ label: 'Est. Reorder Cost', value: estCost, isCurrency: true }] : []),
      ],
      columns: ['SKU', 'Tyre Size & Model', 'Current Qty', 'Min Level', 'Suggested Order', 'Rack'],
      rows: low.map((p) => [
        p.sku,
        `${p.name} ${p.tyreSize || ''}`.trim(),
        `${p.currentStock} units`,
        `${p.minStockQty} units`,
        `${Math.max(0, p.minStockQty * 2 - p.currentStock)} units`,
        p.rackLocation || '—',
      ]),
    });
  }

  if (type === 'customer-outstanding') {
    const customers = await Customer.find({ company: companyId, active: true }).lean();
    const salesDue = await Sale.aggregate([
      { $match: { company: companyObjId, status: { $ne: 'Cancelled' }, balanceDue: { $gt: 0 }, customer: { $ne: null } } },
      {
        $group: {
          _id: '$customer',
          due: { $sum: '$balanceDue' },
          lastBill: { $max: '$date' },
        },
      },
    ]);
    const dueMap = new Map(salesDue.filter((d) => d._id).map((d) => [d._id.toString(), d]));
    const rows = customers
      .map((c) => {
        const d = dueMap.get(c._id.toString());
        const openingDue = Math.max(0, (c.openingBalance || 0) - (c.openingBalancePaid || 0));
        const balance = round2(Math.max(0, (d?.due || 0) + openingDue - (c.advanceBalance || 0)));
        return { c, balance, lastBill: d?.lastBill || null };
      })
      .filter((x) => x.balance > 0)
      .sort((a, b) => b.balance - a.balance);

    const totalReceivables = round2(rows.reduce((s, r) => s + r.balance, 0));
    return res.json({
      type,
      title: 'Customer Outstanding Report',
      kpis: [
        { label: 'Customers with Due', value: `${rows.length} Accounts` },
        { label: 'Total Receivables', value: totalReceivables, isCurrency: true, tone: 'danger' },
        { label: 'Fleet Accounts', value: `${rows.filter((r) => r.c.type === 'Fleet').length} Accounts` },
        { label: 'Retail/Garage Due', value: `${rows.filter((r) => r.c.type !== 'Fleet').length} Accounts` },
      ],
      columns: ['Customer Name', 'Mobile', 'Type', 'Last Bill Date', 'Credit Limit (₹)', 'Balance Due (₹)'],
      rows: rows.map((r) => [
        r.c.name,
        r.c.mobile,
        r.c.type,
        r.lastBill ? new Date(r.lastBill).toLocaleDateString('en-IN') : 'Opening',
        r.c.creditLimit,
        r.balance,
      ]),
    });
  }

  if (type === 'supplier-outstanding') {
    const suppliers = await Supplier.find({ company: companyId, active: true }).lean();
    const purDue = await Purchase.aggregate([
      { $match: { company: companyObjId, status: { $ne: 'Cancelled' } } },
      {
        $group: {
          _id: '$supplier',
          totalPur: { $sum: '$grandTotal' },
          totalPaid: { $sum: '$paidAmount' },
          due: { $sum: '$balanceDue' },
          lastPur: { $max: '$date' },
        },
      },
    ]);
    const purMap = new Map(purDue.filter((d) => d._id).map((d) => [d._id.toString(), d]));
    const rows = suppliers
      .map((s) => {
        const d = purMap.get(s._id.toString());
        const openingDue = Math.max(0, (s.openingBalance || 0) - (s.openingBalancePaid || 0));
        const balance = round2(Math.max(0, (d?.due || 0) + openingDue - (s.advanceBalance || 0)));
        return { s, d, balance };
      })
      .filter((x) => x.balance > 0)
      .sort((a, b) => b.balance - a.balance);

    const totalPayables = round2(rows.reduce((s, r) => s + r.balance, 0));
    const totalPaidAll = round2(
      purDue.reduce((s, d) => s + d.totalPaid, 0) +
        suppliers.reduce((s, sup) => s + (sup.openingBalancePaid || 0) + (sup.advanceBalance || 0), 0)
    );

    return res.json({
      type,
      title: 'Supplier Outstanding Report',
      kpis: [
        { label: 'Suppliers with Due', value: `${rows.length} Accounts` },
        { label: 'Total Payables', value: totalPayables, isCurrency: true, tone: 'danger' },
        { label: 'Total Paid', value: totalPaidAll, isCurrency: true, tone: 'success' },
        { label: 'Active Suppliers', value: `${suppliers.length} Accounts` },
      ],
      columns: ['Supplier Name', 'Category', 'Last Purchase', 'Credit Period', 'Total Purchases (₹)', 'Payable Due (₹)'],
      rows: rows.map((r) => [
        r.s.name,
        r.s.category,
        r.d?.lastPur ? new Date(r.d.lastPur).toLocaleDateString('en-IN') : 'Opening',
        `${r.s.creditPeriodDays} Days`,
        round2((r.d?.totalPur || 0) + (r.s.openingBalance || 0)),
        r.balance,
      ]),
    });
  }

  if (type === 'expense') {
    const match = { company: companyId };
    if (dateRange) match.date = dateRange;
    const expenses = await Expense.find(match).sort({ date: -1 }).lean();
    const total = round2(expenses.reduce((s, e) => s + e.amount, 0));
    const cash = round2(expenses.filter((e) => e.paymentMode === 'Cash').reduce((s, e) => s + e.amount, 0));
    const bank = round2(total - cash);

    return res.json({
      type,
      title: 'Expense Report',
      kpis: [
        { label: 'Total Vouchers', value: `${expenses.length} Entries` },
        { label: 'Period Total', value: total, isCurrency: true, tone: 'danger' },
        { label: 'Paid via Cash', value: cash, isCurrency: true },
        { label: 'Paid via Bank/UPI', value: bank, isCurrency: true },
      ],
      columns: ['Date', 'Voucher', 'Category', 'Description', 'Payment Mode', 'Amount (₹)'],
      rows: expenses.map((e) => [
        new Date(e.date).toLocaleDateString('en-IN'),
        e.voucherNo,
        e.category,
        e.description,
        e.paymentMode,
        e.amount,
      ]),
    });
  }

  if (type === 'cash-bank') {
    const [balances, entries] = await Promise.all([
      getLiveCashBankBalances(companyId),
      CashBankEntry.find(dateRange ? { company: companyId, date: dateRange } : { company: companyId }).sort({ date: -1, createdAt: -1 }).limit(200).lean(),
    ]);

    return res.json({
      type: 'cash-bank',
      title: 'Cash & Bank Report',
      kpis: [
        { label: 'Cash in Hand', value: balances.cashBalance, isCurrency: true },
        { label: balances.bankAccountName, value: balances.bankBalance, isCurrency: true },
        { label: 'Net Liquid Cash', value: round2(balances.cashBalance + balances.bankBalance), isCurrency: true, tone: 'success' },
        { label: 'Ledger Entries', value: `${entries.length} Entries` },
      ],
      balances,
      columns: ['Date', 'Account', 'Category', 'Particulars', 'Direction', 'Amount (₹)'],
      rows: entries.map((e) => [
        new Date(e.date).toLocaleDateString('en-IN'),
        e.account,
        e.category,
        `${e.referenceNo ? e.referenceNo + ' — ' : ''}${e.description}`,
        e.direction,
        e.direction === 'INFLOW' ? `+${e.amount}` : `-${e.amount}`,
      ]),
    });
  }

  throw new AppError(`Unknown report type: ${type}`, 400);
});

const contraSchema = z.object({
  fromAccount: z.enum(['CASH', 'BANK']),
  toAccount: z.enum(['CASH', 'BANK']),
  amount: z.coerce.number().min(0.01),
  date: z.string().optional(),
  notes: z.string().optional().default('Contra transfer'),
});

/**
 * POST /api/v1/reports/cash-bank/transfer
 * Record manual Cash <-> Bank deposit or withdrawal.
 */
export const createCashBankTransfer = asyncHandler(async (req, res) => {
  const data = contraSchema.parse(req.body);
  if (data.fromAccount === data.toAccount) {
    throw new AppError('Source and destination accounts must be different', 400);
  }
  const dt = parseDateSafe(data.date);
  const ref = `TRF-${Date.now().toString().slice(-6)}`;

  await runInTransaction(async (session) => {
    await recordCashBankEntry(
      {
        company: req.companyId,
        date: dt,
        account: data.fromAccount,
        direction: 'OUTFLOW',
        amount: data.amount,
        category: 'CONTRA_TRANSFER',
        referenceNo: ref,
        description: `${data.notes} (To ${data.toAccount})`,
        user: req.user,
      },
      session
    );

    await recordCashBankEntry(
      {
        company: req.companyId,
        date: dt,
        account: data.toAccount,
        direction: 'INFLOW',
        amount: data.amount,
        category: 'CONTRA_TRANSFER',
        referenceNo: ref,
        description: `${data.notes} (From ${data.fromAccount})`,
        user: req.user,
      },
      session
    );
  });

  const balances = await getLiveCashBankBalances(req.companyId);
  res.status(201).json({ balances, referenceNo: ref });
});
