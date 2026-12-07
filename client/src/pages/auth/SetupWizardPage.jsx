import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { Icon } from '../../components/common/UI.jsx';

export function SetupWizardPage({ mode = 'setup' }) {
  const { setupOwner, registerCompany } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const isRegister = mode === 'register';

  const [form, setForm] = useState({
    ownerName: '',
    mobile: '',
    email: '',
    password: '',
    shopName: '',
    gstin: '',
    state: 'Maharashtra',
    city: '',
    phone: '',
    address: '',
    openingCashBalance: '0',
    openingBankBalance: '0',
    bankAccountName: 'Current Bank Account',
  });
  const [submitting, setSubmitting] = useState(false);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const payload = {
        ...form,
        openingCashBalance: Number(form.openingCashBalance || 0),
        openingBankBalance: Number(form.openingBankBalance || 0),
      };
      if (isRegister) {
        await registerCompany(payload);
        showToast('Company workspace created and ready.', 'success');
      } else {
        await setupOwner(payload);
        showToast('TyreFlow ERP initialized and connected to MongoDB Atlas.', 'success');
      }
      navigate('/');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-main-bg flex items-center justify-center p-4">
      <div className="w-full max-w-2xl bg-surface border border-border rounded-lg p-6 flex flex-col gap-5">
        <div className="flex items-center gap-3 border-b border-border pb-4">
          <span className="w-10 h-10 rounded bg-primary text-on-primary flex items-center justify-center">
            <Icon name="tire_repair" className="text-headline-md" />
          </span>
          <div>
            <h1 className="font-headline text-headline-lg text-on-surface">
              {isRegister ? 'Register Your Company' : 'Welcome to TyreFlow ERP'}
            </h1>
            <p className="font-body text-body-sm text-on-surface-muted">
              {isRegister
                ? 'Create a new TyreFlow workspace with your own isolated stock, billing, accounts & staff'
                : 'First-time setup: create your Owner login and real shop profile (starts with zero dummy data)'}
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-5">
          <section className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-on-surface">Owner Full Name *</span>
              <input
                required
                value={form.ownerName}
                onChange={set('ownerName')}
                placeholder="e.g. Faizal Mohammed"
                className="px-3 py-2 border border-border rounded text-body-md focus:outline-none focus:border-brand-purple"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-on-surface">Login Mobile Number *</span>
              <input
                required
                value={form.mobile}
                onChange={set('mobile')}
                placeholder="e.g. 9876543210"
                className="px-3 py-2 border border-border rounded font-mono text-mono-sm focus:outline-none focus:border-brand-purple"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-on-surface">Email (Optional)</span>
              <input
                type="email"
                value={form.email}
                onChange={set('email')}
                placeholder="owner@shop.com"
                className="px-3 py-2 border border-border rounded text-body-md focus:outline-none focus:border-brand-purple"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-on-surface">Password *</span>
              <input
                required
                minLength={4}
                type="password"
                value={form.password}
                onChange={set('password')}
                placeholder="Minimum 4 characters"
                className="px-3 py-2 border border-border rounded text-body-md focus:outline-none focus:border-brand-purple"
              />
            </label>
          </section>

          <section className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md border-t border-border pt-4">
            <label className="flex flex-col gap-1 md:col-span-2">
              <span className="font-label text-label-sm text-on-surface">Tyre Shop / Business Name *</span>
              <input
                required
                value={form.shopName}
                onChange={set('shopName')}
                placeholder="e.g. Metro Tyres & Wheel Alignment"
                className="px-3 py-2 border border-border rounded text-body-md focus:outline-none focus:border-brand-purple"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-on-surface">GSTIN (Optional)</span>
              <input
                value={form.gstin}
                onChange={set('gstin')}
                placeholder="27AAAAA0000A1Z5"
                className="px-3 py-2 border border-border rounded font-mono text-mono-sm uppercase focus:outline-none focus:border-brand-purple"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-on-surface">State (for CGST/SGST vs IGST) *</span>
              <input
                required
                value={form.state}
                onChange={set('state')}
                placeholder="e.g. Kerala, Maharashtra"
                className="px-3 py-2 border border-border rounded text-body-md focus:outline-none focus:border-brand-purple"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-on-surface">City</span>
              <input
                value={form.city}
                onChange={set('city')}
                placeholder="e.g. Kochi"
                className="px-3 py-2 border border-border rounded text-body-md focus:outline-none focus:border-brand-purple"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-on-surface">Shop Address</span>
              <input
                value={form.address}
                onChange={set('address')}
                placeholder="Highway / Main Road"
                className="px-3 py-2 border border-border rounded text-body-md focus:outline-none focus:border-brand-purple"
              />
            </label>
          </section>

          <section className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md border-t border-border pt-4">
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-on-surface">Opening Cash in Hand (₹)</span>
              <input
                type="number"
                min="0"
                step="0.01"
                value={form.openingCashBalance}
                onChange={set('openingCashBalance')}
                className="px-3 py-2 border border-border rounded tabular-nums text-body-md focus:outline-none focus:border-brand-purple"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-on-surface">Opening Bank Balance (₹)</span>
              <input
                type="number"
                min="0"
                step="0.01"
                value={form.openingBankBalance}
                onChange={set('openingBankBalance')}
                className="px-3 py-2 border border-border rounded tabular-nums text-body-md focus:outline-none focus:border-brand-purple"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-on-surface">Bank Account Label</span>
              <input
                value={form.bankAccountName}
                onChange={set('bankAccountName')}
                placeholder="HDFC Current A/c"
                className="px-3 py-2 border border-border rounded text-body-md focus:outline-none focus:border-brand-purple"
              />
            </label>
          </section>

          <div className={`flex items-center gap-3 pt-2 border-t border-border ${isRegister ? 'justify-between' : 'justify-end'}`}>
            {isRegister && (
              <Link
                to="/login"
                className="inline-flex items-center gap-1.5 px-4 py-2 border border-border rounded font-label text-label-sm text-on-surface hover:bg-surface-subtle"
              >
                <Icon name="arrow_back" className="text-body-md" />
                <span>Back to Sign In</span>
              </Link>
            )}
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-primary hover:bg-primary-hover text-on-primary rounded font-label text-label-lg cursor-pointer disabled:opacity-60"
            >
              <Icon name={isRegister ? 'add_business' : 'rocket_launch'} className="text-body-md" />
              <span>
                {submitting
                  ? isRegister
                    ? 'Creating Account...'
                    : 'Initializing...'
                  : isRegister
                  ? 'Create Company Account'
                  : 'Complete Setup & Enter ERP'}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
