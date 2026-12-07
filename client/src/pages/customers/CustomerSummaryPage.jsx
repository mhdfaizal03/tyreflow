import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../lib/api.js';
import { downloadCSV, formatDate, formatINR } from '../../lib/format.js';
import { useToast } from '../../context/ToastContext.jsx';
import { EmptyState, Icon, KpiCard, PageHeader, SectionTabs, StatusBadge } from '../../components/common/UI.jsx';
import { KpiGridSkeleton, TableSkeleton } from '../../components/common/Skeleton.jsx';
import { getCustomerTabs } from '../../lib/navTabs.js';

export function CustomerSummaryPage() {
  const { showToast } = useToast();
  const [data, setData] = useState(null);
  const [q, setQ] = useState('');
  const [type, setType] = useState('ALL');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .get('/customers/summary')
      .then((res) => setData(res))
      .catch((err) => showToast(err.message, 'error'))
      .finally(() => setLoading(false));
  }, []);

  const k = data?.kpis || {};
  const rows = (data?.rows || []).filter((r) => {
    const matchType = type === 'ALL' || r.type === type;
    const matchQ =
      !q.trim() ||
      r.name.toLowerCase().includes(q.toLowerCase()) ||
      r.mobile.includes(q) ||
      (r.gstin || '').toLowerCase().includes(q.toLowerCase());
    return matchType && matchQ;
  });

  const handleExport = () => {
    downloadCSV(
      'customer-purchase-summary.csv',
      ['Customer', 'Mobile', 'Type', 'Bills', 'Tyres', 'Total Billed', 'Total Paid', 'Balance Due'],
      rows.map((r) => [r.name, r.mobile, r.type, r.billCount, r.totalTyres, r.totalBilled, r.totalPaid, r.outstandingBalance])
    );
    showToast('Customer purchase summary exported.', 'success');
  };

  return (
    <div className="flex flex-col gap-gutter-lg">
      <PageHeader
        title="Customer Purchase Summary"
        subtitle="Cross-customer sales breakdown, realization rate, credit outstanding, and brand totals"
        actions={
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-surface border border-border rounded font-label text-label-lg cursor-pointer"
          >
            <Icon name="download" className="text-body-md" />
            Export CSV
          </button>
        }
      />

      <SectionTabs tabs={getCustomerTabs()} />

      {loading ? (
        <KpiGridSkeleton count={6} colsClass="grid-cols-1 sm:grid-cols-2 lg:grid-cols-6" />
      ) : (
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-gutter-md">
          <KpiCard label="Total Sales (All)" value={formatINR(k.totalSalesAll)} hint={`${k.totalInvoices || 0} invoices`} />
          <KpiCard label="Total Collected" value={formatINR(k.totalCollectedAll)} hint={`${k.realizationRate || 0}% realization`} tone="success" />
          <KpiCard label="Credit Outstanding" value={formatINR(k.totalCreditOutstanding)} tone="danger" />
          <KpiCard label="Total Tyres Sold" value={`${k.totalTyres || 0} Tyres`} />
          <KpiCard label="Average Bill Value" value={formatINR(k.avgBillValue)} />
          <KpiCard label="Discounts Allowed" value={formatINR(k.totalDiscounts)} />
        </section>
      )}

      <section className="bg-surface border border-border rounded-lg p-5 flex flex-col gap-gutter-md">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 flex-1">
            <input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search customer, mobile, GSTIN..."
              className="min-w-64 flex-1 max-w-sm px-3 py-2 border border-border rounded"
            />
            <select value={type} onChange={(e) => setType(e.target.value)} className="px-3 py-2 border border-border rounded">
              <option value="ALL">All Types</option>
              <option value="Fleet">Fleet</option>
              <option value="Garage">Garage</option>
              <option value="Retail">Retail</option>
            </select>
          </div>
          <span className="text-body-sm text-on-surface-muted">Showing {rows.length} customers</span>
        </div>

        {loading ? (
          <TableSkeleton
            columns={[
              'Customer',
              'Type',
              { label: 'Bills', align: 'center' },
              { label: 'Tyres', align: 'center' },
              { label: 'Billed (₹)', align: 'right' },
              { label: 'Paid (₹)', align: 'right' },
              { label: 'Due (₹)', align: 'right' },
              'Last Purchase',
              { label: 'Details', align: 'right' },
            ]}
            rows={5}
          />
        ) : rows.length === 0 ? (
          <EmptyState icon="group" title="No customer purchase records yet" description="Create customers and record sales bills to view customer purchase analytics." />
        ) : (
          <div className="overflow-x-auto border border-border rounded-md">
            <table className="w-full text-left border-collapse">
              <thead className="bg-table-header text-on-table-header">
                <tr>
                  <th className="px-4 py-3 font-label text-label-sm">Customer</th>
                  <th className="px-4 py-3 font-label text-label-sm">Type</th>
                  <th className="px-4 py-3 font-label text-label-sm text-center">Bills</th>
                  <th className="px-4 py-3 font-label text-label-sm text-center">Tyres</th>
                  <th className="px-4 py-3 font-label text-label-sm text-right">Billed (₹)</th>
                  <th className="px-4 py-3 font-label text-label-sm text-right">Paid (₹)</th>
                  <th className="px-4 py-3 font-label text-label-sm text-right">Due (₹)</th>
                  <th className="px-4 py-3 font-label text-label-sm">Last Purchase</th>
                  <th className="px-4 py-3 font-label text-label-sm text-right">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border text-body-md">
                {rows.map((r) => (
                  <tr key={r._id} className="hover:bg-surface-subtle">
                    <td className="px-4 py-3 font-medium">
                      {r.name}
                      <span className="block font-mono text-mono-sm text-on-surface-muted">{r.mobile}</span>
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={r.type} />
                    </td>
                    <td className="px-4 py-3 text-center tabular-nums">{r.billCount}</td>
                    <td className="px-4 py-3 text-center tabular-nums">{r.totalTyres}</td>
                    <td className="px-4 py-3 text-right tabular-nums font-semibold">{formatINR(r.totalBilled)}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-on-success-bg">{formatINR(r.totalPaid)}</td>
                    <td className="px-4 py-3 text-right tabular-nums font-semibold text-on-danger-bg">{formatINR(r.outstandingBalance)}</td>
                    <td className="px-4 py-3 font-mono text-mono-sm text-on-surface-muted">{formatDate(r.lastPurchaseDate)}</td>
                    <td className="px-4 py-3 text-right">
                      <Link to={`/customers/${r._id}`} className="text-primary hover:underline font-label text-label-sm">
                        Full Ledger
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {(data?.brandBreakdown || []).length > 0 && (
        <section className="bg-surface border border-border rounded-lg p-5 flex flex-col gap-3">
          <h2 className="font-title text-title-md">Customer Sales by Tyre Brand</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {data.brandBreakdown.map((b) => (
              <div key={b.brand} className="p-4 rounded-md border border-border bg-surface-subtle flex flex-col gap-1">
                <span className="font-label text-label-sm text-on-surface-muted">{b.brand}</span>
                <span className="font-headline text-headline-md tabular-nums">{formatINR(b.revenue)}</span>
                <span className="text-body-sm text-on-surface-muted tabular-nums">
                  {b.tyresSold} Tyres • Avg {formatINR(b.avgUnitPrice)}/unit
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
