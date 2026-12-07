import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../lib/api.js';
import { formatINR } from '../../lib/format.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { EmptyState, Icon, KpiCard, PageHeader, SectionTabs, StatusBadge } from '../../components/common/UI.jsx';
import { KpiGridSkeleton, TableSkeleton } from '../../components/common/Skeleton.jsx';
import { getInventoryTabs } from '../../lib/navTabs.js';
import { optimizeImageUrl } from '../../lib/imageUpload.js';

export function CurrentStockPage() {
  const { can } = useAuth();
  const { showToast } = useToast();

  const [rows, setRows] = useState([]);
  const [summary, setSummary] = useState({});
  const [audit, setAudit] = useState(null);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('ALL');
  const [loading, setLoading] = useState(true);

  const reqIdRef = useRef(0);
  const loadStock = async (search = q, st = status) => {
    const reqId = ++reqIdRef.current;
    setLoading(true);
    try {
      const [res, auditRes] = await Promise.all([
        api.get(`/stocks/current?q=${encodeURIComponent(search)}&status=${encodeURIComponent(st)}`),
        api.get('/stocks/audit'),
      ]);
      if (reqId === reqIdRef.current) {
        setRows(res.rows || []);
        setSummary(res.summary || {});
        setAudit(auditRes);
      }
    } catch (err) {
      if (reqId === reqIdRef.current) showToast(err.message, 'error');
    } finally {
      if (reqId === reqIdRef.current) setLoading(false);
    }
  };

  useEffect(() => {
    loadStock(q, status);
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
      loadStock(q, status);
    }, 280);
    return () => clearTimeout(timer);
  }, [q]);

  return (
    <div className="flex flex-col gap-gutter-lg">
      <PageHeader
        title="Tyres & Stock"
        subtitle="Check live tyre quantities, add new tyres, review low stock, and adjust counts"
        actions={
          <>
            {audit && (
              <span
                className={`px-3 py-1.5 rounded-full font-label text-label-sm ${
                  audit.verified
                    ? 'bg-success-bg text-on-success-bg'
                    : 'bg-danger-bg text-on-danger-bg'
                }`}
              >
                {audit.verified
                  ? `Stock Verified (${audit.totalChecked} Tyres)`
                  : `${audit.mismatchCount} Stock Mismatches`}
              </span>
            )}
            {can('editStock') && (
              <Link
                to="/products/new"
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-primary hover:bg-primary-hover text-on-primary rounded font-label text-label-lg"
              >
                <Icon name="add" className="text-body-md" />
                Add New Tyre
              </Link>
            )}
          </>
        }
      />

      <SectionTabs tabs={getInventoryTabs(can)} />

      {loading ? (
        <KpiGridSkeleton count={can('viewPurchaseCost') ? 4 : 3} />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-md">
          <KpiCard label="Active Tyre SKUs" value={`${summary.totalSkus || 0} SKUs`} icon="inventory_2" />
          <KpiCard label="Total Units on Hand" value={`${summary.totalUnits || 0} Tyres`} icon="tire_repair" />
          <KpiCard label="Low / Out of Stock" value={`${summary.lowStockCount || 0} SKUs`} tone="warning" icon="warning" />
          {can('viewPurchaseCost') && (
            <KpiCard label="Total Stock Value (Cost)" value={formatINR(summary.totalStockValue)} tone="success" icon="payments" />
          )}
        </div>
      )}

      <div className="bg-surface border border-border rounded-lg p-4 flex flex-wrap items-center gap-2">
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && loadStock()}
          placeholder="Search tyre, brand, size, SKU..."
          className="min-w-64 flex-1 max-w-sm px-3 py-2 border border-border rounded text-body-md"
        />
        <select value={status} onChange={(e) => setStatus(e.target.value)} className="px-3 py-2 border border-border rounded">
          <option value="ALL">All Statuses</option>
          <option value="In Stock">In Stock</option>
          <option value="Low Stock">Low Stock</option>
          <option value="Out of Stock">Out of Stock</option>
        </select>
        <button type="button" onClick={() => loadStock(q, status)} className="px-3.5 py-2 bg-lavender-tint text-on-lavender-tint rounded font-label text-label-sm cursor-pointer">
          Filter
        </button>
      </div>

      {loading ? (
        <TableSkeleton
          columns={[
            'Product',
            'Brand',
            'Size',
            { label: 'Opening', align: 'right' },
            { label: 'In', align: 'right' },
            { label: 'Out', align: 'right' },
            { label: 'Current', align: 'right' },
            ...(can('viewPurchaseCost')
              ? [
                  { label: 'Cost (₹)', align: 'right' },
                  { label: 'Value (₹)', align: 'right' },
                ]
              : []),
            'Status',
            { label: 'Quick Actions', align: 'center' },
          ]}
          rows={6}
        />
      ) : rows.length === 0 ? (
        <EmptyState
          icon="warehouse"
          title="No physical stock items found"
          description="Add tyre products or record a purchase to see live stock counts and valuations."
          actionLabel={can('editStock') ? 'Add Product' : undefined}
          actionTo={can('editStock') ? '/products/new' : undefined}
        />
      ) : (
        <div className="bg-surface border border-border rounded-lg overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-table-header text-on-table-header">
              <tr>
                <th className="px-3 py-2.5 font-label text-label-sm">Product</th>
                <th className="px-3 py-2.5 font-label text-label-sm">Brand</th>
                <th className="px-3 py-2.5 font-label text-label-sm">Size</th>
                <th className="px-3 py-2.5 font-label text-label-sm text-right">Opening</th>
                <th className="px-3 py-2.5 font-label text-label-sm text-right">In</th>
                <th className="px-3 py-2.5 font-label text-label-sm text-right">Out</th>
                <th className="px-3 py-2.5 font-label text-label-sm text-right">Current</th>
                {can('viewPurchaseCost') && (
                  <>
                    <th className="px-3 py-2.5 font-label text-label-sm text-right">Cost (₹)</th>
                    <th className="px-3 py-2.5 font-label text-label-sm text-right">Value (₹)</th>
                  </>
                )}
                <th className="px-3 py-2.5 font-label text-label-sm">Status</th>
                <th className="px-3 py-2.5 font-label text-label-sm text-center">Quick Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border text-body-md">
              {rows.map((r) => (
                <tr key={r._id} className="hover:bg-surface-subtle">
                  <td className="px-3 py-2.5 font-medium">
                    <div className="flex items-center gap-2.5">
                      {r.imageUrl ? (
                        <img
                          src={optimizeImageUrl(r.imageUrl, { width: 100, height: 100, crop: 'fill' })}
                          alt={r.name}
                          className="w-9 h-9 rounded object-cover shrink-0 border border-border"
                        />
                      ) : (
                        <div className="w-9 h-9 rounded bg-surface-subtle border border-border flex items-center justify-center shrink-0 text-on-surface-muted">
                          <Icon name="tire_repair" className="text-body-md" />
                        </div>
                      )}
                      <span>{r.name}</span>
                    </div>
                  </td>
                  <td className="px-3 py-2.5">{r.brand}</td>
                  <td className="px-3 py-2.5 font-mono text-mono-sm">{r.tyreSize}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums text-on-surface-muted">{r.openingStock}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums text-on-success-bg">+{r.stockIn}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums text-on-danger-bg">-{r.stockOut}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums font-bold">{r.currentStock}</td>
                  {can('viewPurchaseCost') && (
                    <>
                      <td className="px-3 py-2.5 text-right tabular-nums">{formatINR(r.purchaseCost)}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums font-semibold">{formatINR(r.stockValue)}</td>
                    </>
                  )}
                  <td className="px-3 py-2.5">
                    <StatusBadge status={r.status} />
                  </td>
                  <td className="px-3 py-2.5 text-center">
                    <div className="inline-flex items-center gap-2">
                      {can('viewPurchaseCost') && (
                        <Link
                          to={`/purchases/new?productId=${r._id}&qty=${Math.max(4, (r.minStockQty || 4) * 2 - (r.currentStock || 0))}`}
                          className="text-primary hover:underline font-label text-label-sm"
                        >
                          Restock
                        </Link>
                      )}
                      {can('editStock') && (
                        <Link
                          to={`/stocks/adjustments?productId=${r._id}`}
                          className="text-on-surface-muted hover:text-primary font-label text-label-sm"
                        >
                          Adjust
                        </Link>
                      )}
                      <Link
                        to={`/stocks/history?q=${encodeURIComponent(r.sku || r.name)}`}
                        className="text-on-surface-muted hover:text-on-surface font-label text-label-sm"
                      >
                        History
                      </Link>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
