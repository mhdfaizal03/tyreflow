import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../lib/api.js';
import { formatINR } from '../../lib/format.js';
import { useToast } from '../../context/ToastContext.jsx';
import { EmptyState, Icon, Modal, PageHeader, SectionTabs, StatusBadge } from '../../components/common/UI.jsx';
import { TableSkeleton } from '../../components/common/Skeleton.jsx';
import { getCustomerTabs } from '../../lib/navTabs.js';

const EMPTY_CUST = {
  name: '',
  mobile: '',
  email: '',
  type: 'Retail',
  gstin: '',
  state: '',
  address: '',
  vehicleReg: '',
  creditLimit: 0,
  openingBalance: 0,
  notes: '',
};

export function CustomersPage() {
  const { showToast } = useToast();
  const [customers, setCustomers] = useState([]);
  const [q, setQ] = useState('');
  const [type, setType] = useState('ALL');
  const [loading, setLoading] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [editingVehicles, setEditingVehicles] = useState([]);
  const [form, setForm] = useState(EMPTY_CUST);
  const [submitting, setSubmitting] = useState(false);

  const reqIdRef = useRef(0);
  const loadCustomers = async (search = q, custType = type) => {
    const reqId = ++reqIdRef.current;
    setLoading(true);
    try {
      const res = await api.get(`/customers?q=${encodeURIComponent(search)}&type=${custType}`);
      if (reqId === reqIdRef.current) setCustomers(res.customers || []);
    } catch (err) {
      if (reqId === reqIdRef.current) showToast(err.message, 'error');
    } finally {
      if (reqId === reqIdRef.current) setLoading(false);
    }
  };

  useEffect(() => {
    loadCustomers(q, type);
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
      loadCustomers(q, type);
    }, 280);
    return () => clearTimeout(timer);
  }, [q]);

  const openAdd = () => {
    setEditingId(null);
    setEditingVehicles([]);
    setForm(EMPTY_CUST);
    setModalOpen(true);
  };

  const openEdit = (c) => {
    setEditingId(c._id);
    setEditingVehicles(c.vehicles || []);
    setForm({
      name: c.name || '',
      mobile: c.mobile || '',
      email: c.email || '',
      type: c.type || 'Retail',
      gstin: c.gstin || '',
      state: c.state || '',
      address: c.address || '',
      vehicleReg: c.vehicles?.[0]?.regNo || '',
      creditLimit: c.creditLimit || 0,
      openingBalance: c.openingBalance || 0,
      notes: c.notes || '',
    });
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const reg = form.vehicleReg.trim().toUpperCase();
      let vehiclesPayload = [];
      if (editingId) {
        const rest = editingVehicles.slice(1);
        vehiclesPayload = reg
          ? [{ regNo: reg, model: editingVehicles[0]?.model || '' }, ...rest]
          : rest;
      } else if (reg) {
        vehiclesPayload = [{ regNo: reg, model: '' }];
      }

      const payload = {
        name: form.name,
        mobile: form.mobile,
        email: form.email,
        type: form.type,
        gstin: form.gstin,
        state: form.state,
        address: form.address,
        vehicles: vehiclesPayload,
        creditLimit: Number(form.creditLimit || 0),
        openingBalance: Number(form.openingBalance || 0),
        notes: form.notes,
      };
      if (editingId) {
        await api.put(`/customers/${editingId}`, payload);
        showToast('Customer updated.', 'success');
      } else {
        await api.post('/customers', payload);
        showToast('Customer created.', 'success');
      }
      setModalOpen(false);
      loadCustomers();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex flex-col gap-gutter-lg">
      <PageHeader
        title="Customers"
        subtitle="Manage retail, garage, and fleet accounts, credit limits, and outstanding balances"
        actions={
          <button
            type="button"
            onClick={openAdd}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-primary hover:bg-primary-hover text-on-primary rounded font-label text-label-lg cursor-pointer"
          >
            <Icon name="person_add" className="text-body-md" />
            Add Customer
          </button>
        }
      />

      <SectionTabs tabs={getCustomerTabs()} />

      <div className="bg-surface border border-border rounded-lg p-4 flex flex-wrap items-center gap-2">
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && loadCustomers()}
          placeholder="Search customer name, mobile, vehicle reg, GSTIN..."
          className="min-w-64 flex-1 max-w-sm px-3 py-2 border border-border rounded text-body-md"
        />
        <select value={type} onChange={(e) => setType(e.target.value)} className="px-3 py-2 border border-border rounded">
          <option value="ALL">All Types</option>
          <option value="Retail">Retail</option>
          <option value="Fleet">Fleet / Travels</option>
          <option value="Garage">Garage / Sub-dealer</option>
        </select>
        <button
          type="button"
          onClick={() => loadCustomers(q, type)}
          className="px-3.5 py-2 bg-lavender-tint text-on-lavender-tint rounded font-label text-label-sm cursor-pointer"
        >
          Search
        </button>
      </div>

      {loading ? (
        <TableSkeleton
          columns={[
            'Customer Name',
            'Type',
            'Mobile',
            'Vehicle / GSTIN',
            { label: 'Total Billed (₹)', align: 'right' },
            { label: 'Paid (₹)', align: 'right' },
            { label: 'Outstanding (₹)', align: 'right' },
            { label: 'Actions', align: 'center' },
          ]}
          rows={6}
        />
      ) : customers.length === 0 ? (
        <EmptyState
          icon="group"
          title="No customers added yet"
          description="Add your fleet, garage, and regular retail customers to track credit limits and full tyre purchase history."
          actionLabel="Add First Customer"
          onAction={openAdd}
        />
      ) : (
        <div className="bg-surface border border-border rounded-lg overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-table-header text-on-table-header">
              <tr>
                <th className="px-4 py-3 font-label text-label-sm">Customer Name</th>
                <th className="px-4 py-3 font-label text-label-sm">Type</th>
                <th className="px-4 py-3 font-label text-label-sm">Mobile</th>
                <th className="px-4 py-3 font-label text-label-sm">Vehicle / GSTIN</th>
                <th className="px-4 py-3 font-label text-label-sm text-right">Total Billed (₹)</th>
                <th className="px-4 py-3 font-label text-label-sm text-right">Paid (₹)</th>
                <th className="px-4 py-3 font-label text-label-sm text-right">Outstanding (₹)</th>
                <th className="px-4 py-3 font-label text-label-sm text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border text-body-md">
              {customers.map((c) => (
                <tr key={c._id} className="hover:bg-surface-subtle">
                  <td className="px-4 py-3 font-medium">
                    <Link to={`/customers/${c._id}`} className="text-primary hover:underline">
                      {c.name}
                    </Link>
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={c.type} />
                  </td>
                  <td className="px-4 py-3 font-mono text-mono-sm">{c.mobile}</td>
                  <td className="px-4 py-3 font-mono text-mono-sm text-on-surface-muted">
                    {c.vehicles?.map((v) => v.regNo).filter(Boolean).join(', ') || c.gstin || '—'}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">{formatINR(c.totalBilled)}</td>
                  <td className="px-4 py-3 text-right tabular-nums text-on-success-bg">{formatINR(c.totalPaid)}</td>
                  <td className="px-4 py-3 text-right tabular-nums font-semibold text-on-danger-bg">
                    {formatINR(c.outstandingBalance)}
                  </td>
                  <td className="px-4 py-3 text-center">
                    <div className="inline-flex items-center gap-2">
                      <Link to={`/customers/${c._id}`} className="text-primary hover:underline font-label text-label-sm">
                        Ledger
                      </Link>
                      <button
                        type="button"
                        onClick={() => openEdit(c)}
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

      <Modal open={modalOpen} title={editingId ? 'Edit Customer' : 'Add Customer'} onClose={() => setModalOpen(false)} maxWidth="max-w-xl">
        <form onSubmit={handleSave} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm">Customer Name *</span>
            <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="px-3 py-2 border border-border rounded" />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm">Mobile Number *</span>
            <input required value={form.mobile} onChange={(e) => setForm({ ...form, mobile: e.target.value })} className="px-3 py-2 border border-border rounded font-mono text-mono-sm" />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm">Customer Type</span>
            <select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })} className="px-3 py-2 border border-border rounded">
              <option value="Retail">Retail</option>
              <option value="Fleet">Fleet / Travels</option>
              <option value="Garage">Garage / Sub-dealer</option>
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm">Primary Vehicle Reg. No.</span>
            <input value={form.vehicleReg} onChange={(e) => setForm({ ...form, vehicleReg: e.target.value.toUpperCase() })} placeholder="KL 07 AB 1234" className="px-3 py-2 border border-border rounded font-mono text-mono-sm uppercase" />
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
            <span className="font-label text-label-sm">Credit Limit (₹)</span>
            <input type="number" min={0} value={form.creditLimit} onChange={(e) => setForm({ ...form, creditLimit: e.target.value })} className="px-3 py-2 border border-border rounded tabular-nums" />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm">Opening Balance Due (₹)</span>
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
              {submitting ? 'Saving...' : 'Save Customer'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
