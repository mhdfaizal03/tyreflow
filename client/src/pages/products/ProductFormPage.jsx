import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../lib/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { Icon, PageHeader } from '../../components/common/UI.jsx';
import { FormSkeleton } from '../../components/common/Skeleton.jsx';
import { ImageUploadField } from '../../components/common/ImageUploadField.jsx';

const EMPTY_FORM = {
  name: '',
  brand: '',
  model: '',
  category: 'Car Radial',
  vehicleType: 'Passenger Car',
  tubeType: 'Tubeless (TL)',
  width: '',
  aspectRatio: '',
  rim: '',
  tyreSize: '',
  loadIndex: '',
  speedRating: '',
  sku: '',
  barcode: '',
  hsnCode: '4011',
  gstRate: 28,
  purchaseCost: '',
  sellingPrice: '',
  minStockQty: 4,
  openingStock: 0,
  warrantyMonths: 60,
  rackLocation: '',
  imageUrl: '',
  imagePublicId: '',
  isService: false,
  active: true,
};

export function ProductFormPage() {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const { can } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [form, setForm] = useState(EMPTY_FORM);
  const [loading, setLoading] = useState(isEdit);
  const [submitting, setSubmitting] = useState(false);
  const [showMoreSpecs, setShowMoreSpecs] = useState(false);

  useEffect(() => {
    setShowMoreSpecs(false);
    if (!isEdit) {
      setForm(EMPTY_FORM);
      setLoading(false);
      return;
    }
    let active = true;
    setForm(EMPTY_FORM);
    setLoading(true);
    api
      .get(`/products/${id}`)
      .then((res) => {
        if (active) setForm({ ...EMPTY_FORM, ...res.product });
      })
      .catch((err) => {
        if (active) showToast(err.message, 'error');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id, isEdit]);

  const set = (k) => (e) => {
    const val = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    setForm((f) => {
      const next = { ...f, [k]: val };
      if ((k === 'width' || k === 'aspectRatio' || k === 'rim') && next.width && next.aspectRatio && next.rim) {
        next.tyreSize = `${next.width}/${next.aspectRatio} R${next.rim}`;
      }
      return next;
    });
  };

  const handleSave = async (addAnother = false) => {
    if (!form.name || !form.brand || !form.sku || form.sellingPrice === '') {
      showToast('Name, Brand, SKU, and Selling Price are required.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      const payload = {
        ...form,
        tyreSize:
          form.tyreSize?.trim() ||
          (form.width && form.aspectRatio && form.rim ? `${form.width}/${form.aspectRatio} R${form.rim}` : ''),
        width: Number(form.width || 0),
        aspectRatio: Number(form.aspectRatio || 0),
        rim: Number(form.rim || 0),
        gstRate: Number(form.gstRate ?? 28),
        purchaseCost: Number(form.purchaseCost || 0),
        sellingPrice: Number(form.sellingPrice || 0),
        minStockQty: Number(form.minStockQty || 0),
        openingStock: Number(form.openingStock || 0),
        warrantyMonths: Number(form.warrantyMonths || 0),
        imageUrl: form.imageUrl || '',
        imagePublicId: form.imagePublicId || '',
      };

      if (isEdit) {
        await api.put(`/products/${id}`, payload);
        showToast('Product updated.', 'success');
        navigate('/products');
      } else {
        await api.post('/products', payload);
        showToast(`Product "${form.name}" created.`, 'success');
        if (addAnother) {
          setForm(EMPTY_FORM);
        } else {
          navigate('/products');
        }
      }
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex flex-col gap-gutter-lg">
      <PageHeader
        title={isEdit ? 'Edit Product / Tyre' : 'Add Product / Tyre'}
        subtitle="Configure tyre specifications, HSN/GST rate, pricing, and minimum stock alert threshold"
      />

      {loading ? (
        <FormSkeleton sections={2} />
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSave(false);
          }}
          className="bg-surface border border-border rounded-lg p-5 flex flex-col gap-gutter-lg"
        >
          <section className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2">
              <h2 className="font-title text-title-md text-on-surface">Essential Information &amp; Pricing</h2>
              <label className="inline-flex items-center gap-2 font-label text-label-sm cursor-pointer">
                <input type="checkbox" checked={form.isService} onChange={set('isService')} />
                This is a Service (e.g. Alignment / Balancing — no physical stock)
              </label>
            </div>

            <ImageUploadField
              label="Product / Tyre Image"
              value={form.imageUrl}
              publicId={form.imagePublicId}
              folder="products"
              maxDim={1200}
              shape="square"
              onChange={({ url, publicId }) =>
                setForm((f) => ({ ...f, imageUrl: url, imagePublicId: publicId }))
              }
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-gutter-md">
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm">Product Name *</span>
                <input
                  required
                  value={form.name}
                  onChange={set('name')}
                  placeholder="e.g. MRF ZVTV Tubeless"
                  className="px-3 py-2 border border-border rounded text-body-md"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm">Brand *</span>
                <input
                  required
                  value={form.brand}
                  onChange={set('brand')}
                  placeholder="e.g. MRF, Apollo, CEAT, Bridgestone"
                  className="px-3 py-2 border border-border rounded text-body-md"
                />
              </label>
              {!form.isService && (
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm">Complete Size</span>
                  <input
                    value={form.tyreSize}
                    onChange={set('tyreSize')}
                    placeholder="195/65 R15"
                    className="px-3 py-2 bg-lavender-tint border border-border rounded font-mono text-mono-sm font-semibold text-on-lavender-tint"
                  />
                </label>
              )}
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm">SKU / Product Code *</span>
                <input
                  required
                  value={form.sku}
                  onChange={set('sku')}
                  placeholder="MRF-1956515"
                  className="px-3 py-2 border border-border rounded font-mono text-mono-sm uppercase"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm">GST Rate (%)</span>
                <select value={form.gstRate} onChange={set('gstRate')} className="px-3 py-2 border border-border rounded">
                  <option value={28}>28% GST (New Tyres)</option>
                  <option value={18}>18% GST (Services / Tubes)</option>
                  <option value={12}>12% GST</option>
                  <option value={5}>5% GST</option>
                  <option value={0}>0% GST (Exempt)</option>
                </select>
              </label>
              {can('viewPurchaseCost') && (
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm">Purchase Cost Excl. GST (₹)</span>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={form.purchaseCost}
                    onChange={set('purchaseCost')}
                    className="px-3 py-2 border border-border rounded tabular-nums"
                  />
                </label>
              )}
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm">Selling Price Incl. GST (₹) *</span>
                <input
                  required
                  type="number"
                  min={0}
                  step="0.01"
                  value={form.sellingPrice}
                  onChange={set('sellingPrice')}
                  className="px-3 py-2 border border-border rounded tabular-nums"
                />
              </label>
              {!form.isService && (
                <>
                  {!isEdit && (
                    <label className="flex flex-col gap-1">
                      <span className="font-label text-label-sm">Opening Stock</span>
                      <input
                        type="number"
                        min={0}
                        value={form.openingStock}
                        onChange={set('openingStock')}
                        className="px-3 py-2 border border-border rounded tabular-nums"
                      />
                    </label>
                  )}
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-label-sm">Min Stock Alert Qty</span>
                    <input
                      type="number"
                      min={0}
                      value={form.minStockQty}
                      onChange={set('minStockQty')}
                      className="px-3 py-2 border border-border rounded tabular-nums"
                    />
                  </label>
                </>
              )}
            </div>

            {can('viewProfitMargins') && Number(form.sellingPrice || 0) > 0 && (
              <div className="mt-1 p-3 rounded-md bg-lavender-tint/50 border border-border flex flex-wrap items-center justify-between gap-3 text-body-sm">
                {(() => {
                  const sellIncl = Number(form.sellingPrice || 0);
                  const gst = Number(form.gstRate ?? 28);
                  const costExcl = Number(form.purchaseCost || 0);
                  const sellExcl = sellIncl / (1 + gst / 100);
                  const margin = sellExcl - costExcl;
                  const marginPct = sellExcl > 0 ? (margin / sellExcl) * 100 : 0;
                  return (
                    <>
                      <span>
                        Taxable Sell Price (Excl. {gst}% GST):{' '}
                        <strong className="tabular-nums">₹{sellExcl.toFixed(2)}</strong>
                      </span>
                      <span className={margin >= 0 ? 'text-on-success-bg font-semibold' : 'text-on-danger-bg font-semibold'}>
                        Expected Tyre Margin: ₹{margin.toFixed(2)} ({marginPct.toFixed(1)}%)
                      </span>
                    </>
                  );
                })()}
              </div>
            )}
          </section>

          <section className="flex flex-col gap-3 border-t border-border pt-4">
            <div>
              <button
                type="button"
                onClick={() => setShowMoreSpecs((v) => !v)}
                aria-expanded={showMoreSpecs}
                className="inline-flex items-center gap-2 px-3.5 py-2 bg-surface-subtle hover:bg-lavender-tint/50 border border-border rounded font-label text-label-sm text-on-surface cursor-pointer transition-colors"
              >
                <Icon name={showMoreSpecs ? 'expand_less' : 'expand_more'} className="text-body-md" />
                <span>More Tyre Specs &amp; Rack Info</span>
              </button>
            </div>

            {showMoreSpecs && (
              <div className="flex flex-col gap-4 bg-surface-subtle border border-border rounded-md p-4">
                {!form.isService && (
                  <div className="grid grid-cols-2 md:grid-cols-5 gap-gutter-md">
                    <label className="flex flex-col gap-1">
                      <span className="font-label text-label-sm text-on-surface-muted">Width (mm)</span>
                      <input
                        type="number"
                        value={form.width}
                        onChange={set('width')}
                        placeholder="195"
                        className="px-3 py-2 bg-surface border border-border rounded font-mono text-mono-sm"
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="font-label text-label-sm text-on-surface-muted">Aspect Ratio</span>
                      <input
                        type="number"
                        value={form.aspectRatio}
                        onChange={set('aspectRatio')}
                        placeholder="65"
                        className="px-3 py-2 bg-surface border border-border rounded font-mono text-mono-sm"
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="font-label text-label-sm text-on-surface-muted">Rim (Inch)</span>
                      <input
                        type="number"
                        value={form.rim}
                        onChange={set('rim')}
                        placeholder="15"
                        className="px-3 py-2 bg-surface border border-border rounded font-mono text-mono-sm"
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="font-label text-label-sm text-on-surface-muted">Load Index</span>
                      <input
                        value={form.loadIndex}
                        onChange={set('loadIndex')}
                        placeholder="91"
                        className="px-3 py-2 bg-surface border border-border rounded font-mono text-mono-sm"
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="font-label text-label-sm text-on-surface-muted">Speed Rating</span>
                      <input
                        value={form.speedRating}
                        onChange={set('speedRating')}
                        placeholder="H"
                        className="px-3 py-2 bg-surface border border-border rounded font-mono text-mono-sm uppercase"
                      />
                    </label>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-gutter-md">
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-label-sm text-on-surface-muted">Model / Pattern</span>
                    <input
                      value={form.model}
                      onChange={set('model')}
                      placeholder="e.g. Alnac 4G, Milaze X3"
                      className="px-3 py-2 bg-surface border border-border rounded text-body-md"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-label-sm text-on-surface-muted">Category</span>
                    <select value={form.category} onChange={set('category')} className="px-3 py-2 bg-surface border border-border rounded text-body-md">
                      <option>Car Radial</option>
                      <option>SUV / 4x4</option>
                      <option>Two-Wheeler</option>
                      <option>Commercial / LCV</option>
                      <option>Truck / Bus</option>
                      <option>Tube &amp; Flap</option>
                      <option>Service</option>
                    </select>
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-label-sm text-on-surface-muted">Vehicle Type</span>
                    <input
                      value={form.vehicleType}
                      onChange={set('vehicleType')}
                      placeholder="Passenger Car / SUV / LCV"
                      className="px-3 py-2 bg-surface border border-border rounded text-body-md"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-label-sm text-on-surface-muted">Tubeless / Tube Type</span>
                    <select value={form.tubeType} onChange={set('tubeType')} className="px-3 py-2 bg-surface border border-border rounded text-body-md">
                      <option>Tubeless (TL)</option>
                      <option>Tube Type (TT)</option>
                      <option>N/A</option>
                    </select>
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-label-sm text-on-surface-muted">Barcode</span>
                    <input
                      value={form.barcode}
                      onChange={set('barcode')}
                      placeholder="EAN / UPC barcode"
                      className="px-3 py-2 bg-surface border border-border rounded font-mono text-mono-sm"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-label-sm text-on-surface-muted">HSN / SAC Code</span>
                    <input
                      value={form.hsnCode}
                      onChange={set('hsnCode')}
                      className="px-3 py-2 bg-surface border border-border rounded font-mono text-mono-sm"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-label-sm text-on-surface-muted">Warranty (Months)</span>
                    <input
                      type="number"
                      min={0}
                      value={form.warrantyMonths}
                      onChange={set('warrantyMonths')}
                      className="px-3 py-2 bg-surface border border-border rounded"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-label-sm text-on-surface-muted">Rack / Bin Location</span>
                    <input
                      value={form.rackLocation}
                      onChange={set('rackLocation')}
                      placeholder="e.g. Rack A-04"
                      className="px-3 py-2 bg-surface border border-border rounded"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-label-sm text-on-surface-muted">Status</span>
                    <select
                      value={form.active ? 'true' : 'false'}
                      onChange={(e) => setForm((f) => ({ ...f, active: e.target.value === 'true' }))}
                      className="px-3 py-2 bg-surface border border-border rounded"
                    >
                      <option value="true">Active</option>
                      <option value="false">Inactive</option>
                    </select>
                  </label>
                </div>
              </div>
            )}
          </section>

        <div className="flex justify-end gap-2 pt-3 border-t border-border">
          <Link to="/products" className="px-4 py-2 border border-border rounded font-label text-label-lg">
            Back
          </Link>
          {!isEdit && (
            <button
              type="button"
              disabled={submitting}
              onClick={() => handleSave(true)}
              className="px-4 py-2 bg-lavender-tint text-on-lavender-tint border border-border rounded font-label text-label-lg cursor-pointer"
            >
              Save &amp; Add Another
            </button>
          )}
          <button
            type="submit"
            disabled={submitting}
            className="px-5 py-2 bg-primary hover:bg-primary-hover text-on-primary rounded font-label text-label-lg cursor-pointer"
          >
            {submitting ? 'Saving...' : isEdit ? 'Update Product' : 'Save Product'}
          </button>
        </div>
      </form>
      )}
    </div>
  );
}
