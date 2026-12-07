import { useEffect, useState } from 'react';
import { api } from '../../lib/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { FormSkeleton } from '../../components/common/Skeleton.jsx';

export function InvoicePrinterTab() {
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

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.put('/settings/profile', {
        invoicePrefix: form.invoicePrefix,
        purchasePrefix: form.purchasePrefix,
        defaultPrintFormat: form.defaultPrintFormat,
        autoPrintOnSave: Boolean(form.autoPrintOnSave),
        showWarrantyOnInvoice: Boolean(form.showWarrantyOnInvoice),
        showHsnOnThermal: Boolean(form.showHsnOnThermal),
        upiId: form.upiId,
        termsAndNotes: form.termsAndNotes,
      });
      await refreshProfile();
      showToast('Invoice & printer preferences updated.', 'success');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const editable = can('manageUsers');

  return (
    <form onSubmit={handleSave} className="bg-surface border border-border rounded-lg p-5 flex flex-col gap-5">
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <label className="flex flex-col gap-1">
          <span className="font-label text-label-sm">Sales Invoice Prefix</span>
          <input
            disabled={!editable}
            value={form.invoicePrefix || 'INV'}
            onChange={(e) => setForm({ ...form, invoicePrefix: e.target.value.toUpperCase() })}
            className="px-3 py-2 border border-border rounded font-mono text-mono-sm uppercase"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="font-label text-label-sm">Purchase Order Prefix</span>
          <input
            disabled={!editable}
            value={form.purchasePrefix || 'PUR'}
            onChange={(e) => setForm({ ...form, purchasePrefix: e.target.value.toUpperCase() })}
            className="px-3 py-2 border border-border rounded font-mono text-mono-sm uppercase"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="font-label text-label-sm">Default Print Format</span>
          <select
            disabled={!editable}
            value={form.defaultPrintFormat || '80mm Thermal Receipt'}
            onChange={(e) => setForm({ ...form, defaultPrintFormat: e.target.value })}
            className="px-3 py-2 border border-border rounded"
          >
            <option>80mm Thermal Receipt</option>
            <option>58mm Compact Thermal</option>
            <option>A4 GST Tax Invoice</option>
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="font-label text-label-sm">Merchant UPI ID</span>
          <input
            disabled={!editable}
            value={form.upiId || ''}
            onChange={(e) => setForm({ ...form, upiId: e.target.value })}
            placeholder="shop@upi"
            className="px-3 py-2 border border-border rounded font-mono text-mono-sm"
          />
        </label>
      </div>

      <div className="flex flex-wrap gap-5">
        <label className="inline-flex items-center gap-2 text-body-md cursor-pointer">
          <input
            type="checkbox"
            disabled={!editable}
            checked={Boolean(form.showHsnOnThermal)}
            onChange={(e) => setForm({ ...form, showHsnOnThermal: e.target.checked })}
          />
          Show HSN &amp; GST% on Thermal Receipts
        </label>
        <label className="inline-flex items-center gap-2 text-body-md cursor-pointer">
          <input
            type="checkbox"
            disabled={!editable}
            checked={Boolean(form.showWarrantyOnInvoice)}
            onChange={(e) => setForm({ ...form, showWarrantyOnInvoice: e.target.checked })}
          />
          Print Warranty Ref on Invoices
        </label>
      </div>

      <label className="flex flex-col gap-1">
        <span className="font-label text-label-sm">Invoice Terms &amp; Footer Notes</span>
        <textarea
          rows={3}
          disabled={!editable}
          value={form.termsAndNotes || ''}
          onChange={(e) => setForm({ ...form, termsAndNotes: e.target.value })}
          className="px-3 py-2 border border-border rounded text-body-md"
        />
      </label>

      {editable && (
        <div className="flex justify-end border-t border-border pt-3">
          <button type="submit" disabled={saving} className="px-5 py-2 bg-primary text-on-primary rounded font-label text-label-lg cursor-pointer">
            {saving ? 'Saving...' : 'Save Invoice Settings'}
          </button>
        </div>
      )}
    </form>
  );
}
