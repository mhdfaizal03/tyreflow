import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../lib/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { EmptyState, PageHeader, SectionTabs, StatusBadge } from '../../components/common/UI.jsx';
import { TableSkeleton } from '../../components/common/Skeleton.jsx';
import { getInventoryTabs } from '../../lib/navTabs.js';

export function LowStockPage() {
  const { can } = useAuth();
  const { showToast } = useToast();
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .get('/products?lowStock=true&active=true')
      .then((res) => setProducts(res.products || []))
      .catch((err) => showToast(err.message, 'error'))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="flex flex-col gap-gutter-lg">
      <PageHeader
        title="Low Stock Alerts"
        subtitle="Tyres at or below minimum threshold requiring supplier reorder"
      />

      <SectionTabs tabs={getInventoryTabs(can)} />

      {loading ? (
        <TableSkeleton
          columns={[
            'Product',
            'Brand',
            'Tyre Size',
            { label: 'Current Stock', align: 'right' },
            { label: 'Min Level', align: 'right' },
            { label: 'Suggested Order', align: 'right' },
            'Status',
            ...(can('viewPurchaseCost') ? [{ label: 'Action', align: 'center' }] : []),
          ]}
          rows={5}
        />
      ) : products.length === 0 ? (
        <EmptyState
          icon="check_circle"
          title="All stock levels are healthy"
          description="No tyres are currently below their minimum stock alert threshold."
        />
      ) : (
        <div className="bg-surface border border-border rounded-lg overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-table-header text-on-table-header">
              <tr>
                <th className="px-4 py-3 font-label text-label-sm">Product</th>
                <th className="px-4 py-3 font-label text-label-sm">Brand</th>
                <th className="px-4 py-3 font-label text-label-sm">Tyre Size</th>
                <th className="px-4 py-3 font-label text-label-sm text-right">Current Stock</th>
                <th className="px-4 py-3 font-label text-label-sm text-right">Min Level</th>
                <th className="px-4 py-3 font-label text-label-sm text-right">Suggested Order</th>
                <th className="px-4 py-3 font-label text-label-sm">Status</th>
                {can('viewPurchaseCost') && <th className="px-4 py-3 font-label text-label-sm text-center">Action</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-border text-body-md">
              {products.map((p) => {
                const suggested = Math.max(4, p.minStockQty * 2 - p.currentStock);
                return (
                  <tr key={p._id} className="hover:bg-surface-subtle">
                    <td className="px-4 py-3 font-medium">{p.name}</td>
                    <td className="px-4 py-3">{p.brand}</td>
                    <td className="px-4 py-3 font-mono text-mono-sm">{p.tyreSize}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-danger font-semibold">{p.currentStock}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-on-surface-muted">{p.minStockQty}</td>
                    <td className="px-4 py-3 text-right tabular-nums font-medium">{suggested}</td>
                    <td className="px-4 py-3">
                      <StatusBadge status={p.currentStock <= 0 ? 'Out of Stock' : 'Low Stock'} />
                    </td>
                    {can('viewPurchaseCost') && (
                      <td className="px-4 py-3 text-center">
                        <Link
                          to={`/purchases/new?productId=${p._id}&qty=${suggested}`}
                          className="px-3 py-1.5 bg-primary text-on-primary rounded font-label text-label-sm"
                        >
                          Reorder Now
                        </Link>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
