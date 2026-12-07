import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../../lib/api.js';
import { formatDate, formatINR } from '../../lib/format.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { EmptyState, Icon, Modal, PageHeader, SectionTabs, StatusBadge } from '../../components/common/UI.jsx';

const SALES_TABS = [
  { label: 'All Sales', to: '/sales', end: true },
  { label: 'New Sale (POS)', to: '/sales/new' },
  { label: 'Sales Return', to: '/sales/returns' },
];
import { Shimmer, TableSkeleton } from '../../components/common/Skeleton.jsx';
import { InvoicePrintModal } from '../../components/print/InvoicePrintModal.jsx';

export function AllSalesPage() {
  const { profile, can } = useAuth();
  const { showToast } = useToast();
  const [searchParams] = useSearchParams();

  const urlQ = searchParams.get('q') || '';
  const [sales, setSales] = useState([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState(urlQ);
  const [status, setStatus] = useState('ALL');
  const [printSale, setPrintSale] = useState(null);
  const [detailSale, setDetailSale] = useState(null);

  const [paySale, setPaySale] = useState(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState('Cash');
  const [payRef, setPayRef] = useState('');

  const reqIdRef = useRef(0);
  const loadSales = async (search = q, st = status) => {
    const reqId = ++reqIdRef.current;
    setLoading(true);
    try {
      const res = await api.get(`/sales?q=${encodeURIComponent(search)}&status=${st}`);
      if (reqId === reqIdRef.current) setSales(res.sales || []);
    } catch (err) {
      if (reqId === reqIdRef.current) showToast(err.message, 'error');
    } finally {
      if (reqId === reqIdRef.current) setLoading(false);
    }
  };

  useEffect(() => {
    setQ(urlQ);
    loadSales(urlQ, status);
  }, [urlQ]);

  const didMountStatus = useRef(false);
  useEffect(() => {
    if (!didMountStatus.current) {
      didMountStatus.current = true;
      return () => {
        didMountStatus.current = false;
      };
    }
    loadSales(q, status);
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
      loadSales(q, status);
    }, 280);
    return () => clearTimeout(timer);
  }, [q]);

  const handleCollectPayment = async (e) => {
    e.preventDefault();
    try {
      await api.post(`/sales/${paySale._id}/pay`, {
        amount: Number(payAmount),
        method: payMethod,
        reference: payRef,
      });
      showToast('Payment collected and ledger updated.', 'success');
      setPaySale(null);
      loadSales();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleCancelSale = async (sale) => {
    if (!window.confirm(`Cancel & void invoice ${sale.invoiceNo}? Stock will be restored and cash/bank entries reversed.`)) {
      return;
    }
    try {
      await api.post(`/sales/${sale._id}/cancel`, {});
      showToast(`Invoice ${sale.invoiceNo} cancelled and stock restored.`, 'success');
      setDetailSale(null);
      loadSales();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  return (
    <div className="flex flex-col gap-gutter-lg">
      <PageHeader
        title="All Sales"
        subtitle="Manage customer invoices, inspect cost & margins, collect dues, print or void bills"
        actions={
          <Link
            to="/sales/new"
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-primary hover:bg-primary-hover text-on-primary rounded font-label text-label-lg"
          >
            <Icon name="add" className="text-body-md" />
            New Sale / Billing
          </Link>
        }
      />

      <SectionTabs tabs={SALES_TABS} />

      <div className="bg-surface border border-border rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && loadSales()}
            placeholder="Search invoice no, customer, mobile, vehicle..."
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
            <option value="Credit">Credit</option>
            <option value="Cancelled">Cancelled</option>
          </select>
          <button
            type="button"
            onClick={() => loadSales(q, status)}
            className="px-3.5 py-2 bg-lavender-tint text-on-lavender-tint rounded font-label text-label-sm cursor-pointer"
          >
            Search
          </button>
        </div>
        <span className="font-body text-body-sm text-on-surface-muted">
          {loading ? <Shimmer className="h-3.5 w-20 rounded" /> : `${sales.length} invoices`}
        </span>
      </div>

      {loading ? (
        <TableSkeleton
          columns={[
            'Invoice No.',
            'Date',
            'Customer',
            { label: 'Taxable (₹)', align: 'right' },
            ...(can('viewPurchaseCost') ? [{ label: 'Cost (₹)', align: 'right' }] : []),
            ...(can('viewProfitMargins') ? [{ label: 'Margin', align: 'right' }] : []),
            { label: 'Total (₹)', align: 'right' },
            { label: 'Due (₹)', align: 'right' },
            'Status',
            { label: 'Actions', align: 'center' },
          ]}
          rows={6}
        />
      ) : sales.length === 0 ? (
        <EmptyState
          icon="receipt_long"
          title="No sales invoices yet"
          description="Create your first real customer bill to track GST, stock deductions, margins, and cash/bank receipts."
          actionLabel="Create First Sale"
          actionTo="/sales/new"
        />
      ) : (
        <div className="bg-surface border border-border rounded-lg overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-table-header text-on-table-header">
              <tr>
                <th className="px-3 py-3 font-label text-label-sm">Invoice No.</th>
                <th className="px-3 py-3 font-label text-label-sm">Date</th>
                <th className="px-3 py-3 font-label text-label-sm">Customer</th>
                <th className="px-3 py-3 font-label text-label-sm text-right">Taxable (₹)</th>
                {can('viewPurchaseCost') && (
                  <th className="px-3 py-3 font-label text-label-sm text-right">Cost (₹)</th>
                )}
                {can('viewProfitMargins') && (
                  <th className="px-3 py-3 font-label text-label-sm text-right">Margin</th>
                )}
                <th className="px-3 py-3 font-label text-label-sm text-right">Total (₹)</th>
                <th className="px-3 py-3 font-label text-label-sm text-right">Due (₹)</th>
                <th className="px-3 py-3 font-label text-label-sm">Status</th>
                <th className="px-3 py-3 font-label text-label-sm text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border text-body-md">
              {sales.map((s) => {
                const netTaxable = (s.taxableTotal || 0) - (s.returnedTaxable || 0);
                const netCost = (s.costTotal || 0) - (s.returnedCost || 0);
                const margin = s.netMargin !== undefined ? s.netMargin : netTaxable - netCost;
                const marginPct = netTaxable > 0 ? (margin / netTaxable) * 100 : 0;

                return (
                  <tr key={s._id} className="hover:bg-surface-subtle">
                    <td className="px-3 py-3 font-mono text-mono-sm font-semibold">
                      <button
                        type="button"
                        onClick={() => setDetailSale(s)}
                        className="text-primary hover:underline cursor-pointer"
                      >
                        {s.invoiceNo}
                      </button>
                    </td>
                    <td className="px-3 py-3 font-mono text-mono-sm text-on-surface-muted">{formatDate(s.date)}</td>
                    <td className="px-3 py-3">
                      {s.customer ? (
                        <Link to={`/customers/${s.customer}`} className="text-primary hover:underline font-medium">
                          {s.customerName}
                        </Link>
                      ) : (
                        s.customerName
                      )}
                      {s.vehicleRegNo && (
                        <span className="block font-mono text-mono-sm text-on-surface-muted">{s.vehicleRegNo}</span>
                      )}
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums">{formatINR(netTaxable, 2)}</td>
                    {can('viewPurchaseCost') && (
                      <td className="px-3 py-3 text-right tabular-nums text-on-surface-muted">
                        {formatINR(netCost, 2)}
                      </td>
                    )}
                    {can('viewProfitMargins') && (
                      <td className="px-3 py-3 text-right tabular-nums text-body-sm">
                        {s.status === 'Cancelled' ? (
                          '—'
                        ) : (
                          <span className={margin >= 0 ? 'text-on-success-bg font-semibold' : 'text-on-danger-bg font-semibold'}>
                            {formatINR(margin)} ({marginPct.toFixed(1)}%)
                          </span>
                        )}
                      </td>
                    )}
                    <td className="px-3 py-3 text-right tabular-nums font-medium">{formatINR(s.grandTotal, 2)}</td>
                    <td className="px-3 py-3 text-right tabular-nums text-on-danger-bg">{formatINR(s.balanceDue, 2)}</td>
                    <td className="px-3 py-3">
                      <StatusBadge status={s.status} />
                    </td>
                    <td className="px-3 py-3 text-center">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setDetailSale(s)}
                          className="px-2 py-1 rounded border border-border hover:bg-surface-subtle font-label text-label-sm cursor-pointer"
                        >
                          View
                        </button>
                        <button
                          type="button"
                          onClick={() => setPrintSale(s)}
                          className="px-2 py-1 rounded bg-surface-subtle hover:bg-lavender-tint text-on-surface font-label text-label-sm cursor-pointer"
                        >
                          Print
                        </button>
                        {s.balanceDue > 0 && s.status !== 'Cancelled' && (
                          <button
                            type="button"
                            onClick={() => {
                              setPaySale(s);
                              setPayAmount(String(s.balanceDue));
                              setPayMethod('Cash');
                              setPayRef('');
                            }}
                            className="px-2 py-1 rounded bg-primary text-on-primary font-label text-label-sm cursor-pointer"
                          >
                            Collect
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Invoice Detail Modal */}
      <Modal
        open={Boolean(detailSale)}
        title={`Invoice Details — ${detailSale?.invoiceNo}`}
        onClose={() => setDetailSale(null)}
        maxWidth="max-w-3xl"
      >
        {detailSale && (
          <div className="flex flex-col gap-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-body-sm bg-surface-subtle border border-border rounded p-3">
              <div>
                <span className="block text-on-surface-muted">Customer</span>
                <strong>{detailSale.customerName}</strong>
              </div>
              <div>
                <span className="block text-on-surface-muted">Date</span>
                <strong className="font-mono">{formatDate(detailSale.date)}</strong>
              </div>
              <div>
                <span className="block text-on-surface-muted">Vehicle</span>
                <strong className="font-mono">{detailSale.vehicleRegNo || '—'}</strong>
              </div>
              <div>
                <span className="block text-on-surface-muted">Status</span>
                <StatusBadge status={detailSale.status} />
              </div>
            </div>

            <div className="overflow-x-auto border border-border rounded">
              <table className="w-full text-left border-collapse text-body-sm">
                <thead className="bg-table-header text-on-table-header">
                  <tr>
                    <th className="p-2.5">Item</th>
                    <th className="p-2.5 text-right">Qty</th>
                    <th className="p-2.5 text-right">Taxable</th>
                    {can('viewPurchaseCost') && <th className="p-2.5 text-right">Cost</th>}
                    {can('viewPurchaseCost') && can('viewProfitMargins') && <th className="p-2.5 text-right">Margin</th>}
                    <th className="p-2.5 text-right">GST</th>
                    <th className="p-2.5 text-right">Line Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {(detailSale.items || []).map((it, idx) => {
                    const cost = (it.costAtSale || 0) * it.qty;
                    const margin = (it.taxableAmount || 0) - cost;
                    return (
                      <tr key={idx}>
                        <td className="p-2.5">
                          <strong>{it.name}</strong>{' '}
                          <span className="font-mono text-on-surface-muted">{it.tyreSize}</span>
                        </td>
                        <td className="p-2.5 text-right tabular-nums">{it.qty}</td>
                        <td className="p-2.5 text-right tabular-nums">{formatINR(it.taxableAmount, 2)}</td>
                        {can('viewPurchaseCost') && (
                          <td className="p-2.5 text-right tabular-nums text-on-surface-muted">{formatINR(cost, 2)}</td>
                        )}
                        {can('viewPurchaseCost') && can('viewProfitMargins') && (
                          <td className="p-2.5 text-right tabular-nums text-on-success-bg font-medium">
                            {formatINR(margin, 2)}
                          </td>
                        )}
                        <td className="p-2.5 text-right tabular-nums">{formatINR(it.gstAmount, 2)}</td>
                        <td className="p-2.5 text-right tabular-nums font-semibold">{formatINR(it.lineTotal, 2)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border">
              <div className="flex items-center gap-2">
                {detailSale.status !== 'Cancelled' && (
                  <Link
                    to={`/sales/returns?saleId=${detailSale._id}`}
                    className="px-3 py-1.5 border border-border rounded font-label text-label-sm"
                  >
                    Sales Return
                  </Link>
                )}
                {can('deleteTransactions') && detailSale.status !== 'Cancelled' && (
                  <button
                    type="button"
                    onClick={() => handleCancelSale(detailSale)}
                    className="px-3 py-1.5 bg-danger-bg text-on-danger-bg rounded font-label text-label-sm cursor-pointer"
                  >
                    Cancel / Void Bill
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  setPrintSale(detailSale);
                  setDetailSale(null);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 bg-primary text-on-primary rounded font-label text-label-sm cursor-pointer"
              >
                <Icon name="print" className="text-body-md" />
                Print Invoice
              </button>
            </div>
          </div>
        )}
      </Modal>

      <Modal open={Boolean(paySale)} title={`Collect Payment — ${paySale?.invoiceNo}`} onClose={() => setPaySale(null)}>
        <form onSubmit={handleCollectPayment} className="flex flex-col gap-3">
          <p className="text-body-sm text-on-surface-muted">
            Customer: <strong>{paySale?.customerName}</strong> • Remaining Due:{' '}
            <strong>{formatINR(paySale?.balanceDue, 2)}</strong>
          </p>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm">Amount Received (₹) *</span>
            <input
              required
              type="number"
              min="0.01"
              max={paySale?.balanceDue}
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
              <option value="Cash">Cash</option>
              <option value="UPI">UPI</option>
              <option value="Bank Transfer">Bank Transfer</option>
              <option value="Card">Card</option>
              <option value="Cheque">Cheque</option>
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm">Reference / UTR</span>
            <input
              value={payRef}
              onChange={(e) => setPayRef(e.target.value)}
              className="px-3 py-2 border border-border rounded font-mono text-mono-sm"
            />
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setPaySale(null)} className="px-3 py-2 border border-border rounded cursor-pointer">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 bg-primary text-on-primary rounded font-label text-label-sm cursor-pointer">
              Save Receipt
            </button>
          </div>
        </form>
      </Modal>

      <InvoicePrintModal sale={printSale} profile={profile} onClose={() => setPrintSale(null)} />
    </div>
  );
}
