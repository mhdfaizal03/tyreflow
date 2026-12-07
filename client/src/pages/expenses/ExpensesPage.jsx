import { useEffect, useRef, useState } from 'react';
import { api } from '../../lib/api.js';
import { downloadCSV, formatDate, formatINR, todayISO } from '../../lib/format.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { EmptyState, Icon, KpiCard, PageHeader } from '../../components/common/UI.jsx';
import { KpiGridSkeleton, TableSkeleton } from '../../components/common/Skeleton.jsx';

export function ExpensesPage() {
  const { can } = useAuth();
  const { showToast } = useToast();

  const [expenses, setExpenses] = useState([]);
  const [kpis, setKpis] = useState({});
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);

  const [q, setQ] = useState('');
  const [category, setCategory] = useState('ALL');
  const [form, setForm] = useState({
    date: todayISO(),
    category: 'Rent',
    amount: '',
    paymentMode: 'Cash',
    description: '',
    reference: '',
  });
  const [submitting, setSubmitting] = useState(false);

  const reqIdRef = useRef(0);
  const loadExpenses = async (search = q, cat = category) => {
    const reqId = ++reqIdRef.current;
    setLoading(true);
    try {
      const res = await api.get(`/expenses?q=${encodeURIComponent(search)}&category=${encodeURIComponent(cat)}`);
      if (reqId === reqIdRef.current) {
        setExpenses(res.expenses || []);
        setKpis(res.kpis || {});
      }
    } catch (err) {
      if (reqId === reqIdRef.current) showToast(err.message, 'error');
    } finally {
      if (reqId === reqIdRef.current) setLoading(false);
    }
  };

  useEffect(() => {
    loadExpenses(q, category);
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
      loadExpenses(q, category);
    }, 280);
    return () => clearTimeout(timer);
  }, [q]);

  const handleCreate = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await api.post('/expenses', {
        ...form,
        amount: Number(form.amount),
      });
      showToast('Expense voucher saved and Cash/Bank ledger updated.', 'success');
      setForm({ date: todayISO(), category: 'Rent', amount: '', paymentMode: 'Cash', description: '', reference: '' });
      setShowForm(false);
      loadExpenses();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id) => {
    try {
      await api.del(`/expenses/${id}`);
      showToast('Expense deleted.', 'success');
      loadExpenses();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleExport = () => {
    downloadCSV(
      'tyreflow-expenses.csv',
      ['Date', 'Voucher', 'Category', 'Description', 'Payment Mode', 'Amount'],
      expenses.map((e) => [formatDate(e.date), e.voucherNo, e.category, e.description, e.paymentMode, e.amount])
    );
    showToast('Expenses exported to CSV.', 'success');
  };

  return (
    <div className="flex flex-col gap-gutter-lg">
      <PageHeader
        title="Shop Expenses"
        subtitle="Record operating expenses and track cash or bank outflows for accurate net profit"
        actions={
          <>
            <button
              type="button"
              onClick={handleExport}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-surface border border-border rounded font-label text-label-lg cursor-pointer"
            >
              <Icon name="download" className="text-body-md" />
              Export CSV
            </button>
            <button
              type="button"
              onClick={() => setShowForm((s) => !s)}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-primary hover:bg-primary-hover text-on-primary rounded font-label text-label-lg cursor-pointer"
            >
              <Icon name="add" className="text-body-md" />
              Add Expense
            </button>
          </>
        }
      />

      {loading ? (
        <KpiGridSkeleton count={4} />
      ) : (
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-md">
          <KpiCard label="Today's Expenses" value={formatINR(kpis.todayTotal)} hint={`${kpis.todayCount || 0} vouchers today`} />
          <KpiCard label="This Month's Total" value={formatINR(kpis.monthTotal)} tone="danger" />
          <KpiCard
            label="Top Category"
            value={kpis.topCategory ? formatINR(kpis.topCategory.amount) : '₹0'}
            hint={kpis.topCategory ? kpis.topCategory.name : 'No entries'}
          />
          <KpiCard
            label="Cash vs Bank Paid"
            value={`${formatINR(kpis.cashTotal)} / ${formatINR(kpis.bankTotal)}`}
            hint="This month split"
          />
        </section>
      )}

      {showForm && (
        <form onSubmit={handleCreate} className="bg-surface border border-border rounded-lg p-5 grid grid-cols-1 md:grid-cols-4 gap-3">
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm">Date *</span>
            <input type="date" required value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} className="px-3 py-2 border border-border rounded font-mono text-mono-sm" />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm">Category *</span>
            <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="px-3 py-2 border border-border rounded">
              <option>Rent</option>
              <option>Electricity</option>
              <option>Salary</option>
              <option>Transport</option>
              <option>Maintenance</option>
              <option>Marketing</option>
              <option>Other</option>
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm">Amount (₹) *</span>
            <input type="number" required min="0.01" step="0.01" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} className="px-3 py-2 border border-border rounded tabular-nums" />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm">Payment Mode *</span>
            <select value={form.paymentMode} onChange={(e) => setForm({ ...form, paymentMode: e.target.value })} className="px-3 py-2 border border-border rounded">
              <option>Cash</option>
              <option>Bank / UPI</option>
              <option>Card</option>
            </select>
          </label>
          <label className="flex flex-col gap-1 md:col-span-3">
            <span className="font-label text-label-sm">Description *</span>
            <input required value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="e.g. Monthly shop rent, tempo unloading, compressor repair" className="px-3 py-2 border border-border rounded" />
          </label>
          <div className="flex items-end gap-2">
            <button type="submit" disabled={submitting} className="w-full py-2 bg-primary text-on-primary rounded font-label text-label-lg cursor-pointer">
              {submitting ? 'Saving...' : 'Save Expense'}
            </button>
          </div>
        </form>
      )}

      <div className="bg-surface border border-border rounded-lg p-4 flex flex-wrap items-center gap-2">
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && loadExpenses()}
          placeholder="Search voucher or description..."
          className="min-w-64 flex-1 max-w-sm px-3 py-2 border border-border rounded text-body-md"
        />
        <select value={category} onChange={(e) => setCategory(e.target.value)} className="px-3 py-2 border border-border rounded">
          <option value="ALL">All Categories</option>
          <option>Rent</option>
          <option>Electricity</option>
          <option>Salary</option>
          <option>Transport</option>
          <option>Maintenance</option>
          <option>Marketing</option>
          <option>Other</option>
        </select>
        <button type="button" onClick={() => loadExpenses(q, category)} className="px-3.5 py-2 bg-lavender-tint text-on-lavender-tint rounded font-label text-label-sm cursor-pointer">
          Search
        </button>
      </div>

      {loading ? (
        <TableSkeleton
          columns={['Date', 'Voucher', 'Category', 'Description', 'Payment Mode', { label: 'Amount (₹)', align: 'right' }]}
          rows={5}
        />
      ) : expenses.length === 0 ? (
        <EmptyState
          icon="receipt"
          title="No expenses recorded yet"
          description="Log daily shop expenses like rent, electricity, staff salaries, and freight to compute true net profit."
          actionLabel="Record First Expense"
          onAction={() => setShowForm(true)}
        />
      ) : (
        <div className="bg-surface border border-border rounded-lg overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-table-header text-on-table-header">
              <tr>
                <th className="px-4 py-3 font-label text-label-sm">Date</th>
                <th className="px-4 py-3 font-label text-label-sm">Voucher</th>
                <th className="px-4 py-3 font-label text-label-sm">Category</th>
                <th className="px-4 py-3 font-label text-label-sm">Description</th>
                <th className="px-4 py-3 font-label text-label-sm">Payment Mode</th>
                <th className="px-4 py-3 font-label text-label-sm text-right">Amount (₹)</th>
                {can('deleteTransactions') && <th className="px-4 py-3 font-label text-label-sm text-center">Action</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-border text-body-md">
              {expenses.map((e) => (
                <tr key={e._id} className="hover:bg-surface-subtle">
                  <td className="px-4 py-3 font-mono text-mono-sm text-on-surface-muted">{formatDate(e.date)}</td>
                  <td className="px-4 py-3 font-mono text-mono-sm font-semibold">{e.voucherNo}</td>
                  <td className="px-4 py-3">{e.category}</td>
                  <td className="px-4 py-3">{e.description}</td>
                  <td className="px-4 py-3">{e.paymentMode}</td>
                  <td className="px-4 py-3 text-right tabular-nums font-semibold text-on-danger-bg">{formatINR(e.amount, 2)}</td>
                  {can('deleteTransactions') && (
                    <td className="px-4 py-3 text-center">
                      <button
                        type="button"
                        onClick={() => handleDelete(e._id)}
                        className="text-on-danger-bg hover:underline font-label text-label-sm cursor-pointer"
                      >
                        Delete
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
