import { Product } from '../models/Product.js';
import { Sale } from '../models/Sale.js';
import { Purchase } from '../models/Purchase.js';
import { Customer } from '../models/Customer.js';
import { Supplier } from '../models/Supplier.js';
import { asyncHandler } from '../middleware/errorHandler.js';
import { hasPermission } from '../middleware/auth.js';

/**
 * GET /api/v1/search?q=...
 * Global topbar search across tyres, invoices, customers, suppliers.
 */
export const globalSearch = asyncHandler(async (req, res) => {
  const q = (req.query.q || '').trim();
  if (!q) return res.json({ results: [] });

  const regex = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
  const canCost = hasPermission(req.user, 'viewPurchaseCost');

  const [products, sales, customers, suppliers] = await Promise.all([
    Product.find({
      company: req.companyId,
      active: true,
      $or: [{ name: regex }, { brand: regex }, { tyreSize: regex }, { sku: regex }, { barcode: regex }],
    })
      .limit(5)
      .lean(),
    Sale.find({
      company: req.companyId,
      $or: [{ invoiceNo: regex }, { customerName: regex }, { vehicleRegNo: regex }],
    })
      .sort({ date: -1 })
      .limit(5)
      .lean(),
    Customer.find({
      company: req.companyId,
      active: true,
      $or: [{ name: regex }, { mobile: regex }, { gstin: regex }, { 'vehicles.regNo': regex }],
    })
      .limit(5)
      .lean(),
    canCost
      ? Supplier.find({ company: req.companyId, active: true, $or: [{ name: regex }, { mobile: regex }, { gstin: regex }] })
          .limit(4)
          .lean()
      : Promise.resolve([]),
  ]);

  const results = [
    ...products.map((p) => ({
      type: 'product',
      id: p._id,
      title: p.name,
      subtitle: `${p.brand} • ${p.tyreSize || p.sku} • Stock: ${p.isService ? 'Service' : p.currentStock}`,
      to: `/products/${p._id}/edit`,
    })),
    ...sales.map((s) => ({
      type: 'sale',
      id: s._id,
      title: s.invoiceNo,
      subtitle: `${s.customerName || 'Walk-in'} • ₹${Number(s.grandTotal || 0).toLocaleString('en-IN')} (${s.status})`,
      to: `/sales?q=${encodeURIComponent(s.invoiceNo)}`,
    })),
    ...customers.map((c) => ({
      type: 'customer',
      id: c._id,
      title: c.name,
      subtitle: `${c.type} • ${c.mobile}`,
      to: `/customers/${c._id}`,
    })),
    ...suppliers.map((s) => ({
      type: 'supplier',
      id: s._id,
      title: s.name,
      subtitle: `${s.category} • ${s.mobile}`,
      to: `/suppliers/${s._id}`,
    })),
  ];

  res.json({ results });
});

const MS_PER_DAY = 86400000;

function startOfDayMs(date) {
  const d = new Date(date);
  return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
}

function formatAgeDays(date, now = new Date()) {
  if (!date) return 'Today';
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return 'Today';
  const diffDays = Math.floor((startOfDayMs(now) - startOfDayMs(d)) / MS_PER_DAY);
  if (diffDays <= 0) return 'Today';
  if (diffDays === 1) return '1d ago';
  return `${diffDays}d ago`;
}

function formatDueUrgency(dueDate, now = new Date()) {
  if (!dueDate) return null;
  const d = new Date(dueDate);
  if (Number.isNaN(d.getTime())) return null;
  const diffDays = Math.round((startOfDayMs(d) - startOfDayMs(now)) / MS_PER_DAY);
  if (diffDays < 0) {
    const overdue = Math.abs(diffDays);
    return { daysOverdue: overdue, daysUntil: 0, label: `${overdue}d overdue` };
  }
  if (diffDays === 0) {
    return { daysOverdue: 0, daysUntil: 0, label: 'Due Today' };
  }
  return { daysOverdue: 0, daysUntil: diffDays, label: `Due in ${diffDays}d` };
}

/**
 * GET /api/v1/search/alerts
 * Live notification bell alerts (low stock + overdue customer/supplier dues).
 */
export const getLiveAlerts = asyncHandler(async (req, res) => {
  const canCost = hasPermission(req.user, 'viewPurchaseCost');
  const now = new Date();
  const [lowStock, dueSales, duePurchases] = await Promise.all([
    Product.find({
      company: req.companyId,
      isService: false,
      active: true,
      $expr: { $lte: ['$currentStock', '$minStockQty'] },
    })
      .sort({ currentStock: 1 })
      .limit(10)
      .lean(),
    Sale.find({ company: req.companyId, status: { $ne: 'Cancelled' }, balanceDue: { $gt: 0 } })
      .sort({ date: 1 })
      .limit(5)
      .lean(),
    canCost
      ? Purchase.find({ company: req.companyId, status: { $ne: 'Cancelled' }, balanceDue: { $gt: 0 } })
          .sort({ dueDate: 1, date: 1 })
          .limit(5)
          .lean()
      : Promise.resolve([]),
  ]);

  const rawAlerts = [
    ...lowStock.map((p) => {
      const stock = Number(p.currentStock || 0);
      const isOut = stock <= 0;
      const tone = stock <= 2 ? 'danger' : 'warning';
      const ts = p.updatedAt || p.createdAt || now;
      return {
        alert: {
          id: `low-${p._id}`,
          category: 'stock',
          severity: tone,
          badge: isOut ? 'Out of Stock' : 'Low Stock',
          badgeTone: tone,
          title: `Low Stock: ${p.name} (${p.tyreSize || p.sku})`,
          detail: `${stock} left (min ${p.minStockQty})`,
          metric: `${stock} left`,
          timestamp: new Date(ts).toISOString(),
          relativeTime: formatAgeDays(ts, now),
          to: '/products/low-stock',
          meta: {
            tyreSize: p.tyreSize || '',
            brand: p.brand || '',
          },
        },
        tier: isOut ? 0 : 2,
        urgencyScore: -stock,
        tsMs: new Date(ts).getTime(),
      };
    }),
    ...dueSales.map((s) => {
      const ts = s.date || now;
      const ageDays = Math.max(0, Math.floor((startOfDayMs(now) - startOfDayMs(ts)) / MS_PER_DAY));
      const isOverdue = ageDays >= 7;
      const tone = isOverdue ? 'danger' : 'warning';
      const badge = ageDays === 0 ? 'Due Today' : isOverdue ? `Overdue ${ageDays}d` : `${ageDays}d due`;
      const relativeTime = ageDays === 0 ? 'Today' : isOverdue ? `${ageDays}d overdue` : `${ageDays}d ago`;
      const metric = `₹${Number(s.balanceDue || 0).toLocaleString('en-IN')}`;
      return {
        alert: {
          id: `sale-${s._id}`,
          category: 'receivable',
          severity: tone,
          badge,
          badgeTone: tone,
          title: `Receivable: ${s.customerName}`,
          detail: `${s.invoiceNo} due ${metric}`,
          metric,
          timestamp: new Date(ts).toISOString(),
          relativeTime,
          to: s.customer ? `/customers/${s.customer}` : '/sales',
          meta: {
            invoiceNo: s.invoiceNo || '',
            vehicleRegNo: s.vehicleRegNo || '',
          },
        },
        tier: isOverdue ? 1 : 3,
        urgencyScore: ageDays,
        tsMs: new Date(ts).getTime(),
      };
    }),
    ...duePurchases.map((p) => {
      const dueUrgency = formatDueUrgency(p.dueDate, now);
      const refDate = p.dueDate || p.date || now;
      const metric = `₹${Number(p.balanceDue || 0).toLocaleString('en-IN')}`;

      let badge = 'Credit Due';
      let tone = 'warning';
      let relativeTime = formatAgeDays(p.date || now, now);
      let overdueScore = 0;

      if (dueUrgency) {
        relativeTime = dueUrgency.label;
        if (dueUrgency.daysOverdue > 0) {
          badge = `Overdue ${dueUrgency.daysOverdue}d`;
          tone = 'danger';
          overdueScore = dueUrgency.daysOverdue;
        } else if (dueUrgency.daysUntil <= 3) {
          badge = 'Due Soon';
          tone = dueUrgency.daysUntil === 0 ? 'danger' : 'warning';
          overdueScore = dueUrgency.daysUntil === 0 ? 0.5 : -dueUrgency.daysUntil;
        } else {
          badge = 'Credit Due';
          tone = 'warning';
          overdueScore = -dueUrgency.daysUntil;
        }
      } else {
        const ageDays = Math.max(0, Math.floor((startOfDayMs(now) - startOfDayMs(refDate)) / MS_PER_DAY));
        if (ageDays >= 7) {
          tone = 'danger';
          overdueScore = ageDays;
        }
      }

      return {
        alert: {
          id: `pur-${p._id}`,
          category: 'payable',
          severity: tone,
          badge,
          badgeTone: tone,
          title: `Payable: ${p.supplierName}`,
          detail: `${p.purchaseNo} due ${metric}`,
          metric,
          timestamp: new Date(refDate).toISOString(),
          relativeTime,
          to: p.supplier ? `/suppliers/${p.supplier}` : '/purchases',
          meta: {
            purchaseNo: p.purchaseNo || '',
            supplierInvoiceNo: p.supplierInvoiceNo || '',
          },
        },
        tier: tone === 'danger' ? 1 : 3,
        urgencyScore: overdueScore,
        tsMs: new Date(refDate).getTime(),
      };
    }),
  ];

  rawAlerts.sort((a, b) => {
    const sevA = a.alert.severity === 'danger' ? 0 : 1;
    const sevB = b.alert.severity === 'danger' ? 0 : 1;
    if (sevA !== sevB) return sevA - sevB;
    if (a.tier !== b.tier) return a.tier - b.tier;
    if (a.urgencyScore !== b.urgencyScore) return b.urgencyScore - a.urgencyScore;
    return a.tsMs - b.tsMs;
  });

  const alerts = rawAlerts.map((item) => item.alert);
  const criticalCount = alerts.filter((a) => a.severity === 'danger').length;

  res.json({
    count: alerts.length,
    lowStockCount: lowStock.length,
    updatedAt: now.toISOString(),
    summary: {
      total: alerts.length,
      criticalCount,
      lowStockCount: lowStock.length,
      receivableCount: dueSales.length,
      payableCount: duePurchases.length,
    },
    alerts,
  });
});
