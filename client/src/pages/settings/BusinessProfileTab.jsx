import { useEffect, useState } from 'react';
import { api } from '../../lib/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { FormSkeleton } from '../../components/common/Skeleton.jsx';
import { ImageUploadField } from '../../components/common/ImageUploadField.jsx';

export function BusinessProfileTab() {
  const { refreshProfile, can } = useAuth();
  const { showToast } = useToast();
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api
      .get('/settings/profile')
      .then((res) => setForm(res.profile))
      .catch((err) => showToast(err.message, 'error'));
  }, []);

  if (!form) return <FormSkeleton sections={2} />;

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.put('/settings/profile', {
        ...form,
        openingCashBalance: Number(form.openingCashBalance || 0),
        openingBankBalance: Number(form.openingBankBalance || 0),
      });
      await refreshProfile();
      showToast('Business profile saved.', 'success');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const editable = can('manageUsers');

  const handleLogoChange = async ({ url, publicId }) => {
    const nextLogoUrl = url || '';
    const nextLogoPublicId = publicId || '';
    setForm((f) => ({ ...f, logoUrl: nextLogoUrl, logoPublicId: nextLogoPublicId }));
    try {
      await api.put('/settings/profile', {
        logoUrl: nextLogoUrl,
        logoPublicId: nextLogoPublicId,
      });
      await refreshProfile();
      showToast(
        nextLogoUrl
          ? 'Company logo updated in sidebar & invoices.'
          : 'Company logo removed.',
        'success'
      );
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  return (
    <form onSubmit={handleSubmit} className="bg-surface border border-border rounded-lg p-5 flex flex-col gap-5">
      <ImageUploadField
        label="Company Logo (shown in sidebar & invoices)"
        value={form.logoUrl || ''}
        publicId={form.logoPublicId || ''}
        folder="logos"
        maxDim={800}
        preserveAlpha={true}
        shape="logo"
        disabled={!editable}
        onChange={handleLogoChange}
      />

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <label className="flex flex-col gap-1">
          <span className="font-label text-label-sm">Shop Name *</span>
          <input required disabled={!editable} value={form.shopName || ''} onChange={set('shopName')} className="px-3 py-2 border border-border rounded" />
        </label>
        <label className="flex flex-col gap-1">
          <span className="font-label text-label-sm">Legal Business Name</span>
          <input disabled={!editable} value={form.legalName || ''} onChange={set('legalName')} className="px-3 py-2 border border-border rounded" />
        </label>
        <label className="flex flex-col gap-1">
          <span className="font-label text-label-sm">GSTIN</span>
          <input disabled={!editable} value={form.gstin || ''} onChange={set('gstin')} className="px-3 py-2 border border-border rounded font-mono text-mono-sm uppercase" />
        </label>
        <label className="flex flex-col gap-1">
          <span className="font-label text-label-sm">State (CGST/SGST vs IGST)</span>
          <input disabled={!editable} value={form.state || ''} onChange={set('state')} className="px-3 py-2 border border-border rounded" />
        </label>
        <label className="flex flex-col gap-1">
          <span className="font-label text-label-sm">City</span>
          <input disabled={!editable} value={form.city || ''} onChange={set('city')} className="px-3 py-2 border border-border rounded" />
        </label>
        <label className="flex flex-col gap-1">
          <span className="font-label text-label-sm">Phone</span>
          <input disabled={!editable} value={form.phone || ''} onChange={set('phone')} className="px-3 py-2 border border-border rounded font-mono text-mono-sm" />
        </label>
        <label className="flex flex-col gap-1 md:col-span-2">
          <span className="font-label text-label-sm">Address</span>
          <input disabled={!editable} value={form.address || ''} onChange={set('address')} className="px-3 py-2 border border-border rounded" />
        </label>
        <label className="flex flex-col gap-1">
          <span className="font-label text-label-sm">Pincode</span>
          <input disabled={!editable} value={form.pincode || ''} onChange={set('pincode')} className="px-3 py-2 border border-border rounded font-mono text-mono-sm" />
        </label>
      </div>

      <div className="border-t border-border pt-4 grid grid-cols-1 md:grid-cols-3 gap-4">
        <label className="flex flex-col gap-1">
          <span className="font-label text-label-sm">Opening Cash Balance (₹)</span>
          <input disabled={!editable} type="number" min={0} step="0.01" value={form.openingCashBalance ?? 0} onChange={set('openingCashBalance')} className="px-3 py-2 border border-border rounded tabular-nums" />
        </label>
        <label className="flex flex-col gap-1">
          <span className="font-label text-label-sm">Opening Bank Balance (₹)</span>
          <input disabled={!editable} type="number" min={0} step="0.01" value={form.openingBankBalance ?? 0} onChange={set('openingBankBalance')} className="px-3 py-2 border border-border rounded tabular-nums" />
        </label>
        <label className="flex flex-col gap-1">
          <span className="font-label text-label-sm">Bank Account Label</span>
          <input disabled={!editable} value={form.bankAccountName || ''} onChange={set('bankAccountName')} className="px-3 py-2 border border-border rounded" />
        </label>
      </div>

      {editable && (
        <div className="flex justify-end border-t border-border pt-3">
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2 bg-primary hover:bg-primary-hover text-on-primary rounded font-label text-label-lg cursor-pointer"
          >
            {saving ? 'Saving...' : 'Save Business Profile'}
          </button>
        </div>
      )}
    </form>
  );
}
