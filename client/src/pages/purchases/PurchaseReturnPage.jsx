import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../../lib/api.js';
import { formatDate, formatINR, todayISO } from '../../lib/format.js';
import { useToast } from '../../context/ToastContext.jsx';
import { PageHeader, SectionTabs } from '../../components/common/UI.jsx';

const PURCHASE_TABS = [
  { label: 'All Purchases', to: '/purchases', end: true },
  { label: 'New Purchase', to: '/purchases/new' },
  { label: 'Purchase Return', to: '/purchases/returns' },
];
import { FormSkeleton, TableSkeleton } from '../../components/common/Skeleton.jsx';

export function PurchaseReturnPage() {
  const { showToast } = useToast();
  const [searchParams] = useSearchParams();

  const [purchases, setPurchases] = useState([]);
  const [returns, setReturns] = useState([]);
  const [selectedPurchaseId, setSelectedPurchaseId] = useState(searchParams.get('purchaseId') || '');
  const [date, setDate] = useState(todayISO());
  const [reason, setReason] = useState('Damaged in Transit');
  const [settlementMode, setSettlementMode] = useState('Adjust Against Payable');
  const [refundAccount, setRefundAccount] = useState('BANK');
  const [notes, setNotes] = useState('');
  const [returnLines, setReturnLines] = useState([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const loadData = async () => {
    try {
      const [pRes, rRes] = await Promise.all([api.get('/purchases'), api.get('/purchase-returns')]);
      const list = (pRes.purchases || []).filter((p) => p.status !== 'Cancelled');
      setPurchases(list);
      setReturns(rRes.returns || []);
      if ((!selectedPurchaseId || !list.some((p) => p._id === selectedPurchaseId)) && list.length > 0) {
        setSelectedPurchaseId(list[0]._id);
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

  const selectedPur = purchases.find((p) => p._id === selectedPurchaseId) || null;

  useEffect(() => {
    if (!selectedPur) {
      setReturnLines([]);
      return;
    }
    setReturnLines(
      (selectedPur.items || []).map((it) => ({
        productId: it.product,
        name: it.name,
        brand: it.brand,
        tyreSize: it.tyreSize,
        purchasedQty: it.qty,
        alreadyReturned: it.returnedQty || 0,
        returnQty: 0,
        unitTotal: it.lineTotal / it.qty,
        deductStock: true,
      }))
    );
  }, [selectedPurchaseId, purchases]);

  const debitNoteTotal = returnLines.reduce((s, r) => s + r.returnQty * r.unitTotal, 0);

  const handleSubmit = async (e) => {
    e.preventDefault();
    const activeItems = returnLines.filter((r) => r.returnQty > 0);
    if (!selectedPur || activeItems.length === 0) {
      showToast('Enter a return quantity > 0 for at least one item.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      const res = await api.post('/purchase-returns', {
        date,
        purchaseId: selectedPur._id,
        reason,
        settlementMode,
        refundAccount: settlementMode === 'Bank / Cash Refund' ? refundAccount : 'BANK',
        notes,
        items: activeItems.map((i) => ({
          productId: i.productId,
          returnQty: Number(i.returnQty),
          deductStock: Boolean(i.deductStock),
        })),
      });
      showToast(`Purchase return ${res.purchaseReturn.returnNo} recorded.`, 'success');
      setNotes('');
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
        title="Purchase Return"
        subtitle="Return defective or excess tyres to suppliers, deduct stock, and issue debit notes"
      />

      <SectionTabs tabs={PURCHASE_TABS} />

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
            <span className="font-label text-label-sm text-on-surface-muted">Original Purchase PO</span>
            <select
              value={selectedPurchaseId}
              onChange={(e) => setSelectedPurchaseId(e.target.value)}
              className="px-3 py-2 border border-border rounded font-mono text-mono-sm"
            >
              {purchases.length === 0 && <option value="">No purchases available</option>}
              {purchases.map((p) => (
                <option key={p._id} value={p._id}>
                  {p.purchaseNo} — {p.supplierName} ({formatINR(p.grandTotal)})
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm text-on-surface-muted">Reason</span>
            <select
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="px-3 py-2 border border-border rounded text-body-md"
            >
              <option>Damaged in Transit</option>
              <option>Wrong Tyre Size Delivered</option>
              <option>Manufacturing Claim</option>
              <option>Excess Stock Return</option>
            </select>
          </label>
        </div>

        <div className="w-full border border-border rounded-md overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-table-header text-on-table-header">
              <tr>
                <th className="px-3 py-2.5 font-label text-label-sm">Product</th>
                <th className="px-3 py-2.5 font-label text-label-sm">Size</th>
                <th className="px-3 py-2.5 font-label text-label-sm text-right">Purchased</th>
                <th className="px-3 py-2.5 font-label text-label-sm text-right">Returned</th>
                <th className="px-3 py-2.5 font-label text-label-sm text-right">Return Qty</th>
                <th className="px-3 py-2.5 font-label text-label-sm text-right">Rate incl GST (₹)</th>
                <th className="px-3 py-2.5 font-label text-label-sm text-center">Deduct Stock</th>
                <th className="px-3 py-2.5 font-label text-label-sm text-right">Debit Note (₹)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border text-body-md">
              {returnLines.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-6 text-center text-on-surface-muted">
                    Select a purchase bill above to load items.
                  </td>
                </tr>
              ) : (
                returnLines.map((line, idx) => {
                  const maxAllowed = Math.max(0, line.purchasedQty - line.alreadyReturned);
                  return (
                    <tr key={line.productId}>
                      <td className="px-3 py-2.5 font-medium">{line.name}</td>
                      <td className="px-3 py-2.5 font-mono text-mono-sm text-on-surface-muted">{line.tyreSize}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{line.purchasedQty}</td>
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
                      <td className="px-3 py-2.5 text-right tabular-nums">{formatINR(line.unitTotal, 2)}</td>
                      <td className="px-3 py-2.5 text-center">
                        <input
                          type="checkbox"
                          checked={line.deductStock}
                          onChange={(e) =>
                            setReturnLines((prev) =>
                              prev.map((x, i) => (i === idx ? { ...x, deductStock: e.target.checked } : x))
                            )
                          }
                        />
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums font-semibold">
                        {formatINR(line.returnQty * line.unitTotal, 2)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md items-end">
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm text-on-surface-muted">Settlement Mode</span>
            <select
              value={settlementMode}
              onChange={(e) => setSettlementMode(e.target.value)}
              className="px-3 py-2 border border-border rounded text-body-md"
            >
              <option>Adjust Against Payable</option>
              <option>Issue Debit Note</option>
              <option>Bank / Cash Refund</option>
            </select>
          </label>
          {settlementMode === 'Bank / Cash Refund' && (
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-on-surface-muted">Refund Received In</span>
              <select
                value={refundAccount}
                onChange={(e) => setRefundAccount(e.target.value)}
                className="px-3 py-2 border border-border rounded text-body-md"
              >
                <option value="BANK">Bank Account</option>
                <option value="CASH">Cash Drawer</option>
              </select>
            </label>
          )}
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm text-on-surface-muted">Notes</span>
            <input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Transporter or debit note notes"
              className="px-3 py-2 border border-border rounded text-body-md"
            />
          </label>
          <div className="flex items-center justify-between bg-surface-subtle border border-border rounded p-3">
            <span className="font-label text-label-lg">Debit Note Total:</span>
            <span className="font-headline text-headline-md text-primary tabular-nums">{formatINR(debitNoteTotal, 2)}</span>
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={submitting}
            className="px-5 py-2 bg-primary hover:bg-primary-hover text-on-primary rounded font-label text-label-lg cursor-pointer"
          >
            {submitting ? 'Processing...' : 'Save Purchase Return'}
          </button>
        </div>
      </form>
      )}

      <section className="bg-surface border border-border rounded-lg p-5 flex flex-col gap-3">
        <h2 className="font-title text-title-md text-on-surface">Recent Purchase Returns</h2>
        {loading ? (
          <TableSkeleton
            columns={[
              { label: 'Return Ref', width: 'w-24' },
              { label: 'Date', width: 'w-20' },
              { label: 'Original PO', width: 'w-28' },
              { label: 'Supplier', width: 'w-32' },
              { label: 'Settlement', width: 'w-28' },
              { label: 'Debit Note (₹)', align: 'right', width: 'w-20' },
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
                <th className="px-3 py-2 font-label text-label-sm">Original PO</th>
                <th className="px-3 py-2 font-label text-label-sm">Supplier</th>
                <th className="px-3 py-2 font-label text-label-sm">Settlement</th>
                <th className="px-3 py-2 font-label text-label-sm text-right">Debit Note (₹)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border text-body-sm">
              {returns.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-center text-on-surface-muted">
                    No purchase returns recorded yet.
                  </td>
                </tr>
              ) : (
                returns.map((r) => (
                  <tr key={r._id}>
                    <td className="px-3 py-2 font-mono text-mono-sm font-semibold">{r.returnNo}</td>
                    <td className="px-3 py-2 font-mono text-mono-sm text-on-surface-muted">{formatDate(r.date)}</td>
                    <td className="px-3 py-2 font-mono text-mono-sm">{r.purchaseNo}</td>
                    <td className="px-3 py-2">{r.supplierName}</td>
                    <td className="px-3 py-2">{r.settlementMode}</td>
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
