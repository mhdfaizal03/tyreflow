import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../../lib/api.js';
import { formatDate, formatINR } from '../../lib/format.js';
import { useToast } from '../../context/ToastContext.jsx';
import { Icon, KpiCard, Modal, PageHeader, StatusBadge } from '../../components/common/UI.jsx';
import { DetailPageSkeleton } from '../../components/common/Skeleton.jsx';

export function CustomerDetailPage() {
  const { id } = useParams();
  const { showToast } = useToast();

  const [detail, setDetail] = useState(null);
  const [stockFilter, setStockFilter] = useState('');
  const [loading, setLoading] = useState(true);

  const [payOpen, setPayOpen] = useState(false);
  const [payForm, setPayForm] = useState({ amount: '', method: 'UPI', reference: '', notes: '' });

  const loadDetail = async (isActive = () => true) => {
    setLoading(true);
    try {
      const res = await api.get(`/customers/${id}`);
      if (isActive()) setDetail(res);
    } catch (err) {
      if (isActive()) showToast(err.message, 'error');
    } finally {
      if (isActive()) setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    setDetail(null);
    setStockFilter('');
    setPayOpen(false);
    setPayForm({ amount: '', method: 'UPI', reference: '', notes: '' });
    loadDetail(() => active);
    return () => {
      active = false;
    };
  }, [id]);

  const handleReceivePayment = async (e) => {
    e.preventDefault();
    try {
      await api.post(`/customers/${id}/payments`, {
        ...payForm,
        amount: Number(payForm.amount),
      });
      showToast('Payment received and applied to oldest dues.', 'success');
      setPayOpen(false);
      setPayForm({ amount: '', method: 'UPI', reference: '', notes: '' });
      loadDetail();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  if (loading && !detail) {
    return <DetailPageSkeleton />;
  }

  const c = detail?.customer || {};
  const k = detail?.kpis || {};
  const stockTaken = (detail?.itemizedStockTaken || []).filter((item) => {
    const q = stockFilter.trim().toLowerCase();
    return (
      !q ||
      item.name.toLowerCase().includes(q) ||
      (item.tyreSize || '').toLowerCase().includes(q) ||
      item.invoiceNo.toLowerCase().includes(q)
    );
  });

  return (
    <div className="flex flex-col gap-gutter-lg">
      <div className="flex flex-col gap-2">
        <nav aria-label="Breadcrumb" className="no-print flex items-center gap-1.5 font-label text-label-sm text-on-surface-muted">
          <Link to="/customers" className="hover:text-primary hover:underline">
            Customers
          </Link>
          <span aria-hidden="true">/</span>
          <span className="text-on-surface">{c.name || 'Customer Details'}</span>
        </nav>
        <PageHeader
          title="Customer Details & Stock Ledger"
          subtitle="Complete customer profile, tyres taken with unit pricing, and payment history"
          actions={
            <>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1 px-3.5 py-2 bg-surface border border-border rounded font-label text-label-lg cursor-pointer"
              >
                <Icon name="print" className="text-body-md" />
                Print Statement
              </button>
              <button
                type="button"
                onClick={() => {
                  setPayForm({ amount: String(k.outstandingDue || ''), method: 'UPI', reference: '', notes: '' });
                  setPayOpen(true);
                }}
                className="inline-flex items-center gap-1 px-3.5 py-2 bg-lavender-tint text-on-lavender-tint border border-border rounded font-label text-label-lg cursor-pointer"
              >
                <Icon name="payments" className="text-body-md" />
                Receive Payment
              </button>
              <Link
                to={`/sales/new?customerId=${id}`}
                className="inline-flex items-center gap-1 px-4 py-2 bg-primary text-on-primary rounded font-label text-label-lg"
              >
                <Icon name="add" className="text-body-md" />
                New Bill
              </Link>
            </>
          }
        />
      </div>

      <section className="bg-surface border border-border rounded-lg p-5 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
          <div className="flex items-center gap-2">
            <h2 className="font-title text-title-md text-on-surface">{c.name}</h2>
            <StatusBadge status={c.type} />
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-body-md">
          <div>
            <span className="block font-label text-label-sm text-on-surface-muted">Mobile</span>
            <span className="font-mono text-mono-sm">{c.mobile}</span>
          </div>
          <div>
            <span className="block font-label text-label-sm text-on-surface-muted">GSTIN</span>
            <span className="font-mono text-mono-sm">{c.gstin || '—'}</span>
          </div>
          <div>
            <span className="block font-label text-label-sm text-on-surface-muted">Registered Vehicles</span>
            <span className="font-mono text-mono-sm">
              {c.vehicles?.map((v) => v.regNo).filter(Boolean).join(', ') || '—'}
            </span>
          </div>
          <div>
            <span className="block font-label text-label-sm text-on-surface-muted">Address &amp; Credit Limit</span>
            <span>
              {c.address || '—'} • Limit {formatINR(c.creditLimit)}
            </span>
          </div>
        </div>
      </section>

      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-md">
        <KpiCard label="Total Billed Amount" value={formatINR(k.totalBilled)} hint={`${k.invoiceCount || 0} invoices`} />
        <KpiCard label="Total Paid" value={formatINR(k.totalPaid)} tone="success" />
        <KpiCard label="Outstanding Due" value={formatINR(k.outstandingDue)} tone="danger" />
        <KpiCard label="Total Stock Taken" value={`${k.totalTyres || 0} Tyres`} />
      </section>

      <section className="bg-surface border border-border rounded-lg p-5 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-title text-title-md">Stocks &amp; Tyres Taken</h2>
            <p className="text-body-sm text-on-surface-muted">Itemized tyres &amp; services supplied with exact unit rate and total</p>
          </div>
          <input
            type="search"
            value={stockFilter}
            onChange={(e) => setStockFilter(e.target.value)}
            placeholder="Filter tyre, size, invoice..."
            className="px-3 py-1.5 border border-border rounded text-body-md"
          />
        </div>
        <div className="overflow-x-auto border border-border rounded-md">
          <table className="w-full text-left border-collapse">
            <thead className="bg-table-header text-on-table-header">
              <tr>
                <th className="px-3 py-2.5 font-label text-label-sm">Date</th>
                <th className="px-3 py-2.5 font-label text-label-sm">Invoice</th>
                <th className="px-3 py-2.5 font-label text-label-sm">Vehicle</th>
                <th className="px-3 py-2.5 font-label text-label-sm">Tyre &amp; Size</th>
                <th className="px-3 py-2.5 font-label text-label-sm text-center">Qty</th>
                <th className="px-3 py-2.5 font-label text-label-sm text-right">Unit Price (₹)</th>
                <th className="px-3 py-2.5 font-label text-label-sm text-right">GST %</th>
                <th className="px-3 py-2.5 font-label text-label-sm text-right">Line Total (₹)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border text-body-sm">
              {stockTaken.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-6 text-center text-on-surface-muted">
                    No itemized stock supplied to this customer yet.
                  </td>
                </tr>
              ) : (
                stockTaken.map((it, idx) => (
                  <tr key={idx}>
                    <td className="px-3 py-2 font-mono text-mono-sm text-on-surface-muted">{formatDate(it.date)}</td>
                    <td className="px-3 py-2 font-mono text-mono-sm">
                      <Link to={`/sales?q=${encodeURIComponent(it.invoiceNo)}`} className="text-primary hover:underline">
                        {it.invoiceNo}
                      </Link>
                    </td>
                    <td className="px-3 py-2 font-mono text-mono-sm">{it.vehicleRegNo || '—'}</td>
                    <td className="px-3 py-2 font-medium">
                      {it.name} <span className="font-mono text-mono-sm text-on-surface-muted">{it.tyreSize}</span>
                    </td>
                    <td className="px-3 py-2 text-center tabular-nums">{it.qty}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{formatINR(it.unitPrice, 2)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{it.gstRate}%</td>
                    <td className="px-3 py-2 text-right tabular-nums font-semibold">{formatINR(it.lineTotal, 2)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="bg-surface border border-border rounded-lg p-5 flex flex-col gap-3">
        <h2 className="font-title text-title-md">Payment Receipts History</h2>
        <div className="overflow-x-auto border border-border rounded-md">
          <table className="w-full text-left border-collapse">
            <thead className="bg-table-header text-on-table-header">
              <tr>
                <th className="px-3 py-2 font-label text-label-sm">Receipt No.</th>
                <th className="px-3 py-2 font-label text-label-sm">Date</th>
                <th className="px-3 py-2 font-label text-label-sm">Method</th>
                <th className="px-3 py-2 font-label text-label-sm">Reference</th>
                <th className="px-3 py-2 font-label text-label-sm text-right">Amount (₹)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border text-body-sm">
              {(detail?.payments || []).length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-6 text-center text-on-surface-muted">
                    No standalone payment receipts recorded yet.
                  </td>
                </tr>
              ) : (
                detail.payments.map((p) => (
                  <tr key={p._id}>
                    <td className="px-3 py-2 font-mono text-mono-sm font-semibold">{p.receiptNo}</td>
                    <td className="px-3 py-2 font-mono text-mono-sm text-on-surface-muted">{formatDate(p.date)}</td>
                    <td className="px-3 py-2">{p.method}</td>
                    <td className="px-3 py-2 font-mono text-mono-sm">{p.reference || '—'}</td>
                    <td className="px-3 py-2 text-right tabular-nums font-semibold text-on-success-bg">
                      {formatINR(p.amount, 2)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      <Modal open={payOpen} title={`Receive Payment — ${c.name || 'Customer'}`} onClose={() => setPayOpen(false)}>
        <form onSubmit={handleReceivePayment} className="flex flex-col gap-3">
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm">Amount Received (₹) *</span>
            <input
              required
              type="number"
              min="0.01"
              step="0.01"
              value={payForm.amount}
              onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })}
              className="px-3 py-2 border border-border rounded tabular-nums"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm">Method</span>
            <select
              value={payForm.method}
              onChange={(e) => setPayForm({ ...payForm, method: e.target.value })}
              className="px-3 py-2 border border-border rounded"
            >
              <option value="UPI">UPI</option>
              <option value="Cash">Cash</option>
              <option value="Bank Transfer">Bank Transfer</option>
              <option value="Card">Card</option>
              <option value="Cheque">Cheque</option>
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm">Reference / UTR</span>
            <input
              value={payForm.reference}
              onChange={(e) => setPayForm({ ...payForm, reference: e.target.value })}
              className="px-3 py-2 border border-border rounded font-mono text-mono-sm"
            />
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setPayOpen(false)} className="px-3 py-2 border border-border rounded cursor-pointer">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 bg-primary text-on-primary rounded font-label text-label-sm cursor-pointer">
              Save Receipt
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
