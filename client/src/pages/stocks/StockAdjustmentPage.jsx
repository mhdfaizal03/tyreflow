import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../../lib/api.js';
import { formatDateTime } from '../../lib/format.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { PageHeader, SectionTabs } from '../../components/common/UI.jsx';
import { FormSkeleton, TableSkeleton } from '../../components/common/Skeleton.jsx';
import { getInventoryTabs } from '../../lib/navTabs.js';

export function StockAdjustmentPage() {
  const { can } = useAuth();
  const { showToast } = useToast();
  const [searchParams] = useSearchParams();
  const preProductId = searchParams.get('productId') || '';
  const [products, setProducts] = useState([]);
  const [history, setHistory] = useState([]);
  const [productId, setProductId] = useState(preProductId);
  const [mode, setMode] = useState('ADD');
  const [qty, setQty] = useState(1);
  const [reason, setReason] = useState('Physical stock audit');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const loadAll = async () => {
    try {
      const [pRes, hRes] = await Promise.all([
        api.get('/products?active=true'),
        api.get('/stocks/history?type=ADJUSTMENT&limit=30'),
      ]);
      const physical = (pRes.products || []).filter((p) => !p.isService);
      setProducts(physical);
      if (preProductId && physical.some((p) => p._id === preProductId)) {
        setProductId(preProductId);
      } else if (!productId && physical.length > 0) {
        setProductId(physical[0]._id);
      }
      setHistory(hRes.entries || []);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const selected = products.find((p) => p._id === productId);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!productId) return;
    setSubmitting(true);
    try {
      await api.post('/stocks/adjust', {
        productId,
        mode,
        qty: Number(qty),
        reason,
      });
      showToast('Stock adjusted and logged in ledger.', 'success');
      await loadAll();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex flex-col gap-gutter-lg">
      <PageHeader
        title="Stock Adjustment"
        subtitle="Correct physical inventory counts for damages, audit variances, or opening stock"
      />

      <SectionTabs tabs={getInventoryTabs(can)} />

      {loading ? (
        <FormSkeleton sections={1} />
      ) : (
        <form onSubmit={handleSubmit} className="bg-surface border border-border rounded-lg p-5 grid grid-cols-1 md:grid-cols-5 gap-4 items-end">
        <label className="flex flex-col gap-1 md:col-span-2">
          <span className="font-label text-label-sm">Select Tyre SKU *</span>
          <select value={productId} onChange={(e) => setProductId(e.target.value)} className="px-3 py-2 border border-border rounded">
            {products.length === 0 && <option value="">No physical tyres available</option>}
            {products.map((p) => (
              <option key={p._id} value={p._id}>
                {p.name} ({p.tyreSize || p.sku}) — Current: {p.currentStock}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="font-label text-label-sm">Mode</span>
          <select value={mode} onChange={(e) => setMode(e.target.value)} className="px-3 py-2 border border-border rounded">
            <option value="ADD">Add (+)</option>
            <option value="SUBTRACT">Deduct (-)</option>
            <option value="SET">Set Exact Qty</option>
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="font-label text-label-sm">
            Quantity {selected ? `(Curr: ${selected.currentStock})` : ''}
          </span>
          <input
            required
            type="number"
            min={0}
            value={qty}
            onChange={(e) => setQty(e.target.value)}
            className="px-3 py-2 border border-border rounded tabular-nums"
          />
        </label>
        <label className="flex flex-col gap-1 md:col-span-4">
          <span className="font-label text-label-sm">Reason *</span>
          <input
            required
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="e.g. Physical count variance / Damaged tyre write-off"
            className="px-3 py-2 border border-border rounded"
          />
        </label>
        <button
          type="submit"
          disabled={submitting || !productId}
          className="px-4 py-2 bg-primary hover:bg-primary-hover text-on-primary rounded font-label text-label-lg cursor-pointer disabled:opacity-60"
        >
          {submitting ? 'Saving...' : 'Apply Adjustment'}
        </button>
      </form>
      )}

      <section className="bg-surface border border-border rounded-lg p-5 flex flex-col gap-3">
        <h2 className="font-title text-title-md">Recent Stock Adjustments</h2>
        {loading ? (
          <TableSkeleton
            columns={[
              { label: 'Date & Time', width: 'w-28' },
              { label: 'Product', width: 'w-44' },
              { label: 'Change', align: 'right', width: 'w-16' },
              { label: 'Balance After', align: 'right', width: 'w-20' },
              { label: 'Reason', width: 'w-40' },
              { label: 'By', width: 'w-24' },
            ]}
            rows={5}
          />
        ) : (
        <div className="overflow-x-auto border border-border rounded-md">
          <table className="w-full text-left border-collapse">
            <thead className="bg-table-header text-on-table-header">
              <tr>
                <th className="px-3 py-2 font-label text-label-sm">Date &amp; Time</th>
                <th className="px-3 py-2 font-label text-label-sm">Product</th>
                <th className="px-3 py-2 font-label text-label-sm text-right">Change</th>
                <th className="px-3 py-2 font-label text-label-sm text-right">Balance After</th>
                <th className="px-3 py-2 font-label text-label-sm">Reason</th>
                <th className="px-3 py-2 font-label text-label-sm">By</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border text-body-sm">
              {history.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-center text-on-surface-muted">
                    No manual stock adjustments recorded yet.
                  </td>
                </tr>
              ) : (
                history.map((h) => (
                  <tr key={h._id}>
                    <td className="px-3 py-2 font-mono text-mono-sm text-on-surface-muted">{formatDateTime(h.createdAt)}</td>
                    <td className="px-3 py-2 font-medium">{h.productName}</td>
                    <td className={`px-3 py-2 text-right tabular-nums font-semibold ${h.qtyChange > 0 ? 'text-on-success-bg' : 'text-on-danger-bg'}`}>
                      {h.qtyChange > 0 ? `+${h.qtyChange}` : h.qtyChange}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">{h.balanceAfter}</td>
                    <td className="px-3 py-2">{h.reason}</td>
                    <td className="px-3 py-2 text-on-surface-muted">{h.createdByName || '—'}</td>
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
