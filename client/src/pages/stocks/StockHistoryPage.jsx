import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../../lib/api.js';
import { formatDateTime } from '../../lib/format.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { EmptyState, PageHeader, SectionTabs, StatusBadge } from '../../components/common/UI.jsx';
import { TableSkeleton } from '../../components/common/Skeleton.jsx';
import { getInventoryTabs } from '../../lib/navTabs.js';

export function StockHistoryPage() {
  const { can } = useAuth();
  const { showToast } = useToast();
  const [searchParams] = useSearchParams();
  const urlQ = searchParams.get('q') || '';
  const [entries, setEntries] = useState([]);
  const [type, setType] = useState('ALL');
  const [q, setQ] = useState(urlQ);
  const [loading, setLoading] = useState(true);

  const reqIdRef = useRef(0);
  const loadHistory = async (search = q, movType = type) => {
    const reqId = ++reqIdRef.current;
    setLoading(true);
    try {
      const res = await api.get(`/stocks/history?type=${movType}&q=${encodeURIComponent(search)}`);
      if (reqId === reqIdRef.current) setEntries(res.entries || []);
    } catch (err) {
      if (reqId === reqIdRef.current) showToast(err.message, 'error');
    } finally {
      if (reqId === reqIdRef.current) setLoading(false);
    }
  };

  useEffect(() => {
    setQ(urlQ);
    loadHistory(urlQ, type);
  }, [urlQ]);

  const didMountType = useRef(false);
  useEffect(() => {
    if (!didMountType.current) {
      didMountType.current = true;
      return () => {
        didMountType.current = false;
      };
    }
    loadHistory(q, type);
  }, [type]);

  const didMountSearch = useRef(false);
  useEffect(() => {
    if (!didMountSearch.current) {
      didMountSearch.current = true;
      return () => {
        didMountSearch.current = false;
      };
    }
    const timer = setTimeout(() => {
      loadHistory(q, type);
    }, 280);
    return () => clearTimeout(timer);
  }, [q]);

  return (
    <div className="flex flex-col gap-gutter-lg">
      <PageHeader
        title="Stock Movement History"
        subtitle="Complete audit trail of opening stock, purchases, sales, returns, and adjustments"
      />

      <SectionTabs tabs={getInventoryTabs(can)} />

      <div className="bg-surface border border-border rounded-lg p-4 flex flex-wrap items-center gap-2">
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && loadHistory()}
          placeholder="Search product, tyre size, invoice/PO ref..."
          className="min-w-64 flex-1 max-w-sm px-3 py-2 border border-border rounded text-body-md"
        />
        <select value={type} onChange={(e) => setType(e.target.value)} className="px-3 py-2 border border-border rounded">
          <option value="ALL">All Movement Types</option>
          <option value="OPENING">Opening Stock</option>
          <option value="PURCHASE">Purchase (+)</option>
          <option value="SALE">Sale (-)</option>
          <option value="SALES_RETURN">Sales Return (+)</option>
          <option value="PURCHASE_RETURN">Purchase Return (-)</option>
          <option value="ADJUSTMENT">Manual Adjustment</option>
        </select>
        <button type="button" onClick={() => loadHistory(q, type)} className="px-3.5 py-2 bg-lavender-tint text-on-lavender-tint rounded font-label text-label-sm cursor-pointer">
          Filter
        </button>
      </div>

      {loading ? (
        <TableSkeleton
          columns={[
            'Date & Time',
            'Product',
            'Type',
            'Reference',
            { label: 'Qty Change', align: 'right' },
            { label: 'Balance After', align: 'right' },
            'Reason / Party',
          ]}
          rows={6}
        />
      ) : entries.length === 0 ? (
        <EmptyState
          icon="history"
          title="No stock movements recorded yet"
          description="Every opening balance, purchase, sale, return, and manual adjustment appears here automatically."
        />
      ) : (
        <div className="bg-surface border border-border rounded-lg overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-table-header text-on-table-header">
              <tr>
                <th className="px-4 py-3 font-label text-label-sm">Date &amp; Time</th>
                <th className="px-4 py-3 font-label text-label-sm">Product</th>
                <th className="px-4 py-3 font-label text-label-sm">Type</th>
                <th className="px-4 py-3 font-label text-label-sm">Reference</th>
                <th className="px-4 py-3 font-label text-label-sm text-right">Qty Change</th>
                <th className="px-4 py-3 font-label text-label-sm text-right">Balance After</th>
                <th className="px-4 py-3 font-label text-label-sm">Reason / Party</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border text-body-md">
              {entries.map((e) => (
                <tr key={e._id} className="hover:bg-surface-subtle">
                  <td className="px-4 py-3 font-mono text-mono-sm text-on-surface-muted">{formatDateTime(e.createdAt)}</td>
                  <td className="px-4 py-3 font-medium">
                    {e.productName} <span className="font-mono text-mono-sm text-on-surface-muted">{e.tyreSize}</span>
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={e.type} />
                  </td>
                  <td className="px-4 py-3 font-mono text-mono-sm">{e.referenceNo || '—'}</td>
                  <td className={`px-4 py-3 text-right tabular-nums font-bold ${e.qtyChange >= 0 ? 'text-on-success-bg' : 'text-on-danger-bg'}`}>
                    {e.qtyChange >= 0 ? `+${e.qtyChange}` : e.qtyChange}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums font-semibold">{e.balanceAfter}</td>
                  <td className="px-4 py-3 text-body-sm text-on-surface-muted">{e.reason}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
