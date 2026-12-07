import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../lib/api.js';
import { formatINR } from '../../lib/format.js';
import { useToast } from '../../context/ToastContext.jsx';
import { EmptyState, Icon, KpiCard, Modal, PageHeader } from '../../components/common/UI.jsx';
import { KpiGridSkeleton, TableSkeleton } from '../../components/common/Skeleton.jsx';

const EMPTY_SUP = {
  name: '',
  contactPerson: '',
  mobile: '',
  email: '',
  category: 'Distributor',
  gstin: '',
  state: '',
  address: '',
  creditPeriodDays: 30,
  openingBalance: 0,
  notes: '',
};

export function SuppliersPage() {
  const { showToast } = useToast();
  const [suppliers, setSuppliers] = useState([]);
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('ALL');
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_SUP);
  const [submitting, setSubmitting] = useState(false);

  const reqIdRef = useRef(0);
  const loadSuppliers = async (search = q) => {
    const reqId = ++reqIdRef.current;
    setLoading(true);
    try {
      const res = await api.get(`/suppliers?q=${encodeURIComponent(search)}`);
      if (reqId === reqIdRef.current) setSuppliers(res.suppliers || []);
    } catch (err) {
      if (reqId === reqIdRef.current) showToast(err.message, 'error');
    } finally {
      if (reqId === reqIdRef.current) setLoading(false);
    }
  };

  useEffect(() => {
    loadSuppliers(q);
  }, []);

  const didMountSearch = useRef(false);
  useEffect(() => {
    if (!didMountSearch.current) {
      didMountSearch.current = true;
      return () => {
        didMountSearch.current = false;
      };
    }
    const timer = setTimeout(() => {
      loadSuppliers(q);
    }, 280);
    return () => clearTimeout(timer);
  }, [q]);

  const openAdd = () => {
    setEditingId(null);
    setForm(EMPTY_SUP);
    setModalOpen(true);
  };

  const openEdit = (s) => {
    setEditingId(s._id);
    setForm({ ...EMPTY_SUP, ...s });
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const payload = {
        ...form,
        creditPeriodDays:
          form.creditPeriodDays === '' || form.creditPeriodDays === null || form.creditPeriodDays === undefined
            ? 30
            : Number(form.creditPeriodDays),
        openingBalance: Number(form.openingBalance || 0),
      };
      if (editingId) {
        await api.put(`/suppliers/${editingId}`, payload);
        showToast('Supplier updated.', 'success');
      } else {
        await api.post('/suppliers', payload);
        showToast('Supplier added.', 'success');
      }
      setModalOpen(false);
      loadSuppliers();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const totalPurchases = suppliers.reduce((sum, s) => sum + (s.totalPurchases || 0), 0);
  const payableDues = suppliers.reduce((sum, s) => sum + (s.outstandingBalance || 0), 0);
  const activeCount = suppliers.filter((s) => s.active !== false).length;
  const categoryCount = new Set(suppliers.map((s) => s.category).filter(Boolean)).size;
  const filteredSuppliers = category === 'ALL' ? suppliers : suppliers.filter((s) => s.category === category);

  return (
    <div className="flex flex-col gap-gutter-lg">
      <PageHeader
        title="Suppliers"
        subtitle="Manage OEM depots, tyre distributors, credit terms, and supplier payables"
        actions={
          <button
            type="button"
            onClick={openAdd}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-primary hover:bg-primary-hover text-on-primary rounded font-label text-label-lg cursor-pointer"
          >
            <Icon name="add_business" className="text-body-md" />
            Add Supplier
          </button>
        }
      />

      {loading ? (
        <KpiGridSkeleton count={3} colsClass="grid-cols-1 sm:grid-cols-3" />
      ) : (
        <section className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-md">
          <KpiCard
            label="Total Suppliers"
            value={`${suppliers.length}`}
            hint={
              suppliers.length
                ? `${activeCount} active • ${categoryCount} ${categoryCount === 1 ? 'category' : 'categories'}`
                : 'No suppliers yet'
            }
            icon="local_shipping"
          />
          <KpiCard
            label="Total Purchases"
            value={formatINR(totalPurchases)}
            hint="Cumulative billed volume"
            icon="receipt_long"
          />
          <KpiCard
            label="Payable Dues"
            value={formatINR(payableDues)}
            hint={payableDues > 0 ? 'Outstanding supplier payables' : 'All dues settled'}
            tone={payableDues > 0 ? 'danger' : 'default'}
            icon="account_balance_wallet"
          />
        </section>
      )}

      <div className="bg-surface border border-border rounded-lg p-4 flex flex-wrap items-center gap-2">
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && loadSuppliers()}
          placeholder="Search supplier name, contact, mobile, GSTIN..."
          className="min-w-64 flex-1 max-w-sm px-3 py-2 border border-border rounded text-body-md"
        />
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          aria-label="Filter by category"
          className="px-3 py-2 border border-border rounded text-body-md bg-surface"
        >
          <option value="ALL">All Categories</option>
          <option value="OEM Depot">OEM Depot</option>
          <option value="Distributor">Distributor</option>
          <option value="Wholesaler">Wholesaler</option>
          <option value="Service / Other">Service / Other</option>
        </select>
        <button
          type="button"
          onClick={() => loadSuppliers(q)}
          className="px-3.5 py-2 bg-lavender-tint text-on-lavender-tint rounded font-label text-label-sm cursor-pointer"
        >
          Search
        </button>
      </div>

      {loading ? (
        <TableSkeleton
          columns={[
            'Supplier Name',
            'Category',
            'Contact / Mobile',
            'GSTIN',
            { label: 'Total Purchases (₹)', align: 'right' },
            { label: 'Paid (₹)', align: 'right' },
            { label: 'Payable Due (₹)', align: 'right' },
            { label: 'Actions', align: 'center' },
          ]}
          rows={5}
        />
      ) : filteredSuppliers.length === 0 ? (
        suppliers.length === 0 ? (
          <EmptyState
            icon="local_shipping"
            title="No suppliers added yet"
            description="Add your tyre OEM depots and wholesale distributors before recording purchase bills."
            actionLabel="Add First Supplier"
            onAction={openAdd}
          />
        ) : (
          <EmptyState
            icon="filter_list_off"
            title={`No ${category} suppliers found`}
            description="Try selecting another category or clearing your search filter."
            actionLabel="Show All Categories"
            onAction={() => setCategory('ALL')}
          />
        )
      ) : (
        <div className="bg-surface border border-border rounded-lg overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-table-header text-on-table-header">
              <tr>
                <th className="px-4 py-3 font-label text-label-sm">Supplier Name</th>
                <th className="px-4 py-3 font-label text-label-sm">Category</th>
                <th className="px-4 py-3 font-label text-label-sm">Contact / Mobile</th>
                <th className="px-4 py-3 font-label text-label-sm">GSTIN</th>
                <th className="px-4 py-3 font-label text-label-sm text-right">Total Purchases (₹)</th>
                <th className="px-4 py-3 font-label text-label-sm text-right">Paid (₹)</th>
                <th className="px-4 py-3 font-label text-label-sm text-right">Payable Due (₹)</th>
                <th className="px-4 py-3 font-label text-label-sm text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border text-body-md">
              {filteredSuppliers.map((s) => (
                <tr key={s._id} className="hover:bg-surface-subtle">
                  <td className="px-4 py-3 font-medium">
                    <Link to={`/suppliers/${s._id}`} className="text-primary hover:underline">
                      {s.name}
                    </Link>
                  </td>
                  <td className="px-4 py-3">{s.category}</td>
                  <td className="px-4 py-3 font-mono text-mono-sm">
                    {s.contactPerson ? `${s.contactPerson} • ` : ''}
                    {s.mobile}
                  </td>
                  <td className="px-4 py-3 font-mono text-mono-sm text-on-surface-muted">{s.gstin || '—'}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{formatINR(s.totalPurchases)}</td>
                  <td className="px-4 py-3 text-right tabular-nums text-on-success-bg">{formatINR(s.totalPaid)}</td>
                  <td className="px-4 py-3 text-right tabular-nums font-semibold text-on-danger-bg">
                    {formatINR(s.outstandingBalance)}
                  </td>
                  <td className="px-4 py-3 text-center">
                    <div className="inline-flex items-center gap-2.5">
                      <Link
                        to={`/purchases/new?supplierId=${s._id}`}
                        className="text-primary hover:underline font-label text-label-sm whitespace-nowrap"
                      >
                        + Purchase
                      </Link>
                      <Link to={`/suppliers/${s._id}`} className="text-primary hover:underline font-label text-label-sm">
                        Ledger
                      </Link>
                      <button
                        type="button"
                        onClick={() => openEdit(s)}
                        className="text-on-surface-muted hover:text-on-surface font-label text-label-sm cursor-pointer"
                      >
                        Edit
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={modalOpen} title={editingId ? 'Edit Supplier' : 'Add Supplier'} onClose={() => setModalOpen(false)} maxWidth="max-w-xl">
        <form onSubmit={handleSave} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm">Supplier Name *</span>
            <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="px-3 py-2 border border-border rounded" />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm">Mobile *</span>
            <input required value={form.mobile} onChange={(e) => setForm({ ...form, mobile: e.target.value })} className="px-3 py-2 border border-border rounded font-mono text-mono-sm" />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm">Contact Person</span>
            <input value={form.contactPerson} onChange={(e) => setForm({ ...form, contactPerson: e.target.value })} className="px-3 py-2 border border-border rounded" />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm">Category</span>
            <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="px-3 py-2 border border-border rounded">
              <option>OEM Depot</option>
              <option>Distributor</option>
              <option>Wholesaler</option>
              <option>Service / Other</option>
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm">GSTIN</span>
            <input value={form.gstin} onChange={(e) => setForm({ ...form, gstin: e.target.value.toUpperCase() })} className="px-3 py-2 border border-border rounded font-mono text-mono-sm uppercase" />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm">State</span>
            <input value={form.state} onChange={(e) => setForm({ ...form, state: e.target.value })} className="px-3 py-2 border border-border rounded" />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm">Credit Period (Days)</span>
            <input type="number" min={0} value={form.creditPeriodDays} onChange={(e) => setForm({ ...form, creditPeriodDays: e.target.value })} className="px-3 py-2 border border-border rounded tabular-nums" />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm">Opening Payable (₹)</span>
            <input type="number" min={0} value={form.openingBalance} onChange={(e) => setForm({ ...form, openingBalance: e.target.value })} className="px-3 py-2 border border-border rounded tabular-nums" />
          </label>
          <label className="flex flex-col gap-1 sm:col-span-2">
            <span className="font-label text-label-sm">Address</span>
            <input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className="px-3 py-2 border border-border rounded" />
          </label>
          <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="px-3 py-2 border border-border rounded cursor-pointer">
              Cancel
            </button>
            <button type="submit" disabled={submitting} className="px-4 py-2 bg-primary text-on-primary rounded font-label text-label-sm cursor-pointer">
              {submitting ? 'Saving...' : 'Save Supplier'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
