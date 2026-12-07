import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../../lib/api.js';
import { formatDate, formatINR, todayISO } from '../../lib/format.js';
import { useToast } from '../../context/ToastContext.jsx';
import { PageHeader, SectionTabs } from '../../components/common/UI.jsx';

const SALES_TABS = [
  { label: 'All Sales', to: '/sales', end: true },
  { label: 'New Sale (POS)', to: '/sales/new' },
  { label: 'Sales Return', to: '/sales/returns' },
];
import { FormSkeleton, TableSkeleton } from '../../components/common/Skeleton.jsx';

export function SalesReturnPage() {
  const { showToast } = useToast();
  const [searchParams] = useSearchParams();

  const [sales, setSales] = useState([]);
  const [returns, setReturns] = useState([]);
  const [selectedSaleId, setSelectedSaleId] = useState(searchParams.get('saleId') || '');
  const [date, setDate] = useState(todayISO());
  const [reason, setReason] = useState('Wrong Tyre Size Selected');
  const [refundMode, setRefundMode] = useState('Cash Refund');
  const [refundReference, setRefundReference] = useState('');
  const [notes, setNotes] = useState('');
  const [returnLines, setReturnLines] = useState([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const loadData = async () => {
    try {
      const [sRes, rRes] = await Promise.all([api.get('/sales'), api.get('/sales-returns')]);
      const list = (sRes.sales || []).filter((s) => s.status !== 'Cancelled');
      setSales(list);
      setReturns(rRes.returns || []);
      if ((!selectedSaleId || !list.some((s) => s._id === selectedSaleId)) && list.length > 0) {
        setSelectedSaleId(list[0]._id);
      }
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const selectedSale = sales.find((s) => s._id === selectedSaleId) || null;

  useEffect(() => {
    if (!selectedSale) {
      setReturnLines([]);
      return;
    }
    setReturnLines(
      (selectedSale.items || []).map((it) => ({
        productId: it.product,
        name: it.name,
        brand: it.brand,
        tyreSize: it.tyreSize,
        soldQty: it.qty,
        alreadyReturned: it.returnedQty || 0,
        returnQty: 0,
        unitPrice: it.lineTotal / it.qty,
        gstRate: it.gstRate,
        restock: !it.isService,
      }))
    );
  }, [selectedSaleId, sales]);

  const totalRefund = returnLines.reduce((s, r) => s + r.returnQty * r.unitPrice, 0);

  const handleSubmit = async (e) => {
    e.preventDefault();
    const activeItems = returnLines.filter((r) => r.returnQty > 0);
    if (!selectedSale || activeItems.length === 0) {
      showToast('Enter a return quantity greater than 0 for at least one item.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      const res = await api.post('/sales-returns', {
        date,
        saleId: selectedSale._id,
        reason,
        refundMode,
        refundReference,
        notes,
        items: activeItems.map((i) => ({
          productId: i.productId,
          returnQty: Number(i.returnQty),
          restock: Boolean(i.restock),
        })),
      });
      showToast(`Sales return ${res.salesReturn.returnNo} processed.`, 'success');
      setNotes('');
      setRefundReference('');
      await loadData();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex flex-col gap-gutter-lg">
      <PageHeader
        title="Sales Return"
        subtitle="Process customer tyre returns, adjust stock automatically, and issue refunds or credit adjustments"
      />

      <SectionTabs tabs={SALES_TABS} />

      {loading ? (
        <FormSkeleton sections={1} showTable />
      ) : (
        <form onSubmit={handleSubmit} className="bg-surface border border-border rounded-lg p-5 flex flex-col gap-gutter-lg">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-gutter-md">
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm text-on-surface-muted">Return Date</span>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="px-3 py-2 border border-border rounded font-mono text-mono-sm"
            />
          </label>
          <label className="flex flex-col gap-1 md:col-span-2">
            <span className="font-label text-label-sm text-on-surface-muted">Original Invoice No.</span>
            <select
              value={selectedSaleId}
              onChange={(e) => setSelectedSaleId(e.target.value)}
              className="px-3 py-2 border border-border rounded font-mono text-mono-sm"
            >
              {sales.length === 0 && <option value="">No invoices available</option>}
              {sales.map((s) => (
                <option key={s._id} value={s._id}>
                  {s.invoiceNo} — {s.customerName} ({formatINR(s.grandTotal)})
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm text-on-surface-muted">Return Reason</span>
            <select
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="px-3 py-2 border border-border rounded text-body-md"
            >
              <option>Wrong Tyre Size Selected</option>
              <option>Unused Tyre Exchange</option>
              <option>Manufacturing Defect / Warranty</option>
              <option>Customer Cancellation</option>
            </select>
          </label>
        </div>

        <div className="w-full border border-border rounded-md overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-table-header text-on-table-header">
              <tr>
                <th className="px-3 py-2.5 font-label text-label-sm">Product</th>
                <th className="px-3 py-2.5 font-label text-label-sm">Size</th>
                <th className="px-3 py-2.5 font-label text-label-sm text-right">Sold</th>
                <th className="px-3 py-2.5 font-label text-label-sm text-right">Returned</th>
                <th className="px-3 py-2.5 font-label text-label-sm text-right">Return Qty</th>
                <th className="px-3 py-2.5 font-label text-label-sm text-right">Unit Rate (₹)</th>
                <th className="px-3 py-2.5 font-label text-label-sm text-center">Restock</th>
                <th className="px-3 py-2.5 font-label text-label-sm text-right">Refund Total (₹)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border text-body-md">
              {returnLines.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-6 text-center text-on-surface-muted">
                    Select an invoice above to load sold items.
                  </td>
                </tr>
              ) : (
                returnLines.map((line, idx) => {
                  const maxAllowed = Math.max(0, line.soldQty - line.alreadyReturned);
                  return (
                    <tr key={line.productId}>
                      <td className="px-3 py-2.5 font-medium">{line.name}</td>
                      <td className="px-3 py-2.5 font-mono text-mono-sm text-on-surface-muted">{line.tyreSize || '—'}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{line.soldQty}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-on-surface-muted">{line.alreadyReturned}</td>
                      <td className="px-3 py-2.5 text-right">
                        <input
                          type="number"
                          min={0}
                          max={maxAllowed}
                          value={line.returnQty}
                          onChange={(e) => {
                            const val = Math.min(maxAllowed, Math.max(0, Number(e.target.value || 0)));
                            setReturnLines((prev) => prev.map((x, i) => (i === idx ? { ...x, returnQty: val } : x)));
                          }}
                          className="w-16 px-2 py-1 text-right border border-border rounded tabular-nums"
                        />
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{formatINR(line.unitPrice, 2)}</td>
                      <td className="px-3 py-2.5 text-center">
                        <input
                          type="checkbox"
                          checked={line.restock}
                          onChange={(e) =>
                            setReturnLines((prev) =>
                              prev.map((x, i) => (i === idx ? { ...x, restock: e.target.checked } : x))
                            )
                          }
                        />
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums font-semibold">
                        {formatINR(line.returnQty * line.unitPrice, 2)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-gutter-md items-end">
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm text-on-surface-muted">Refund / Credit Mode</span>
            <select
              value={refundMode}
              onChange={(e) => setRefundMode(e.target.value)}
              className="px-3 py-2 border border-border rounded text-body-md"
            >
              <option>Cash Refund</option>
              <option>UPI / Bank Refund</option>
              <option>Adjust Against Customer Credit</option>
              <option>Issue Credit Note</option>
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm text-on-surface-muted">Refund Ref / UTR</span>
            <input
              value={refundReference}
              onChange={(e) => setRefundReference(e.target.value)}
              placeholder="Optional UTR / Ref"
              className="px-3 py-2 border border-border rounded font-mono text-mono-sm"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm text-on-surface-muted">Inspection Notes</span>
            <input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Inspection or exchange note"
              className="px-3 py-2 border border-border rounded text-body-md"
            />
          </label>
          <div className="flex items-center justify-between bg-surface-subtle border border-border rounded p-3">
            <span className="font-label text-label-lg">Total Refund:</span>
            <span className="font-headline text-headline-md text-primary tabular-nums">{formatINR(totalRefund, 2)}</span>
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={submitting}
            className="px-5 py-2 bg-primary hover:bg-primary-hover text-on-primary rounded font-label text-label-lg cursor-pointer"
          >
            {submitting ? 'Processing...' : 'Process Sales Return'}
          </button>
        </div>
      </form>
      )}

      {/* Recent Sales Returns */}
      <section className="bg-surface border border-border rounded-lg p-5 flex flex-col gap-3">
        <h2 className="font-title text-title-md text-on-surface">Recent Sales Returns</h2>
        {loading ? (
          <TableSkeleton
            columns={[
              { label: 'Return Ref', width: 'w-24' },
              { label: 'Date', width: 'w-20' },
              { label: 'Original Invoice', width: 'w-28' },
              { label: 'Customer', width: 'w-32' },
              { label: 'Refund Mode', width: 'w-28' },
              { label: 'Amount (₹)', align: 'right', width: 'w-20' },
            ]}
            rows={4}
          />
        ) : (
        <div className="overflow-x-auto border border-border rounded-md">
          <table className="w-full text-left border-collapse">
            <thead className="bg-table-header text-on-table-header">
              <tr>
                <th className="px-3 py-2 font-label text-label-sm">Return Ref</th>
                <th className="px-3 py-2 font-label text-label-sm">Date</th>
                <th className="px-3 py-2 font-label text-label-sm">Original Invoice</th>
                <th className="px-3 py-2 font-label text-label-sm">Customer</th>
                <th className="px-3 py-2 font-label text-label-sm">Refund Mode</th>
                <th className="px-3 py-2 font-label text-label-sm text-right">Amount (₹)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border text-body-sm">
              {returns.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-center text-on-surface-muted">
                    No sales returns recorded yet.
                  </td>
                </tr>
              ) : (
                returns.map((r) => (
                  <tr key={r._id}>
                    <td className="px-3 py-2 font-mono text-mono-sm font-semibold">{r.returnNo}</td>
                    <td className="px-3 py-2 font-mono text-mono-sm text-on-surface-muted">{formatDate(r.date)}</td>
                    <td className="px-3 py-2 font-mono text-mono-sm">{r.invoiceNo}</td>
                    <td className="px-3 py-2">{r.customerName}</td>
                    <td className="px-3 py-2">{r.refundMode}</td>
                    <td className="px-3 py-2 text-right tabular-nums font-semibold">{formatINR(r.grandTotal, 2)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        )}
      </section>
    </div>
  );
}
