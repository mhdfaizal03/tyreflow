import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../lib/api.js';
import { formatDate, formatINR, todayISO } from '../../lib/format.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { Icon, StatusBadge } from '../../components/common/UI.jsx';
import { DashboardSkeleton, Shimmer } from '../../components/common/Skeleton.jsx';

export function DashboardPage() {
  const { can } = useAuth();
  const { showToast } = useToast();

  const [range, setRange] = useState('today');
  const [from, setFrom] = useState(todayISO());
  const [to, setTo] = useState(todayISO());
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [showNetWorthInfo, setShowNetWorthInfo] = useState(false);
  const [duesTab, setDuesTab] = useState('receivables');

  const loadDashboard = async (activeRange = range) => {
    setLoading(true);
    try {
      const qs =
        activeRange === 'custom'
          ? `?range=custom&from=${from}&to=${to}`
          : `?range=${activeRange}`;
      const res = await api.get(`/dashboard${qs}`);
      setData(res);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDashboard(range);
  }, [range]);

  const k = data?.kpis || {};
  const nw = k.netWorthBreakdown || null;
  const monthly = data?.charts?.monthlySeries || [];
  const topBrands = data?.charts?.topBrands || [];
  const panels = data?.panels || {};

  const maxMonthly = Math.max(1, ...monthly.map((m) => Math.max(m.taxableSales ?? m.sales, m.profit)));

  const rangeLabels = [
    { key: 'today', label: 'Today' },
    { key: 'week', label: 'Last 7 Days' },
    { key: 'month', label: 'This Month' },
    { key: 'custom', label: 'Custom' },
  ];

  return (
    <div className="flex flex-col gap-gutter-lg">
      {/* Header & Range Selector */}
      <div className="flex flex-wrap items-center justify-between gap-gutter-md">
        <div>
          <h1 className="font-headline text-headline-lg text-on-surface">Dashboard</h1>
          <p className="font-body text-body-sm text-on-surface-muted">
            {can('viewProfitMargins') || can('viewPurchaseCost')
              ? 'Today’s sales, profit, stock value, cash & bank, and pending dues'
              : 'Today’s billing, stock levels, low stock alerts & customer dues'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-gutter-sm">
          <div className="inline-flex bg-surface border border-border rounded p-1 gap-1">
            {rangeLabels.map((r) => (
              <button
                key={r.key}
                type="button"
                onClick={() => setRange(r.key)}
                className={`px-3 py-1 rounded font-label text-label-sm cursor-pointer ${
                  range === r.key
                    ? 'bg-lavender-tint text-on-lavender-tint'
                    : 'text-on-surface-muted hover:text-on-surface'
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>

          {range === 'custom' && (
            <div className="flex items-center gap-1.5">
              <input
                type="date"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
                className="px-2.5 py-1.5 bg-surface border border-border rounded font-mono text-mono-sm"
              />
              <input
                type="date"
                value={to}
                onChange={(e) => setTo(e.target.value)}
                className="px-2.5 py-1.5 bg-surface border border-border rounded font-mono text-mono-sm"
              />
              <button
                type="button"
                onClick={() => loadDashboard('custom')}
                className="px-3 py-1.5 bg-primary text-on-primary rounded font-label text-label-sm cursor-pointer"
              >
                Apply
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => loadDashboard(range)}
            className="inline-flex items-center gap-1.5 px-3 py-2 bg-surface hover:bg-surface-subtle border border-border rounded font-label text-label-sm cursor-pointer"
          >
            <Icon name="refresh" className="text-body-md" />
            Refresh
          </button>
        </div>
      </div>

      {/* Task-First Quick Actions */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-gutter-md">
        <Link
          to="/sales/new"
          className="bg-primary hover:bg-primary-hover text-on-primary rounded-lg p-3.5 flex items-center gap-3 transition-colors shadow-sm"
        >
          <span className="w-10 h-10 rounded-md bg-white/15 flex items-center justify-center shrink-0">
            <Icon name="point_of_sale" className="text-title-lg" />
          </span>
          <span className="min-w-0">
            <span className="block font-title text-title-md truncate">New Customer Bill</span>
            <span className="block text-body-sm opacity-90 truncate">POS billing &amp; print</span>
          </span>
        </Link>

        <Link
          to="/stocks"
          className="bg-surface hover:bg-lavender-tint/50 border border-border hover:border-brand-purple rounded-lg p-3.5 flex items-center gap-3 transition-colors"
        >
          <span className="w-10 h-10 rounded-md bg-lavender-tint text-on-lavender-tint flex items-center justify-center shrink-0">
            <Icon name="tire_repair" className="text-title-lg" />
          </span>
          <span className="min-w-0">
            <span className="block font-title text-title-md text-on-surface truncate">Check Tyre Stock</span>
            <span className="block text-body-sm text-on-surface-muted truncate">Quantities &amp; prices</span>
          </span>
        </Link>

        <Link
          to="/customers/summary"
          className="bg-surface hover:bg-lavender-tint/50 border border-border hover:border-brand-purple rounded-lg p-3.5 flex items-center gap-3 transition-colors"
        >
          <span className="w-10 h-10 rounded-md bg-warning-bg text-on-warning-bg flex items-center justify-center shrink-0">
            <Icon name="payments" className="text-title-lg" />
          </span>
          <span className="min-w-0">
            <span className="block font-title text-title-md text-on-surface truncate">Receive Dues</span>
            <span className="block text-body-sm text-on-surface-muted truncate">Customer credit balances</span>
          </span>
        </Link>

        {can('viewPurchaseCost') ? (
          <Link
            to="/purchases/new"
            className="bg-surface hover:bg-lavender-tint/50 border border-border hover:border-brand-purple rounded-lg p-3.5 flex items-center gap-3 transition-colors"
          >
            <span className="w-10 h-10 rounded-md bg-success-bg text-on-success-bg flex items-center justify-center shrink-0">
              <Icon name="add_shopping_cart" className="text-title-lg" />
            </span>
            <span className="min-w-0">
              <span className="block font-title text-title-md text-on-surface truncate">Add Purchase Bill</span>
              <span className="block text-body-sm text-on-surface-muted truncate">Stock-in from supplier</span>
            </span>
          </Link>
        ) : (
          <Link
            to="/expenses"
            className="bg-surface hover:bg-lavender-tint/50 border border-border hover:border-brand-purple rounded-lg p-3.5 flex items-center gap-3 transition-colors"
          >
            <span className="w-10 h-10 rounded-md bg-lavender-tint text-on-lavender-tint flex items-center justify-center shrink-0">
              <Icon name="receipt" className="text-title-lg" />
            </span>
            <span className="min-w-0">
              <span className="block font-title text-title-md text-on-surface truncate">Log Shop Expense</span>
              <span className="block text-body-sm text-on-surface-muted truncate">Rent, fuel &amp; daily costs</span>
            </span>
          </Link>
        )}
      </section>

      {loading && !data ? (
        <DashboardSkeleton canProfit={can('viewProfitMargins')} canCost={can('viewPurchaseCost')} />
      ) : (
        <>
          {/* Primary 4-Card KPI Grid */}
          <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-md">
            {/* Card 1: Sales (Excl. GST) */}
            <Link
              to="/sales"
              className="bg-surface hover:bg-surface-subtle border border-border hover:border-brand-purple rounded-md p-4 flex flex-col justify-between gap-gutter-xs transition-colors"
            >
              <header className="flex items-center justify-between">
                <span className="font-body text-body-sm text-on-surface-muted">Sales (Excl. GST)</span>
                <Icon name="point_of_sale" className="text-brand-purple" />
              </header>
              <div className="font-headline text-headline-md text-on-surface tabular-nums">
                {loading ? <Shimmer className="h-6 w-24 rounded my-0.5" /> : formatINR(k.netTaxableSales)}
              </div>
              <span className="font-body text-body-sm text-on-surface-muted">
                Gross {formatINR(k.salesAmount)} ({k.salesCount || 0} bills)
              </span>
            </Link>

            {/* Card 2 (RBAC): Net Profit or Stock On Hand */}
            {can('viewProfitMargins') ? (
              <Link
                to="/reports?type=profit"
                className="bg-surface hover:bg-surface-subtle border border-border hover:border-brand-purple rounded-md p-4 flex flex-col justify-between gap-gutter-xs transition-colors"
              >
                <header className="flex items-center justify-between">
                  <span className="font-body text-body-sm text-on-surface-muted">Net Profit</span>
                  <Icon name="trending_up" className="text-success" />
                </header>
                <div
                  className={`font-headline text-headline-md tabular-nums ${
                    (k.netProfit || 0) >= 0 ? 'text-on-success-bg' : 'text-on-danger-bg'
                  }`}
                >
                  {loading ? <Shimmer className="h-6 w-24 rounded my-0.5" /> : formatINR(k.netProfit)}
                </div>
                <span className="font-body text-body-sm text-on-surface-muted">
                  Gross margin {k.grossMarginPct || 0}% ({formatINR(k.grossProfit)})
                </span>
              </Link>
            ) : (
              <Link
                to="/stocks"
                className="bg-surface hover:bg-surface-subtle border border-border hover:border-brand-purple rounded-md p-4 flex flex-col justify-between gap-gutter-xs transition-colors"
              >
                <header className="flex items-center justify-between">
                  <span className="font-body text-body-sm text-on-surface-muted">Stock On Hand</span>
                  <Icon name="inventory" className="text-brand-purple" />
                </header>
                <div className="font-headline text-headline-md text-on-surface tabular-nums">
                  {loading ? <Shimmer className="h-6 w-20 rounded my-0.5" /> : `${k.totalStockUnits || 0} Tyres`}
                </div>
                <span className="font-body text-body-sm text-on-surface-muted">{k.totalSkus || 0} SKUs</span>
              </Link>
            )}

            {/* Card 3 (RBAC): Cash & Bank or Low Stock Alerts */}
            {can('viewPurchaseCost') || can('viewProfitMargins') ? (
              <Link
                to="/reports?type=cash-bank"
                className="bg-surface hover:bg-surface-subtle border border-border hover:border-brand-purple rounded-md p-4 flex flex-col justify-between gap-gutter-xs transition-colors"
              >
                <header className="flex items-center justify-between">
                  <span className="font-body text-body-sm text-on-surface-muted">Cash &amp; Bank</span>
                  <Icon name="account_balance" className="text-brand-purple" />
                </header>
                <div className="font-headline text-headline-md text-on-surface tabular-nums">
                  {loading ? (
                    <Shimmer className="h-6 w-24 rounded my-0.5" />
                  ) : (
                    formatINR((k.cashInHand || 0) + (k.bankBalance || 0))
                  )}
                </div>
                <span className="font-body text-body-sm text-on-surface-muted">
                  Cash {formatINR(k.cashInHand)} • Bank {formatINR(k.bankBalance)}
                </span>
              </Link>
            ) : (
              <Link
                to="/products/low-stock"
                className="bg-surface hover:bg-surface-subtle border border-border hover:border-brand-purple rounded-md p-4 flex flex-col justify-between gap-gutter-xs transition-colors"
              >
                <header className="flex items-center justify-between">
                  <span className="font-body text-body-sm text-on-surface-muted">Low Stock Alerts</span>
                  <Icon name="warning" className="text-warning" />
                </header>
                <div className="font-headline text-headline-md text-on-surface tabular-nums">
                  {loading ? <Shimmer className="h-6 w-20 rounded my-0.5" /> : `${(panels.lowStockItems || []).length} SKUs`}
                </div>
                <span className="font-body text-body-sm text-on-warning-bg">
                  Tyres at or below minimum stock
                </span>
              </Link>
            )}

            {/* Card 4 (RBAC): Clickable Net Worth or Customer Receivables */}
            {can('viewPurchaseCost') && can('viewProfitMargins') ? (
              <button
                type="button"
                onClick={() => setShowNetWorthInfo((v) => !v)}
                aria-expanded={showNetWorthInfo}
                className="text-left bg-lavender-tint/50 hover:bg-lavender-tint border border-brand-purple/40 rounded-md p-4 flex flex-col justify-between gap-gutter-xs cursor-pointer transition-colors"
              >
                <span className="flex items-center justify-between w-full">
                  <span className="font-label text-label-sm text-on-lavender-tint">Net Worth</span>
                  <Icon name="account_balance_wallet" className="text-primary" />
                </span>
                <span className="block font-headline text-headline-md text-primary tabular-nums">
                  {loading ? (
                    <span aria-hidden="true" className="block shimmer h-6 w-24 rounded my-0.5" />
                  ) : (
                    formatINR(k.netWorth)
                  )}
                </span>
                <span className="font-body text-body-sm text-on-lavender-tint">
                  Receivables {formatINR(k.customerOutstanding)} • Payables {formatINR(k.supplierOutstanding)}
                </span>
              </button>
            ) : (
              <Link
                to="/customers/summary"
                className="bg-surface hover:bg-surface-subtle border border-border hover:border-brand-purple rounded-md p-4 flex flex-col justify-between gap-gutter-xs transition-colors"
              >
                <header className="flex items-center justify-between">
                  <span className="font-body text-body-sm text-on-surface-muted">Customer Receivables</span>
                  <Icon name="person_alert" className="text-warning" />
                </header>
                <div className="font-headline text-headline-md text-on-surface tabular-nums">
                  {loading ? <Shimmer className="h-6 w-24 rounded my-0.5" /> : formatINR(k.customerOutstanding)}
                </div>
                <span className="font-body text-body-sm text-on-warning-bg">
                  {k.customerDueInvoices || 0} open bills
                </span>
              </Link>
            )}
          </section>

          {/* Net Worth Formula Breakdown Banner */}
          {showNetWorthInfo && nw && (
            <section className="bg-surface border border-brand-purple rounded-lg p-4 flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <h2 className="font-title text-title-md text-on-surface">
                  Net Worth Breakdown (Assets − Liabilities)
                </h2>
                <button
                  type="button"
                  onClick={() => setShowNetWorthInfo(false)}
                  className="text-body-sm text-on-surface-muted hover:text-on-surface cursor-pointer"
                >
                  Hide
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-body-sm">
                <div className="p-2.5 rounded bg-surface-subtle border border-border">
                  <span className="block text-on-surface-muted">+ Cash in Hand</span>
                  <strong className="font-headline text-title-md tabular-nums">{formatINR(nw.cashInHand)}</strong>
                </div>
                <div className="p-2.5 rounded bg-surface-subtle border border-border">
                  <span className="block text-on-surface-muted">+ Bank Balance</span>
                  <strong className="font-headline text-title-md tabular-nums">{formatINR(nw.bankBalance)}</strong>
                </div>
                <div className="p-2.5 rounded bg-surface-subtle border border-border">
                  <span className="block text-on-surface-muted">+ Stock Value (Cost)</span>
                  <strong className="font-headline text-title-md tabular-nums">{formatINR(nw.stockValue)}</strong>
                </div>
                <div className="p-2.5 rounded bg-surface-subtle border border-border">
                  <span className="block text-on-surface-muted">+ Customer Due</span>
                  <strong className="font-headline text-title-md tabular-nums">{formatINR(nw.customerReceivables)}</strong>
                </div>
                <div className="p-2.5 rounded bg-danger-bg/50 border border-border">
                  <span className="block text-on-danger-bg">− Supplier Payable</span>
                  <strong className="font-headline text-title-md tabular-nums text-on-danger-bg">
                    {formatINR(nw.supplierPayables)}
                  </strong>
                </div>
                <div className="p-2.5 rounded bg-lavender-tint border border-brand-purple">
                  <span className="block text-on-lavender-tint font-semibold">= Net Worth</span>
                  <strong className="font-headline text-title-md tabular-nums text-primary">{formatINR(nw.netWorth)}</strong>
                </div>
              </div>
            </section>
          )}

          {/* Analytics Row */}
          <section className={`grid grid-cols-1 ${can('viewPurchaseCost') || can('viewProfitMargins') ? 'lg:grid-cols-2' : ''} gap-gutter-lg`}>
            {/* Monthly Sales & Margin (hidden for roles without cost/margin permissions) */}
            {(can('viewPurchaseCost') || can('viewProfitMargins')) && (
              <div className="bg-surface border border-border rounded-lg p-4 flex flex-col gap-gutter-md">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="font-title text-title-md text-on-surface">Monthly Sales &amp; Margin</h2>
                    <p className="font-body text-body-sm text-on-surface-muted">Last 6 months (Excl. GST)</p>
                  </div>
                  <div className="flex items-center gap-3 text-body-sm">
                    <span className="flex items-center gap-1 text-on-surface-muted">
                      <span className="w-2.5 h-2.5 rounded-sm bg-primary inline-block" /> Sales
                    </span>
                    {can('viewProfitMargins') && (
                      <span className="flex items-center gap-1 text-on-surface-muted">
                        <span className="w-2.5 h-2.5 rounded-sm bg-success inline-block" /> Margin
                      </span>
                    )}
                  </div>
                </div>
                <div className="grid grid-cols-6 items-end gap-2 h-40 pt-4 border-t border-border">
                  {monthly.map((m) => (
                    <div key={m.label} className="flex flex-col items-center gap-1 h-full justify-end">
                      <div className="w-full flex items-end justify-center gap-1 h-28">
                        <div
                          className="w-3 bg-primary rounded-t-sm transition-all"
                          style={{ height: `${Math.max(4, Math.round(((m.taxableSales ?? m.sales) / maxMonthly) * 100))}%` }}
                          title={`${m.label} Taxable Sales: ${formatINR(m.taxableSales ?? m.sales)}`}
                        />
                        {can('viewProfitMargins') && (
                          <div
                            className="w-3 bg-success rounded-t-sm transition-all"
                            style={{ height: `${Math.max(4, Math.round((Math.max(0, m.profit) / maxMonthly) * 100))}%` }}
                            title={`${m.label} Gross Margin: ${formatINR(m.profit)}`}
                          />
                        )}
                      </div>
                      <span className="font-body text-body-sm text-on-surface-muted">{m.label}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Top-Selling Tyre Brands */}
            <div className="bg-surface border border-border rounded-lg p-4 flex flex-col gap-gutter-md">
              <div className="border-b border-border pb-2">
                <h2 className="font-title text-title-md text-on-surface">Top-Selling Tyre Brands</h2>
                <p className="font-body text-body-sm text-on-surface-muted">By units sold this month</p>
              </div>
              {topBrands.length === 0 ? (
                <div className="flex-1 flex items-center justify-center text-body-sm text-on-surface-muted py-8">
                  No tyre sales recorded this month yet.
                </div>
              ) : (
                <div className="flex flex-col gap-3">
                  {topBrands.map((b) => (
                    <div key={b.brand} className="flex flex-col gap-1">
                      <div className="flex justify-between text-body-sm">
                        <span className="font-label text-label-sm text-on-surface">{b.brand}</span>
                        <span className="text-on-surface-muted tabular-nums">
                          {b.units} tyres ({b.percentage}%)
                        </span>
                      </div>
                      <div className="w-full h-2 bg-lavender-tint rounded-full overflow-hidden">
                        <div className="h-full bg-primary rounded-full" style={{ width: `${b.percentage}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>

          {/* 3 Actionable Operational Panels */}
          <section className="grid grid-cols-1 lg:grid-cols-3 gap-gutter-lg">
            {/* Recent Sales */}
            <div className="bg-surface border border-border rounded-lg overflow-hidden flex flex-col">
              <div className="px-4 py-3 border-b border-border flex items-center justify-between">
                <h2 className="font-title text-title-md text-on-surface">Recent Sales</h2>
                <Link to="/sales/new" className="font-label text-label-sm text-primary hover:underline">
                  + New Bill
                </Link>
              </div>
              <table className="w-full text-left border-collapse">
                <thead className="bg-table-header text-on-table-header">
                  <tr>
                    <th className="px-3 py-2 font-label text-label-sm">Invoice</th>
                    <th className="px-3 py-2 font-label text-label-sm">Customer</th>
                    {can('viewProfitMargins') && <th className="px-3 py-2 font-label text-label-sm text-right">Margin</th>}
                    <th className="px-3 py-2 font-label text-label-sm text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border text-body-sm">
                  {(panels.recentSales || []).length === 0 ? (
                    <tr>
                      <td colSpan={can('viewProfitMargins') ? 4 : 3} className="px-3 py-6 text-center text-on-surface-muted">
                        No sales yet
                      </td>
                    </tr>
                  ) : (
                    panels.recentSales.map((s) => (
                      <tr key={s._id} className="hover:bg-surface-subtle">
                        <td className="px-3 py-2 font-mono text-mono-sm">
                          <Link to={`/sales?q=${encodeURIComponent(s.invoiceNo)}`} className="text-primary hover:underline">
                            {s.invoiceNo}
                          </Link>
                        </td>
                        <td className="px-3 py-2">{s.customerName}</td>
                        {can('viewProfitMargins') && (
                          <td className="px-3 py-2 text-right tabular-nums text-on-success-bg">
                            {formatINR(s.grossMargin)}
                          </td>
                        )}
                        <td className="px-3 py-2 text-right tabular-nums font-medium">{formatINR(s.grandTotal)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Low Stock Alerts */}
            <div className="bg-surface border border-border rounded-lg overflow-hidden flex flex-col">
              <div className="px-4 py-3 border-b border-border flex items-center justify-between">
                <h2 className="font-title text-title-md text-on-surface">Low Stock Alerts</h2>
                <Link
                  to="/products/low-stock"
                  className="inline-flex items-center px-2 py-0.5 rounded-full bg-warning-bg text-on-warning-bg font-label text-label-sm"
                >
                  {(panels.lowStockItems || []).length} Alerts
                </Link>
              </div>
              <table className="w-full text-left border-collapse">
                <thead className="bg-table-header text-on-table-header">
                  <tr>
                    <th className="px-3 py-2 font-label text-label-sm">Tyre &amp; Size</th>
                    <th className="px-3 py-2 font-label text-label-sm text-right">Stock</th>
                    <th className="px-3 py-2 font-label text-label-sm text-right">Min</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border text-body-sm">
                  {(panels.lowStockItems || []).length === 0 ? (
                    <tr>
                      <td colSpan={3} className="px-3 py-6 text-center text-on-surface-muted">
                        No low stock alerts
                      </td>
                    </tr>
                  ) : (
                    panels.lowStockItems.map((p) => {
                      const suggested = Math.max(4, (p.minStockQty || 4) * 2 - (p.currentStock || 0));
                      const targetUrl = can('viewPurchaseCost')
                        ? `/purchases/new?productId=${p._id}&qty=${suggested}`
                        : can('editStock')
                        ? `/products/${p._id}/edit`
                        : '/products/low-stock';
                      return (
                        <tr key={p._id} className="hover:bg-surface-subtle">
                          <td className="px-3 py-2">
                            <Link to={targetUrl} className="text-primary hover:underline font-medium">
                              {p.name}
                            </Link>{' '}
                            <span className="font-mono text-mono-sm text-on-surface-muted">{p.tyreSize}</span>
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums text-danger font-semibold">{p.currentStock}</td>
                          <td className="px-3 py-2 text-right tabular-nums text-on-surface-muted">{p.minStockQty}</td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Pending Dues (Tabbed Customer Receivables / Supplier Payables) */}
            <div className="bg-surface border border-border rounded-lg overflow-hidden flex flex-col">
              <div className="px-4 py-3 border-b border-border flex items-center justify-between gap-2">
                <h2 className="font-title text-title-md text-on-surface">Pending Dues</h2>
                {can('viewPurchaseCost') && duesTab === 'payables' ? (
                  <Link to="/suppliers" className="font-label text-label-sm text-primary hover:underline">
                    Suppliers
                  </Link>
                ) : (
                  <Link to="/customers/summary" className="font-label text-label-sm text-primary hover:underline">
                    Summary
                  </Link>
                )}
              </div>
              {can('viewPurchaseCost') && (
                <div className="px-3 py-2 bg-surface-subtle border-b border-border flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setDuesTab('receivables')}
                    className={`flex-1 px-2.5 py-1 rounded font-label text-label-sm cursor-pointer transition-colors ${
                      duesTab === 'receivables'
                        ? 'bg-lavender-tint text-on-lavender-tint'
                        : 'text-on-surface-muted hover:text-on-surface'
                    }`}
                  >
                    Receivables ({(panels.customerReceivables || []).length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setDuesTab('payables')}
                    className={`flex-1 px-2.5 py-1 rounded font-label text-label-sm cursor-pointer transition-colors ${
                      duesTab === 'payables'
                        ? 'bg-lavender-tint text-on-lavender-tint'
                        : 'text-on-surface-muted hover:text-on-surface'
                    }`}
                  >
                    Payables ({(panels.supplierPayables || []).length})
                  </button>
                </div>
              )}
              {!can('viewPurchaseCost') || duesTab === 'receivables' ? (
                <table className="w-full text-left border-collapse">
                  <thead className="bg-table-header text-on-table-header">
                    <tr>
                      <th className="px-3 py-2 font-label text-label-sm">Customer</th>
                      <th className="px-3 py-2 font-label text-label-sm">Bills</th>
                      <th className="px-3 py-2 font-label text-label-sm text-right">Balance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border text-body-sm">
                    {(panels.customerReceivables || []).length === 0 ? (
                      <tr>
                        <td colSpan={3} className="px-3 py-6 text-center text-on-surface-muted">
                          No pending receivables
                        </td>
                      </tr>
                    ) : (
                      panels.customerReceivables.map((c) => (
                        <tr key={c._id || c.customerName} className="hover:bg-surface-subtle">
                          <td className="px-3 py-2">
                            {c._id ? (
                              <Link to={`/customers/${c._id}`} className="text-primary hover:underline">
                                {c.customerName}
                              </Link>
                            ) : (
                              c.customerName
                            )}
                          </td>
                          <td className="px-3 py-2">
                            <StatusBadge status={`${c.billCount} due`} />
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums font-medium">{formatINR(c.balance)}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              ) : (
                <table className="w-full text-left border-collapse">
                  <thead className="bg-table-header text-on-table-header">
                    <tr>
                      <th className="px-3 py-2 font-label text-label-sm">Supplier</th>
                      <th className="px-3 py-2 font-label text-label-sm">Due Date</th>
                      <th className="px-3 py-2 font-label text-label-sm text-right">Due (₹)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border text-body-sm">
                    {(panels.supplierPayables || []).length === 0 ? (
                      <tr>
                        <td colSpan={3} className="px-3 py-6 text-center text-on-surface-muted">
                          No pending payables
                        </td>
                      </tr>
                    ) : (
                      panels.supplierPayables.map((s) => (
                        <tr key={s._id} className="hover:bg-surface-subtle">
                          <td className="px-3 py-2">
                            <Link to={`/suppliers/${s._id}`} className="text-primary hover:underline">
                              {s.supplierName}
                            </Link>
                          </td>
                          <td className="px-3 py-2 text-on-surface-muted">{formatDate(s.nextDueDate)}</td>
                          <td className="px-3 py-2 text-right tabular-nums font-medium">{formatINR(s.due)}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              )}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
