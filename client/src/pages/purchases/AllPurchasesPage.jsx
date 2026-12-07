import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../../lib/api.js';
import { formatDate, formatINR } from '../../lib/format.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { EmptyState, Icon, Modal, PageHeader, SectionTabs, StatusBadge } from '../../components/common/UI.jsx';

const PURCHASE_TABS = [
  { label: 'All Purchases', to: '/purchases', end: true },
  { label: 'New Purchase', to: '/purchases/new' },
  { label: 'Purchase Return', to: '/purchases/returns' },
];
import { Shimmer, TableSkeleton } from '../../components/common/Skeleton.jsx';
import { InvoicePrintModal } from '../../components/print/InvoicePrintModal.jsx';

export function AllPurchasesPage() {
  const { profile, can } = useAuth();
  const { showToast } = useToast();
  const [searchParams] = useSearchParams();
  const urlQ = searchParams.get('q') || '';
  const [purchases, setPurchases] = useState([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState(urlQ);
  const [status, setStatus] = useState('ALL');
  const [detailPur, setDetailPur] = useState(null);
  const [printPur, setPrintPur] = useState(null);

  const [payPur, setPayPur] = useState(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState('Bank Transfer');
  const [payRef, setPayRef] = useState('');

  const reqIdRef = useRef(0);
  const loadPurchases = async (search = q, st = status) => {
    const reqId = ++reqIdRef.current;
    setLoading(true);
    try {
      const res = await api.get(`/purchases?q=${encodeURIComponent(search)}&status=${st}`);
      if (reqId === reqIdRef.current) setPurchases(res.purchases || []);
    } catch (err) {
      if (reqId === reqIdRef.current) showToast(err.message, 'error');
    } finally {
      if (reqId === reqIdRef.current) setLoading(false);
    }
  };

  useEffect(() => {
    setQ(urlQ);
    loadPurchases(urlQ, status);
  }, [urlQ]);

  const didMountStatus = useRef(false);
  useEffect(() => {
    if (!didMountStatus.current) {
      didMountStatus.current = true;
      return () => {
        didMountStatus.current = false;
      };
    }
    loadPurchases(q, status);
  }, [status]);

  const didMountSearch = useRef(false);
  useEffect(() => {
    if (!didMountSearch.current) {
      didMountSearch.current = true;
      return () => {
        didMountSearch.current = false;
      };
    }
    const timer = setTimeout(() => {
      loadPurchases(q, status);
    }, 280);
    return () => clearTimeout(timer);
  }, [q]);

  const handlePaySupplier = async (e) => {
    e.preventDefault();
    try {
      await api.post(`/purchases/${payPur._id}/pay`, {
        amount: Number(payAmount),
        method: payMethod,
        reference: payRef,
      });
      showToast('Supplier bill payment recorded.', 'success');
      setPayPur(null);
      loadPurchases();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleCancelPurchase = async (pur) => {
    if (!window.confirm(`Cancel & void purchase ${pur.purchaseNo}? Stock added by this bill will be deducted.`)) {
      return;
    }
    try {
      await api.post(`/purchases/${pur._id}/cancel`, {});
      showToast(`Purchase ${pur.purchaseNo} cancelled and stock reversed.`, 'success');
      setDetailPur(null);
      loadPurchases();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  return (
    <div className="flex flex-col gap-gutter-lg">
      <PageHeader
        title="All Purchases"
        subtitle="Track supplier purchase bills, stock-in records, print vouchers, and pending payables"
        actions={
          <Link
            to="/purchases/new"
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-primary hover:bg-primary-hover text-on-primary rounded font-label text-label-lg"
          >
            <Icon name="add" className="text-body-md" />
            New Purchase
          </Link>
        }
      />

      <SectionTabs tabs={PURCHASE_TABS} />

      <div className="bg-surface border border-border rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && loadPurchases()}
            placeholder="Search PO no, supplier bill no, supplier..."
            className="min-w-64 flex-1 max-w-sm px-3 py-2 border border-border rounded text-body-md"
          />
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="px-3 py-2 border border-border rounded text-body-md"
          >
            <option value="ALL">All Statuses</option>
            <option value="Paid">Paid</option>
            <option value="Partial">Partial</option>
            <option value="Unpaid">Unpaid</option>
            <option value="Cancelled">Cancelled</option>
          </select>
          <button
            type="button"
            onClick={() => loadPurchases(q, status)}
            className="px-3.5 py-2 bg-lavender-tint text-on-lavender-tint rounded font-label text-label-sm cursor-pointer"
          >
            Search
          </button>
        </div>
        <span className="font-body text-body-sm text-on-surface-muted">
          {loading ? <Shimmer className="h-3.5 w-16 rounded" /> : `${purchases.length} bills`}
        </span>
      </div>

      {loading ? (
        <TableSkeleton
          columns={[
            'PO No.',
            'Date',
            'Supplier',
            'Supplier Bill',
            { label: 'Total (₹)', align: 'right' },
            { label: 'Paid (₹)', align: 'right' },
            { label: 'Due (₹)', align: 'right' },
            'Status',
            { label: 'Actions', align: 'center' },
          ]}
          rows={6}
        />
      ) : purchases.length === 0 ? (
        <EmptyState
          icon="shopping_cart"
          title="No purchase entries yet"
          description="Record supplier purchases to automatically add tyres into inventory and track supplier payables."
          actionLabel="New Purchase Entry"
          actionTo="/purchases/new"
        />
      ) : (
        <div className="bg-surface border border-border rounded-lg overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-table-header text-on-table-header">
              <tr>
                <th className="px-4 py-3 font-label text-label-sm">PO No.</th>
                <th className="px-4 py-3 font-label text-label-sm">Date</th>
                <th className="px-4 py-3 font-label text-label-sm">Supplier</th>
                <th className="px-4 py-3 font-label text-label-sm">Supplier Bill</th>
                <th className="px-4 py-3 font-label text-label-sm text-right">Total (₹)</th>
                <th className="px-4 py-3 font-label text-label-sm text-right">Paid (₹)</th>
                <th className="px-4 py-3 font-label text-label-sm text-right">Due (₹)</th>
                <th className="px-4 py-3 font-label text-label-sm">Status</th>
                <th className="px-4 py-3 font-label text-label-sm text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border text-body-md">
              {purchases.map((p) => (
                <tr key={p._id} className="hover:bg-surface-subtle">
                  <td className="px-4 py-3 font-mono text-mono-sm font-semibold">
                    <button
                      type="button"
                      onClick={() => setDetailPur(p)}
                      className="text-primary hover:underline cursor-pointer"
                    >
                      {p.purchaseNo}
                    </button>
                  </td>
                  <td className="px-4 py-3 font-mono text-mono-sm text-on-surface-muted">{formatDate(p.date)}</td>
                  <td className="px-4 py-3">
                    <Link to={`/suppliers/${p.supplier}`} className="text-primary hover:underline font-medium">
                      {p.supplierName}
                    </Link>
                  </td>
                  <td className="px-4 py-3 font-mono text-mono-sm">{p.supplierInvoiceNo || '—'}</td>
                  <td className="px-4 py-3 text-right tabular-nums font-medium">{formatINR(p.grandTotal, 2)}</td>
                  <td className="px-4 py-3 text-right tabular-nums text-on-success-bg">{formatINR(p.paidAmount, 2)}</td>
                  <td className="px-4 py-3 text-right tabular-nums text-on-danger-bg">{formatINR(p.balanceDue, 2)}</td>
                  <td className="px-4 py-3">
                    <StatusBadge status={p.status} />
                  </td>
                  <td className="px-4 py-3 text-center">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setDetailPur(p)}
                        className="px-2 py-1 rounded border border-border hover:bg-surface-subtle font-label text-label-sm cursor-pointer"
                      >
                        View
                      </button>
                      <button
                        type="button"
                        onClick={() => setPrintPur(p)}
                        className="px-2 py-1 rounded bg-surface-subtle hover:bg-lavender-tint font-label text-label-sm cursor-pointer"
                      >
                        Print
                      </button>
                      {p.balanceDue > 0 && p.status !== 'Cancelled' && (
                        <button
                          type="button"
                          onClick={() => {
                            setPayPur(p);
                            setPayAmount(String(p.balanceDue));
                            setPayMethod('Bank Transfer');
                            setPayRef('');
                          }}
                          className="px-2 py-1 rounded bg-primary text-on-primary font-label text-label-sm cursor-pointer"
                        >
                          Pay Due
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal
        open={Boolean(detailPur)}
        title={`Purchase Voucher — ${detailPur?.purchaseNo}`}
        onClose={() => setDetailPur(null)}
        maxWidth="max-w-3xl"
      >
        {detailPur && (
          <div className="flex flex-col gap-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-body-sm bg-surface-subtle border border-border rounded p-3">
              <div>
                <span className="block text-on-surface-muted">Supplier</span>
                <strong>{detailPur.supplierName}</strong>
              </div>
              <div>
                <span className="block text-on-surface-muted">Date</span>
                <strong className="font-mono">{formatDate(detailPur.date)}</strong>
              </div>
              <div>
                <span className="block text-on-surface-muted">Supplier Bill</span>
                <strong className="font-mono">{detailPur.supplierInvoiceNo || '—'}</strong>
              </div>
              <div>
                <span className="block text-on-surface-muted">Status</span>
                <StatusBadge status={detailPur.status} />
              </div>
            </div>

            <div className="overflow-x-auto border border-border rounded">
              <table className="w-full text-left border-collapse text-body-sm">
                <thead className="bg-table-header text-on-table-header">
                  <tr>
                    <th className="p-2.5">Item</th>
                    <th className="p-2.5 text-right">Qty</th>
                    <th className="p-2.5 text-right">Rate</th>
                    <th className="p-2.5 text-right">Taxable</th>
                    <th className="p-2.5 text-right">GST</th>
                    <th className="p-2.5 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {(detailPur.items || []).map((it, idx) => (
                    <tr key={idx}>
                      <td className="p-2.5">
                        <strong>{it.name}</strong>{' '}
                        <span className="font-mono text-on-surface-muted">{it.tyreSize}</span>
                      </td>
                      <td className="p-2.5 text-right tabular-nums">{it.qty}</td>
                      <td className="p-2.5 text-right tabular-nums">{formatINR(it.purchasePrice, 2)}</td>
                      <td className="p-2.5 text-right tabular-nums">{formatINR(it.taxableAmount, 2)}</td>
                      <td className="p-2.5 text-right tabular-nums">{formatINR(it.gstAmount, 2)}</td>
                      <td className="p-2.5 text-right tabular-nums font-semibold">{formatINR(it.lineTotal, 2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border">
              <div className="flex items-center gap-2">
                {detailPur.status !== 'Cancelled' && (
                  <Link
                    to={`/purchases/returns?purchaseId=${detailPur._id}`}
                    className="px-3 py-1.5 border border-border rounded font-label text-label-sm"
                  >
                    Purchase Return
                  </Link>
                )}
                {can('deleteTransactions') && detailPur.status !== 'Cancelled' && (
                  <button
                    type="button"
                    onClick={() => handleCancelPurchase(detailPur)}
                    className="px-3 py-1.5 bg-danger-bg text-on-danger-bg rounded font-label text-label-sm cursor-pointer"
                  >
                    Cancel Purchase
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  setPrintPur(detailPur);
                  setDetailPur(null);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 bg-primary text-on-primary rounded font-label text-label-sm cursor-pointer"
              >
                <Icon name="print" className="text-body-md" />
                Print Voucher
              </button>
            </div>
          </div>
        )}
      </Modal>

      <Modal open={Boolean(payPur)} title={`Pay Supplier Bill — ${payPur?.purchaseNo}`} onClose={() => setPayPur(null)}>
        <form onSubmit={handlePaySupplier} className="flex flex-col gap-3">
          <p className="text-body-sm text-on-surface-muted">
            Supplier: <strong>{payPur?.supplierName}</strong> • Due: <strong>{formatINR(payPur?.balanceDue, 2)}</strong>
          </p>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm">Amount Paid (₹) *</span>
            <input
              required
              type="number"
              min="0.01"
              max={payPur?.balanceDue}
              step="0.01"
              value={payAmount}
              onChange={(e) => setPayAmount(e.target.value)}
              className="px-3 py-2 border border-border rounded tabular-nums"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm">Payment Method</span>
            <select
              value={payMethod}
              onChange={(e) => setPayMethod(e.target.value)}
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
              value={payRef}
              onChange={(e) => setPayRef(e.target.value)}
              className="px-3 py-2 border border-border rounded font-mono text-mono-sm"
            />
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setPayPur(null)} className="px-3 py-2 border border-border rounded cursor-pointer">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 bg-primary text-on-primary rounded font-label text-label-sm cursor-pointer">
              Record Payment
            </button>
          </div>
        </form>
      </Modal>

      <InvoicePrintModal purchase={printPur} profile={profile} onClose={() => setPrintPur(null)} />
    </div>
  );
}
