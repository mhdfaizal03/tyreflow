import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../lib/api.js';
import { formatINR } from '../../lib/format.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { EmptyState, Icon, Modal, PageHeader, SectionTabs, StatusBadge } from '../../components/common/UI.jsx';
import { Shimmer, TableSkeleton } from '../../components/common/Skeleton.jsx';
import { getInventoryTabs } from '../../lib/navTabs.js';
import { optimizeImageUrl } from '../../lib/imageUpload.js';

export function ProductListPage() {
  const { can } = useAuth();
  const { showToast } = useToast();

  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('ALL');
  const [previewProduct, setPreviewProduct] = useState(null);

  const reqIdRef = useRef(0);
  const loadProducts = async (search = q, cat = category) => {
    const reqId = ++reqIdRef.current;
    setLoading(true);
    try {
      const res = await api.get(`/products?q=${encodeURIComponent(search)}&category=${encodeURIComponent(cat)}`);
      if (reqId === reqIdRef.current) setProducts(res.products || []);
    } catch (err) {
      if (reqId === reqIdRef.current) showToast(err.message, 'error');
    } finally {
      if (reqId === reqIdRef.current) setLoading(false);
    }
  };

  useEffect(() => {
    loadProducts(q, category);
  }, [category]);

  const didMountSearch = useRef(false);
  useEffect(() => {
    if (!didMountSearch.current) {
      didMountSearch.current = true;
      return () => {
        didMountSearch.current = false;
      };
    }
    const timer = setTimeout(() => {
      loadProducts(q, category);
    }, 280);
    return () => clearTimeout(timer);
  }, [q]);

  const handleToggleActive = async (p) => {
    try {
      await api.put(`/products/${p._id}`, { active: !p.active });
      showToast(`${p.name} marked ${!p.active ? 'Active' : 'Inactive'}.`, 'success');
      loadProducts();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  return (
    <div className="flex flex-col gap-gutter-lg">
      <PageHeader
        title="Product List"
        subtitle="Manage tyres, tubes, and workshop services with HSN/GST and stock thresholds"
        actions={
          can('editStock') ? (
            <Link
              to="/products/new"
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-primary hover:bg-primary-hover text-on-primary rounded font-label text-label-lg"
            >
              <Icon name="add" className="text-body-md" />
              Add Product
            </Link>
          ) : undefined
        }
      />

      <SectionTabs tabs={getInventoryTabs(can)} />

      <div className="bg-surface border border-border rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && loadProducts()}
            placeholder="Search name, brand, size (195/65 R15), SKU, barcode..."
            className="min-w-64 flex-1 max-w-sm px-3 py-2 border border-border rounded text-body-md"
          />
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="px-3 py-2 border border-border rounded text-body-md"
          >
            <option value="ALL">All Categories</option>
            <option>Car Radial</option>
            <option>SUV / 4x4</option>
            <option>Two-Wheeler</option>
            <option>Commercial / LCV</option>
            <option>Truck / Bus</option>
            <option>Tube &amp; Flap</option>
            <option>Service</option>
          </select>
          <button
            type="button"
            onClick={() => loadProducts(q, category)}
            className="px-3.5 py-2 bg-lavender-tint text-on-lavender-tint rounded font-label text-label-sm cursor-pointer"
          >
            Search
          </button>
        </div>
        <span className="font-body text-body-sm text-on-surface-muted">
          {loading ? <Shimmer className="h-3.5 w-20 rounded" /> : `${products.length} products`}
        </span>
      </div>

      {loading ? (
        <TableSkeleton
          columns={[
            'Product',
            'Brand',
            'Tyre Size',
            'SKU',
            { label: 'GST %', align: 'right' },
            ...(can('viewPurchaseCost') ? [{ label: 'WAC Cost (₹)', align: 'right' }] : []),
            { label: 'Sell Price (₹)', align: 'right' },
            ...(can('viewPurchaseCost') && can('viewProfitMargins') ? [{ label: 'Margin', align: 'right' }] : []),
            { label: 'Stock', align: 'right' },
            'Status',
            ...(can('editStock') ? [{ label: 'Actions', align: 'center' }] : []),
          ]}
          rows={6}
        />
      ) : products.length === 0 ? (
        <EmptyState
          icon="inventory_2"
          title="No products in catalog yet"
          description="Add your real tyres, tubes, and services (like Wheel Alignment) to start billing and tracking stock."
          actionLabel={can('editStock') ? 'Add First Product' : undefined}
          actionTo={can('editStock') ? '/products/new' : undefined}
        />
      ) : (
        <div className="bg-surface border border-border rounded-lg overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-table-header text-on-table-header">
              <tr>
                <th className="px-4 py-3 font-label text-label-sm">Product</th>
                <th className="px-4 py-3 font-label text-label-sm">Brand</th>
                <th className="px-4 py-3 font-label text-label-sm">Tyre Size</th>
                <th className="px-4 py-3 font-label text-label-sm">SKU</th>
                <th className="px-4 py-3 font-label text-label-sm text-right">GST %</th>
                {can('viewPurchaseCost') && (
                  <th className="px-4 py-3 font-label text-label-sm text-right">WAC Cost (₹)</th>
                )}
                <th className="px-4 py-3 font-label text-label-sm text-right">Sell Price (₹)</th>
                {can('viewPurchaseCost') && can('viewProfitMargins') && (
                  <th className="px-4 py-3 font-label text-label-sm text-right">Margin</th>
                )}
                <th className="px-4 py-3 font-label text-label-sm text-right">Stock</th>
                <th className="px-4 py-3 font-label text-label-sm">Status</th>
                <th className="px-4 py-3 font-label text-label-sm text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border text-body-md">
              {products.map((p) => (
                <tr key={p._id} className="hover:bg-surface-subtle">
                  <td className="px-4 py-3 font-medium">
                    <div className="flex items-center gap-3">
                      {p.imageUrl ? (
                        <button
                          type="button"
                          onClick={() => setPreviewProduct(p)}
                          aria-label={`View ${p.name} image`}
                          className="shrink-0 rounded overflow-hidden border border-border hover:border-brand-purple cursor-zoom-in transition-colors"
                        >
                          <img
                            src={optimizeImageUrl(p.imageUrl, { width: 120, height: 120, crop: 'fill' })}
                            alt={p.name}
                            className="w-10 h-10 rounded object-cover block"
                          />
                        </button>
                      ) : (
                        <div className="w-10 h-10 rounded bg-surface-subtle border border-border flex items-center justify-center shrink-0 text-on-surface-muted">
                          <Icon name="tire_repair" className="text-body-md" />
                        </div>
                      )}
                      <div>
                        {p.name}
                        <span className="block text-body-sm text-on-surface-muted">{p.category}</span>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3">{p.brand}</td>
                  <td className="px-4 py-3 font-mono text-mono-sm">{p.tyreSize || '—'}</td>
                  <td className="px-4 py-3 font-mono text-mono-sm text-on-surface-muted">{p.sku}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{p.gstRate}%</td>
                  {can('viewPurchaseCost') && (
                    <td className="px-4 py-3 text-right tabular-nums text-on-surface-muted">
                      {formatINR(p.purchaseCost)}
                    </td>
                  )}
                  <td className="px-4 py-3 text-right tabular-nums font-semibold">{formatINR(p.sellingPrice)}</td>
                  {can('viewPurchaseCost') && can('viewProfitMargins') && (
                    <td className="px-4 py-3 text-right tabular-nums text-body-sm">
                      {(() => {
                        const sellExcl = p.sellingPrice / (1 + (p.gstRate ?? 28) / 100);
                        const margin = sellExcl - (p.purchaseCost || 0);
                        const pct = sellExcl > 0 ? (margin / sellExcl) * 100 : 0;
                        return (
                          <span className={margin >= 0 ? 'text-on-success-bg font-medium' : 'text-on-danger-bg font-medium'}>
                            {formatINR(margin)} ({pct.toFixed(1)}%)
                          </span>
                        );
                      })()}
                    </td>
                  )}
                  <td className="px-4 py-3 text-right tabular-nums">
                    {p.isService ? (
                      <span className="text-on-surface-muted">Service</span>
                    ) : (
                      <span
                        className={`font-semibold ${
                          p.currentStock <= p.minStockQty ? 'text-danger' : 'text-on-success-bg'
                        }`}
                      >
                        {p.currentStock}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={p.active ? 'Active' : 'Inactive'} />
                  </td>
                  <td className="px-4 py-3 text-center">
                    <div className="inline-flex items-center gap-2">
                      <Link
                        to={`/sales/new?productId=${p._id}`}
                        className="text-on-success-bg hover:underline font-label text-label-sm"
                      >
                        Sell
                      </Link>
                      {!p.isService && can('viewPurchaseCost') && (
                        <Link
                          to={`/purchases/new?productId=${p._id}`}
                          className="text-primary hover:underline font-label text-label-sm"
                        >
                          Restock
                        </Link>
                      )}
                      {can('editStock') && (
                        <>
                          <Link
                            to={`/products/${p._id}/edit`}
                            className="text-primary hover:underline font-label text-label-sm"
                          >
                            Edit
                          </Link>
                          <button
                            type="button"
                            onClick={() => handleToggleActive(p)}
                            className="text-on-surface-muted hover:text-on-surface font-label text-label-sm cursor-pointer"
                          >
                            {p.active ? 'Disable' : 'Enable'}
                          </button>
                        </>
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
        open={Boolean(previewProduct)}
        title={previewProduct?.name || 'Product Image'}
        onClose={() => setPreviewProduct(null)}
        maxWidth="max-w-2xl"
      >
        {previewProduct?.imageUrl && (
          <div className="flex flex-col items-center gap-3">
            <img
              src={optimizeImageUrl(previewProduct.imageUrl, { width: 1200 })}
              alt={previewProduct.name}
              className="w-auto max-h-[75vh] rounded object-contain"
            />
            <span className="font-mono text-mono-sm text-on-surface-muted">
              {previewProduct.brand}
              {previewProduct.tyreSize ? ` • ${previewProduct.tyreSize}` : ''}
              {previewProduct.sku ? ` • ${previewProduct.sku}` : ''}
            </span>
          </div>
        )}
      </Modal>
    </div>
  );
}
