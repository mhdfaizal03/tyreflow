import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../../lib/api.js';
import { downloadCSV, formatINR } from '../../lib/format.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { Icon, KpiCard, Modal, PageHeader } from '../../components/common/UI.jsx';
import { KpiGridSkeleton, Shimmer, TableSkeleton } from '../../components/common/Skeleton.jsx';

export function ReportsPage() {
  const { can } = useAuth();
  const { showToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const urlType = searchParams.get('type') || 'daily-sales';
  const [reportType, setReportType] = useState(urlType);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [search, setSearch] = useState('');
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);

  // Cash <-> Bank Transfer Modal
  const [transferOpen, setTransferOpen] = useState(false);
  const [transfer, setTransfer] = useState({ fromAccount: 'CASH', toAccount: 'BANK', amount: '', notes: 'Cash deposit to bank' });

  const loadReport = async (type = reportType) => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ type });
      if (from) qs.set('from', from);
      if (to) qs.set('to', to);
      const res = await api.get(`/reports?${qs.toString()}`);
      setReport(res);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  const reportGroups = [
    {
      key: 'sales',
      label: 'Sales',
      icon: 'point_of_sale',
      items: [
        { value: 'daily-sales', label: 'Daily Sales' },
        ...(can('viewPurchaseCost') || can('viewProfitMargins')
          ? [{ value: 'monthly-sales', label: 'Monthly Sales' }]
          : []),
      ],
    },
    {
      key: 'stock',
      label: 'Stock',
      icon: 'tire_repair',
      items: [
        { value: 'stock', label: 'Stock Summary' },
        { value: 'low-stock', label: 'Low Stock' },
      ],
    },
    {
      key: 'dues',
      label: 'Dues',
      icon: 'payments',
      items: [
        { value: 'customer-outstanding', label: 'Customer Dues' },
        ...(can('viewPurchaseCost') ? [{ value: 'supplier-outstanding', label: 'Supplier Dues' }] : []),
      ],
    },
    {
      key: 'cash-profit',
      label: can('viewProfitMargins') || can('viewPurchaseCost') ? 'Cash & Profit' : 'Expenses',
      icon: 'account_balance',
      items: [
        { value: 'expense', label: 'Shop Expenses' },
        ...(can('viewPurchaseCost') ? [{ value: 'purchase', label: 'Purchases' }] : []),
        ...(can('viewProfitMargins') ? [{ value: 'profit', label: 'Profit & Margin' }] : []),
        ...(can('viewPurchaseCost') || can('viewProfitMargins')
          ? [{ value: 'cash-bank', label: 'Cash & Bank' }]
          : []),
      ],
    },
  ];

  const allowedTypes = new Set(reportGroups.flatMap((g) => g.items.map((it) => it.value)));

  const activeGroup =
    reportGroups.find((g) => g.items.some((it) => it.value === reportType)) || reportGroups[0];

  const selectReport = (type) => {
    setReportType(type);
    setSearchParams({ type });
  };

  useEffect(() => {
    const safeType = allowedTypes.has(urlType) ? urlType : 'daily-sales';
    setReportType(safeType);
    loadReport(safeType);
  }, [urlType]);

  const rows = (report?.rows || []).filter((r) => {
    const q = search.trim().toLowerCase();
    return !q || r.join(' ').toLowerCase().includes(q);
  });

  const handleExportCSV = () => {
    if (!report) return;
    downloadCSV(`${report.type}.csv`, report.columns || [], rows);
    showToast('Report exported to CSV.', 'success');
  };

  const handleTransfer = async (e) => {
    e.preventDefault();
    try {
      await api.post('/reports/cash-bank/transfer', {
        ...transfer,
        amount: Number(transfer.amount),
      });
      showToast('Cash/Bank contra transfer recorded.', 'success');
      setTransferOpen(false);
      setTransfer({ fromAccount: 'CASH', toAccount: 'BANK', amount: '', notes: 'Cash deposit to bank' });
      loadReport('cash-bank');
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  return (
    <div className="flex flex-col gap-gutter-lg">
      <PageHeader
        title="Reports"
        subtitle="Simple summaries for sales, tyre stock, pending dues, and cash & profit"
        actions={
          <>
            {reportType === 'cash-bank' && can('viewPurchaseCost') && (
              <button
                type="button"
                onClick={() => setTransferOpen(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-lavender-tint text-on-lavender-tint border border-border rounded font-label text-label-lg cursor-pointer"
              >
                <Icon name="swap_horiz" className="text-body-md" />
                Cash ↔ Bank Transfer
              </button>
            )}
            <button
              type="button"
              onClick={handleExportCSV}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-surface border border-border rounded font-label text-label-lg cursor-pointer"
            >
              <Icon name="table_view" className="text-body-md" />
              Export CSV / Excel
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-primary text-on-primary rounded font-label text-label-lg cursor-pointer"
            >
              <Icon name="print" className="text-body-md" />
              Print / PDF
            </button>
          </>
        }
      />

      <section className="no-print bg-surface border border-border rounded-lg p-4 flex flex-col gap-3">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
          {reportGroups.map((g) => {
            const isSelected = activeGroup.key === g.key;
            return (
              <button
                key={g.key}
                type="button"
                onClick={() => {
                  const first = g.items[0]?.value;
                  if (first && !g.items.some((i) => i.value === reportType)) {
                    selectReport(first);
                  }
                }}
                className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-md border font-label text-label-lg cursor-pointer transition-colors ${
                  isSelected
                    ? 'bg-lavender-tint text-on-lavender-tint border-brand-purple'
                    : 'bg-surface-subtle text-on-surface border-border hover:bg-surface'
                }`}
              >
                <Icon name={g.icon} className="text-title-md shrink-0" />
                <span className="truncate">{g.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-end justify-between gap-3 pt-1 border-t border-border">
          <div className="flex flex-wrap items-center gap-1.5">
            {activeGroup.items.map((item) => (
              <button
                key={item.value}
                type="button"
                onClick={() => selectReport(item.value)}
                className={`px-3 py-1.5 rounded-full font-label text-label-sm cursor-pointer transition-colors ${
                  reportType === item.value
                    ? 'bg-primary text-on-primary'
                    : 'bg-surface-subtle text-on-surface hover:bg-lavender-tint'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-end gap-2">
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-on-surface-muted">From</span>
              <input
                type="date"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
                className="px-2.5 py-1.5 border border-border rounded font-mono text-mono-sm"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-on-surface-muted">To</span>
              <input
                type="date"
                value={to}
                onChange={(e) => setTo(e.target.value)}
                className="px-2.5 py-1.5 border border-border rounded font-mono text-mono-sm"
              />
            </label>
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter rows..."
              className="px-3 py-1.5 border border-border rounded text-body-md w-44"
            />
            <button
              type="button"
              onClick={() => loadReport(reportType)}
              className="px-3.5 py-1.5 bg-primary text-on-primary rounded font-label text-label-sm cursor-pointer"
            >
              Run
            </button>
          </div>
        </div>
      </section>

      {loading ? (
        <KpiGridSkeleton count={4} />
      ) : (
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-md">
          {(report?.kpis || []).map((k) => (
            <KpiCard
              key={k.label}
              label={k.label}
              value={k.isCurrency ? formatINR(k.value) : k.value}
              tone={k.tone || 'default'}
            />
          ))}
        </section>
      )}

      <section className="bg-surface border border-border rounded-lg p-5 flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <h2 className="font-title text-title-md">{report?.title || 'Report'}</h2>
          <span className="text-body-sm text-on-surface-muted tabular-nums">
            {loading ? <Shimmer className="h-3.5 w-20 rounded" /> : `${rows.length} entries`}
          </span>
        </div>
        {loading ? (
          <TableSkeleton
            columns={report?.columns || ['Reference', 'Date', 'Party / Item', 'Mode', 'Amount (₹)']}
            rows={6}
          />
        ) : (
          <div className="overflow-x-auto border border-border rounded-md">
            <table className="w-full text-left border-collapse">
              <thead className="bg-table-header text-on-table-header">
                <tr>
                  {(report?.columns || []).map((col, idx, arr) => (
                    <th
                      key={col}
                      className={`px-4 py-3 font-label text-label-sm ${idx === arr.length - 1 ? 'text-right' : ''}`}
                    >
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border text-body-md">
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan={report?.columns?.length || 5} className="px-4 py-8 text-center text-on-surface-muted">
                      No records found for the selected report &amp; date range.
                    </td>
                  </tr>
                ) : (
                  rows.map((r, idx) => (
                    <tr key={idx} className="hover:bg-surface-subtle">
                      {r.map((cell, cIdx) => {
                        const isLast = cIdx === r.length - 1;
                        const formatted =
                          typeof cell === 'number' ? formatINR(cell, 2) : cell;
                        return (
                          <td
                            key={cIdx}
                            className={`px-4 py-3 tabular-nums ${isLast ? 'text-right font-semibold' : ''}`}
                          >
                            {formatted}
                          </td>
                        );
                      })}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <Modal open={transferOpen} title="Cash ↔ Bank Contra Transfer" onClose={() => setTransferOpen(false)}>
        <form onSubmit={handleTransfer} className="flex flex-col gap-3">
          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm">From Account</span>
              <select
                value={transfer.fromAccount}
                onChange={(e) =>
                  setTransfer((t) => ({
                    ...t,
                    fromAccount: e.target.value,
                    toAccount: e.target.value === 'CASH' ? 'BANK' : 'CASH',
                  }))
                }
                className="px-3 py-2 border border-border rounded"
              >
                <option value="CASH">Cash in Hand</option>
                <option value="BANK">Bank Account</option>
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm">To Account</span>
              <input readOnly value={transfer.toAccount === 'BANK' ? 'Bank Account' : 'Cash in Hand'} className="px-3 py-2 bg-surface-subtle border border-border rounded" />
            </label>
          </div>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm">Amount (₹) *</span>
            <input
              required
              type="number"
              min="0.01"
              step="0.01"
              value={transfer.amount}
              onChange={(e) => setTransfer((t) => ({ ...t, amount: e.target.value }))}
              className="px-3 py-2 border border-border rounded tabular-nums"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm">Particulars / Note</span>
            <input
              value={transfer.notes}
              onChange={(e) => setTransfer((t) => ({ ...t, notes: e.target.value }))}
              className="px-3 py-2 border border-border rounded"
            />
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setTransferOpen(false)} className="px-3 py-2 border border-border rounded cursor-pointer">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 bg-primary text-on-primary rounded font-label text-label-sm cursor-pointer">
              Record Transfer
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
