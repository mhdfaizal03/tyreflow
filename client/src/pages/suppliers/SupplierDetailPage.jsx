import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../../lib/api.js';
import { formatDate, formatINR } from '../../lib/format.js';
import { useToast } from '../../context/ToastContext.jsx';
import { Icon, KpiCard, Modal, PageHeader, StatusBadge } from '../../components/common/UI.jsx';
import { DetailPageSkeleton } from '../../components/common/Skeleton.jsx';

export function SupplierDetailPage() {
  const { id } = useParams();
  const { showToast } = useToast();
  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(true);
  const [payOpen, setPayOpen] = useState(false);
  const [payForm, setPayForm] = useState({ amount: '', method: 'Bank Transfer', reference: '', notes: '' });

  const loadDetail = async (isActive = () => true) => {
    setLoading(true);
    try {
      const res = await api.get(`/suppliers/${id}`);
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
    setPayOpen(false);
    setPayForm({ amount: '', method: 'Bank Transfer', reference: '', notes: '' });
    loadDetail(() => active);
    return () => {
      active = false;
    };
  }, [id]);

  const handlePay = async (e) => {
    e.preventDefault();
    try {
      await api.post(`/suppliers/${id}/payments`, {
        ...payForm,
        amount: Number(payForm.amount),
      });
      showToast('Supplier payment recorded.', 'success');
      setPayOpen(false);
      loadDetail();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  if (loading && !detail) {
    return <DetailPageSkeleton />;
  }

  const s = detail?.supplier || {};
  const k = detail?.kpis || {};

  return (
    <div className="flex flex-col gap-gutter-lg">
      <div className="flex flex-col gap-2">
        <nav aria-label="Breadcrumb" className="no-print flex items-center gap-1.5 font-label text-label-sm text-on-surface-muted">
          <Link to="/suppliers" className="hover:text-primary hover:underline">
            Suppliers
          </Link>
          <span aria-hidden="true">/</span>
          <span className="text-on-surface">{s.name || 'Supplier Ledger'}</span>
        </nav>
        <PageHeader
          title={s.name || 'Supplier Ledger'}
          subtitle={`${s.category || ''} • ${s.mobile || ''} ${s.gstin ? `• GSTIN: ${s.gstin}` : ''}`}
          actions={
            <>
              <button
                type="button"
                onClick={() => {
                  setPayForm({ amount: String(k.outstandingDue || ''), method: 'Bank Transfer', reference: '', notes: '' });
                  setPayOpen(true);
                }}
                className="inline-flex items-center gap-1 px-3.5 py-2 bg-lavender-tint text-on-lavender-tint border border-border rounded font-label text-label-lg cursor-pointer"
              >
                <Icon name="payments" className="text-body-md" />
                Make Payment
              </button>
              <Link
                to={`/purchases/new?supplierId=${id}`}
                className="inline-flex items-center gap-1 px-4 py-2 bg-primary text-on-primary rounded font-label text-label-lg"
              >
                <Icon name="add" className="text-body-md" />
                New Purchase
              </Link>
            </>
          }
        />
      </div>

      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-md">
        <KpiCard label="Total Purchases" value={formatINR(k.totalPurchases)} hint={`${k.billCount || 0} bills`} />
        <KpiCard label="Total Paid" value={formatINR(k.totalPaid)} tone="success" />
        <KpiCard label="Payable Due" value={formatINR(k.outstandingDue)} tone="danger" />
        <KpiCard label="Credit Terms" value={`${s.creditPeriodDays ?? 30} Days`} />
      </section>

      <section className="bg-surface border border-border rounded-lg p-5 flex flex-col gap-3">
        <h2 className="font-title text-title-md">Purchase Bills</h2>
        <div className="overflow-x-auto border border-border rounded-md">
          <table className="w-full text-left border-collapse">
            <thead className="bg-table-header text-on-table-header">
              <tr>
                <th className="px-3 py-2 font-label text-label-sm">PO No.</th>
                <th className="px-3 py-2 font-label text-label-sm">Date</th>
                <th className="px-3 py-2 font-label text-label-sm">Supplier Bill</th>
                <th className="px-3 py-2 font-label text-label-sm text-right">Total (₹)</th>
                <th className="px-3 py-2 font-label text-label-sm text-right">Paid (₹)</th>
                <th className="px-3 py-2 font-label text-label-sm text-right">Due (₹)</th>
                <th className="px-3 py-2 font-label text-label-sm">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border text-body-sm">
              {(detail?.purchases || []).length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-6 text-center text-on-surface-muted">
                    No purchase bills recorded for this supplier yet.
                  </td>
                </tr>
              ) : (
                detail.purchases.map((p) => (
                  <tr key={p._id}>
                    <td className="px-3 py-2 font-mono text-mono-sm font-semibold">
                      <Link to={`/purchases?q=${encodeURIComponent(p.purchaseNo)}`} className="text-primary hover:underline">
                        {p.purchaseNo}
                      </Link>
                    </td>
                    <td className="px-3 py-2 font-mono text-mono-sm text-on-surface-muted">{formatDate(p.date)}</td>
                    <td className="px-3 py-2 font-mono text-mono-sm">{p.supplierInvoiceNo || '—'}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{formatINR(p.grandTotal, 2)}</td>
                    <td className="px-3 py-2 text-right tabular-nums text-on-success-bg">{formatINR(p.paidAmount, 2)}</td>
                    <td className="px-3 py-2 text-right tabular-nums text-on-danger-bg">{formatINR(p.balanceDue, 2)}</td>
                    <td className="px-3 py-2">
                      <StatusBadge status={p.status} />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="bg-surface border border-border rounded-lg p-5 flex flex-col gap-3">
        <h2 className="font-title text-title-md">Payment History</h2>
        <div className="overflow-x-auto border border-border rounded-md">
          <table className="w-full text-left border-collapse">
            <thead className="bg-table-header text-on-table-header">
              <tr>
                <th className="px-3 py-2 font-label text-label-sm">Voucher</th>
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
                    No standalone supplier payments yet.
                  </td>
                </tr>
              ) : (
                detail.payments.map((p) => (
                  <tr key={p._id}>
                    <td className="px-3 py-2 font-mono text-mono-sm">{p.receiptNo}</td>
                    <td className="px-3 py-2 font-mono text-mono-sm text-on-surface-muted">{formatDate(p.date)}</td>
                    <td className="px-3 py-2">{p.method}</td>
                    <td className="px-3 py-2 font-mono text-mono-sm">{p.reference || '—'}</td>
                    <td className="px-3 py-2 text-right tabular-nums font-semibold">{formatINR(p.amount, 2)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      <Modal open={payOpen} title={`Pay Supplier — ${s.name || 'Supplier'}`} onClose={() => setPayOpen(false)}>
        <form onSubmit={handlePay} className="flex flex-col gap-3">
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm">Amount (₹) *</span>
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
            <span className="font-label text-label-sm">Payment Method</span>
            <select
              value={payForm.method}
              onChange={(e) => setPayForm({ ...payForm, method: e.target.value })}
              className="px-3 py-2 border border-border rounded"
            >
              <option value="Bank Transfer">Bank Transfer</option>
              <option value="UPI">UPI</option>
              <option value="Cash">Cash</option>
              <option value="Cheque">Cheque</option>
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm">UTR / Reference</span>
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
              Record Payment
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
