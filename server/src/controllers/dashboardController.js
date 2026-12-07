import mongoose from 'mongoose';
import { Sale } from '../models/Sale.js';
import { SalesReturn } from '../models/SalesReturn.js';
import { Purchase } from '../models/Purchase.js';
import { PurchaseReturn } from '../models/PurchaseReturn.js';
import { Product } from '../models/Product.js';
import { Expense } from '../models/Expense.js';
import { Customer } from '../models/Customer.js';
import { Supplier } from '../models/Supplier.js';
import { getLiveCashBankBalances } from '../utils/cashBank.js';
import { round2 } from '../utils/gst.js';
import { asyncHandler } from '../middleware/errorHandler.js';
import { hasPermission } from '../middleware/auth.js';
import { parseDateSafe } from '../utils/dbHelpers.js';

function getDateWindow(range = 'today', customFrom = '', customTo = '') {
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);

  if (range === 'week') {
    const start = new Date(startOfToday);
    start.setDate(start.getDate() - 6);
    return { start, end: endOfToday };
  }
  if (range === 'month') {
    const start = new Date(now.getFullYear(), now.getMonth(), 1);
    return { start, end: endOfToday };
  }
  if (range === 'custom' && customFrom && customTo) {
    const start = parseDateSafe(customFrom);
    const end = parseDateSafe(customTo);
    end.setHours(23, 59, 59, 999);
    return { start, end };
  }
  return { start: startOfToday, end: endOfToday };
}

/**
 * GET /api/v1/dashboard?range=today|week|month|custom&from=&to=
 */
export const getDashboardData = asyncHandler(async (req, res) => {
  const { range = 'today', from = '', to = '' } = req.query;
  const { start, end } = getDateWindow(range, from, to);
  const companyId = req.companyId;
  const companyObjId = new mongoose.Types.ObjectId(companyId);

  const canCost = hasPermission(req.user, 'viewPurchaseCost');
  const canProfit = hasPermission(req.user, 'viewProfitMargins');

  const now = new Date();
  const sixMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 5, 1);
  const fourWeeksAgo = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 27);
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

  const [
    rangeSales,
    rangeSalesReturns,
    rangePurchases,
    rangePurchaseReturns,
    rangeExpenses,
    physicalProducts,
    lowStockItems,
    recentSales,
    recentPurchases,
    recentExpenses,
    outstandingSales,
    outstandingPurchases,
    customersOpening,
    suppliersOpening,
    sixMonthSales,
    sixMonthReturns,
    fourWeekPurchases,
    brandSalesAgg,
    cashBank,
  ] = await Promise.all([
    Sale.find({ company: companyId, date: { $gte: start, $lte: end }, status: { $ne: 'Cancelled' } })
      .select('grandTotal taxableTotal gstTotal items.costAtSale items.qty')
      .lean(),
    SalesReturn.find({ company: companyId, date: { $gte: start, $lte: end } })
      .select('grandTotal taxableTotal gstTotal costTotal')
      .lean(),
    Purchase.find({ company: companyId, date: { $gte: start, $lte: end }, status: { $ne: 'Cancelled' } })
      .select('grandTotal gstTotal')
      .lean(),
    PurchaseReturn.find({ company: companyId, date: { $gte: start, $lte: end } })
      .select('grandTotal gstTotal')
      .lean(),
    Expense.find({ company: companyId, date: { $gte: start, $lte: end } })
      .select('amount')
      .lean(),
    Product.find({ company: companyId, isService: false, active: true })
      .select('currentStock purchaseCost')
      .lean(),
    Product.find({
      company: companyId,
      isService: false,
      active: true,
      $expr: { $lte: ['$currentStock', '$minStockQty'] },
    })
      .select('name tyreSize currentStock minStockQty')
      .sort({ currentStock: 1 })
      .limit(6)
      .lean(),
    Sale.find({ company: companyId, status: { $ne: 'Cancelled' } })
      .select('invoiceNo customerName grandTotal grossMargin status date')
      .sort({ date: -1, createdAt: -1 })
      .limit(5)
      .lean(),
    Purchase.find({ company: companyId, status: { $ne: 'Cancelled' } })
      .select('purchaseNo supplierName grandTotal status date')
      .sort({ date: -1, createdAt: -1 })
      .limit(5)
      .lean(),
    Expense.find({ company: companyId })
      .select('voucherNo category description amount date')
      .sort({ date: -1, createdAt: -1 })
      .limit(5)
      .lean(),
    Sale.aggregate([
      { $match: { company: companyObjId, status: { $ne: 'Cancelled' }, balanceDue: { $gt: 0 } } },
      {
        $group: {
          _id: '$customer',
          customerName: { $first: '$customerName' },
          balance: { $sum: '$balanceDue' },
          billCount: { $sum: 1 },
          oldestDate: { $min: '$date' },
        },
      },
      { $sort: { balance: -1 } },
      { $limit: 5 },
    ]),
    Purchase.aggregate([
      { $match: { company: companyObjId, status: { $ne: 'Cancelled' }, balanceDue: { $gt: 0 } } },
      {
        $group: {
          _id: '$supplier',
          supplierName: { $first: '$supplierName' },
          due: { $sum: '$balanceDue' },
          nextDueDate: { $min: '$dueDate' },
          billCount: { $sum: 1 },
        },
      },
      { $sort: { due: -1 } },
      { $limit: 5 },
    ]),
    Customer.find({ company: companyId, active: true }).select('openingBalance openingBalancePaid advanceBalance').lean(),
    Supplier.find({ company: companyId, active: true }).select('openingBalance openingBalancePaid advanceBalance').lean(),
    Sale.find({ company: companyId, date: { $gte: sixMonthsAgo }, status: { $ne: 'Cancelled' } })
      .select('date taxableTotal grandTotal items.costAtSale items.qty')
      .lean(),
    SalesReturn.find({ company: companyId, date: { $gte: sixMonthsAgo } })
      .select('date taxableTotal grandTotal costTotal')
      .lean(),
    Purchase.find({ company: companyId, date: { $gte: fourWeeksAgo }, status: { $ne: 'Cancelled' } })
      .select('date grandTotal')
      .lean(),
    Sale.aggregate([
      { $match: { company: companyObjId, date: { $gte: monthStart }, status: { $ne: 'Cancelled' } } },
      { $unwind: '$items' },
      { $match: { 'items.isService': { $ne: true } } },
      { $group: { _id: '$items.brand', units: { $sum: '$items.qty' } } },
      { $sort: { units: -1 } },
      { $limit: 5 },
    ]),
    getLiveCashBankBalances(companyId),
  ]);

  const fourWeekSales = sixMonthSales.filter((s) => new Date(s.date) >= fourWeeksAgo);

  // Regular GST Sales & Return Totals
  const grossBilledSales = round2(
    rangeSales.reduce((s, x) => s + x.grandTotal, 0) -
      rangeSalesReturns.reduce((s, x) => s + x.grandTotal, 0)
  );
  const netTaxableSales = round2(
    rangeSales.reduce((s, x) => s + x.taxableTotal, 0) -
      rangeSalesReturns.reduce((s, x) => s + x.taxableTotal, 0)
  );
  const outputGst = round2(
    rangeSales.reduce((s, x) => s + x.gstTotal, 0) -
      rangeSalesReturns.reduce((s, x) => s + x.gstTotal, 0)
  );

  const totalPurchases = round2(
    rangePurchases.reduce((s, x) => s + x.grandTotal, 0) -
      rangePurchaseReturns.reduce((s, x) => s + x.grandTotal, 0)
  );
  const inputGst = round2(
    rangePurchases.reduce((s, x) => s + x.gstTotal, 0) -
      rangePurchaseReturns.reduce((s, x) => s + x.gstTotal, 0)
  );
  const netGstPayable = round2(outputGst - inputGst);
  const totalExpenses = round2(rangeExpenses.reduce((s, x) => s + x.amount, 0));

  let cogs = 0;
  for (const s of rangeSales) {
    for (const it of s.items || []) {
      cogs += Number(it.costAtSale || 0) * Number(it.qty || 0);
    }
  }
  const returnedCogs = rangeSalesReturns.reduce((s, r) => s + Number(r.costTotal || 0), 0);
  cogs = round2(Math.max(0, cogs - returnedCogs));

  const grossProfit = round2(netTaxableSales - cogs);
  const grossMarginPct = netTaxableSales > 0 ? round2((grossProfit / netTaxableSales) * 100) : 0;
  const netProfit = round2(grossProfit - totalExpenses);

  const stockValueAtCost = round2(
    physicalProducts.reduce((s, p) => s + p.currentStock * (p.purchaseCost || 0), 0)
  );
  const totalStockValue = canCost ? stockValueAtCost : null;

  // All customer & supplier total outstandings
  const [custDueByParty, supDueByParty] = await Promise.all([
    Sale.aggregate([
      { $match: { company: companyObjId, status: { $ne: 'Cancelled' }, balanceDue: { $gt: 0 } } },
      { $group: { _id: '$customer', total: { $sum: '$balanceDue' }, count: { $sum: 1 } } },
    ]),
    Purchase.aggregate([
      { $match: { company: companyObjId, status: { $ne: 'Cancelled' }, balanceDue: { $gt: 0 } } },
      { $group: { _id: '$supplier', total: { $sum: '$balanceDue' }, count: { $sum: 1 } } },
    ]),
  ]);

  const custDueMap = new Map();
  let customerDueInvoices = 0;
  let walkInDue = 0;
  for (const row of custDueByParty) {
    customerDueInvoices += row.count || 0;
    if (row._id) custDueMap.set(row._id.toString(), row.total);
    else walkInDue += row.total || 0;
  }

  let customerOutstanding = walkInDue;
  let unappliedCustomerAdvance = 0;
  for (const c of customersOpening) {
    const billsDue = custDueMap.get(c._id.toString()) || 0;
    const openingDue = Math.max(0, Number(c.openingBalance || 0) - Number(c.openingBalancePaid || 0));
    const net = round2(billsDue + openingDue - Number(c.advanceBalance || 0));
    if (net > 0) customerOutstanding += net;
    else unappliedCustomerAdvance += Math.abs(net);
  }
  customerOutstanding = round2(customerOutstanding);
  unappliedCustomerAdvance = round2(unappliedCustomerAdvance);

  const supDueMap = new Map();
  let supplierDueBills = 0;
  for (const row of supDueByParty) {
    supplierDueBills += row.count || 0;
    if (row._id) supDueMap.set(row._id.toString(), row.total);
  }

  let supplierOutstanding = 0;
  let unappliedSupplierAdvance = 0;
  for (const s of suppliersOpening) {
    const billsDue = supDueMap.get(s._id.toString()) || 0;
    const openingDue = Math.max(0, Number(s.openingBalance || 0) - Number(s.openingBalancePaid || 0));
    const net = round2(billsDue + openingDue - Number(s.advanceBalance || 0));
    if (net > 0) supplierOutstanding += net;
    else unappliedSupplierAdvance += Math.abs(net);
  }
  supplierOutstanding = round2(supplierOutstanding);
  unappliedSupplierAdvance = round2(unappliedSupplierAdvance);

  // Net Worth (Owner's Equity) = (Cash + Bank + Stock Value + Net Receivables) - Net Payables
  const netWorth = round2(
    cashBank.cashBalance +
      cashBank.bankBalance +
      stockValueAtCost +
      customerOutstanding +
      unappliedSupplierAdvance -
      supplierOutstanding -
      unappliedCustomerAdvance
  );

  // Build 6-month series (using Regular GST Taxable Sales & Profit excl. GST)
  const monthlySeries = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const label = d.toLocaleString('en-IN', { month: 'short' });
    const mSales = sixMonthSales.filter((s) => {
      const sd = new Date(s.date);
      return sd.getFullYear() === d.getFullYear() && sd.getMonth() === d.getMonth();
    });
    const mReturns = sixMonthReturns.filter((r) => {
      const rd = new Date(r.date);
      return rd.getFullYear() === d.getFullYear() && rd.getMonth() === d.getMonth();
    });

    const taxableSum = round2(
      mSales.reduce((acc, s) => acc + s.taxableTotal, 0) -
        mReturns.reduce((acc, r) => acc + r.taxableTotal, 0)
    );
    const costSum =
      mSales.reduce(
        (acc, s) => acc + s.items.reduce((c, it) => c + (it.costAtSale || 0) * it.qty, 0),
        0
      ) - mReturns.reduce((acc, r) => acc + (r.costTotal || 0), 0);

    monthlySeries.push({
      label,
      sales: round2(mSales.reduce((acc, s) => acc + s.grandTotal, 0) - mReturns.reduce((acc, r) => acc + r.grandTotal, 0)),
      taxableSales: taxableSum,
      profit: canProfit ? round2(taxableSum - costSum) : 0,
    });
  }

  // Build 4-week sales vs purchase series
  const weeklySeries = [];
  for (let w = 0; w < 4; w++) {
    const wStart = new Date(fourWeeksAgo.getTime() + w * 7 * 86400000);
    const wEnd = new Date(wStart.getTime() + 7 * 86400000);
    const wSales = fourWeekSales
      .filter((s) => new Date(s.date) >= wStart && new Date(s.date) < wEnd)
      .reduce((a, b) => a + b.grandTotal, 0);
    const wPur = fourWeekPurchases
      .filter((p) => new Date(p.date) >= wStart && new Date(p.date) < wEnd)
      .reduce((a, b) => a + b.grandTotal, 0);
    weeklySeries.push({
      label: `Wk ${w + 1}`,
      sales: round2(wSales),
      purchases: canCost ? round2(wPur) : 0,
    });
  }

  const totalBrandUnits = brandSalesAgg.reduce((a, b) => a + b.units, 0);
  const topBrands = brandSalesAgg.map((b) => ({
    brand: b._id || 'Other',
    units: b.units,
    percentage: totalBrandUnits > 0 ? Math.round((b.units / totalBrandUnits) * 100) : 0,
  }));

  res.json({
    range,
    kpis: {
      salesAmount: grossBilledSales,
      netTaxableSales,
      salesCount: rangeSales.length,
      purchasesAmount: canCost ? totalPurchases : null,
      purchasesCount: canCost ? rangePurchases.length : null,
      cogs: canCost ? cogs : null,
      netProfit: canProfit ? netProfit : null,
      grossProfit: canProfit ? grossProfit : null,
      grossMarginPct: canProfit ? grossMarginPct : null,
      outputGst,
      inputGst: canCost ? inputGst : null,
      netGstPayable: canCost ? netGstPayable : null,
      expensesAmount: totalExpenses,
      expensesCount: rangeExpenses.length,
      totalStockValue,
      totalSkus: physicalProducts.length,
      totalStockUnits: physicalProducts.reduce((s, p) => s + p.currentStock, 0),
      cashInHand: canCost || canProfit ? cashBank.cashBalance : null,
      bankBalance: canCost || canProfit ? cashBank.bankBalance : null,
      bankAccountName: canCost || canProfit ? cashBank.bankAccountName : null,
      customerOutstanding,
      customerDueInvoices,
      supplierOutstanding: canCost ? supplierOutstanding : null,
      supplierDueBills: canCost ? supplierDueBills : null,
      netWorth: canCost && canProfit ? netWorth : null,
      netWorthBreakdown:
        canCost && canProfit
          ? {
              cashInHand: cashBank.cashBalance,
              bankBalance: cashBank.bankBalance,
              stockValue: stockValueAtCost,
              customerReceivables: customerOutstanding,
              supplierPayables: supplierOutstanding,
              netWorth,
            }
          : null,
    },
    charts: {
      monthlySeries: canCost || canProfit ? monthlySeries : [],
      weeklySeries: canCost || canProfit ? weeklySeries : [],
      topBrands,
    },
    panels: {
      recentSales: recentSales.map((s) => ({
        _id: s._id,
        invoiceNo: s.invoiceNo,
        customerName: s.customerName,
        grandTotal: s.grandTotal,
        grossMargin: canProfit ? s.grossMargin : null,
        status: s.status,
        date: s.date,
      })),
      recentPurchases: canCost
        ? recentPurchases.map((p) => ({
            _id: p._id,
            purchaseNo: p.purchaseNo,
            supplierName: p.supplierName,
            grandTotal: p.grandTotal,
            status: p.status,
            date: p.date,
          }))
        : [],
      lowStockItems: lowStockItems.map((p) => ({
        _id: p._id,
        name: p.name,
        tyreSize: p.tyreSize,
        currentStock: p.currentStock,
        minStockQty: p.minStockQty,
      })),
      recentExpenses: recentExpenses.map((e) => ({
        _id: e._id,
        voucherNo: e.voucherNo,
        category: e.category,
        description: e.description,
        amount: e.amount,
        date: e.date,
      })),
      customerReceivables: outstandingSales.map((c) => ({
        _id: c._id,
        customerName: c.customerName,
        balance: round2(c.balance),
        billCount: c.billCount,
      })),
      supplierPayables: canCost
        ? outstandingPurchases.map((s) => ({
            _id: s._id,
            supplierName: s.supplierName,
            due: round2(s.due),
            nextDueDate: s.nextDueDate,
            billCount: s.billCount,
          }))
        : [],
    },
  });
});
