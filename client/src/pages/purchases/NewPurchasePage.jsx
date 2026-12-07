import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../../lib/api.js';
import { formatINR, todayISO } from '../../lib/format.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { Icon, Modal, PageHeader, SectionTabs } from '../../components/common/UI.jsx';
import { FormSkeleton } from '../../components/common/Skeleton.jsx';
import { InvoicePrintModal } from '../../components/print/InvoicePrintModal.jsx';

const PURCHASE_TABS = [
  { label: 'All Purchases', to: '/purchases', end: true },
  { label: 'New Purchase', to: '/purchases/new' },
  { label: 'Purchase Return', to: '/purchases/returns' },
];

export function NewPurchasePage() {
  const { can, profile } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [suppliers, setSuppliers] = useState([]);
  const [products, setProducts] = useState([]);
  const [initialLoading, setInitialLoading] = useState(true);

  const [supplierId, setSupplierId] = useState('');
  const [supplierInvoiceNo, setSupplierInvoiceNo] = useState('');
  const [date, setDate] = useState(todayISO());
  const [taxMode, setTaxMode] = useState('EXCLUSIVE');
  const [freightCost, setFreightCost] = useState(0);
  const [paymentMethod, setPaymentMethod] = useState('Bank Transfer');
  const [paymentReference, setPaymentReference] = useState('');
  const [paidAmount, setPaidAmount] = useState(0);
  const [paidManuallyEdited, setPaidManuallyEdited] = useState(false);
  const [notes, setNotes] = useState('');

  const [prodQuery, setProdQuery] = useState('');
  const [showDropdown, setShowDropdown] = useState(false);
  const [showOptions, setShowOptions] = useState(false);
  const [rows, setRows] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const [printedPurchase, setPrintedPurchase] = useState(null);

  // Quick Add Supplier
  const [supModalOpen, setSupModalOpen] = useState(false);
  const [newSup, setNewSup] = useState({ name: '', mobile: '', category: 'Distributor', state: '', gstin: '' });

  // Quick Add Tyre / Product
  const [prodModalOpen, setProdModalOpen] = useState(false);
  const [newProd, setNewProd] = useState({
    name: '',
    brand: '',
    tyreSize: '',
    sku: '',
    gstRate: 28,
    purchaseCost: '',
    sellingPrice: '',
  });

  useEffect(() => {
    Promise.all([api.get('/suppliers'), api.get('/products?active=true')])
      .then(([sRes, pRes]) => {
        const supList = sRes.suppliers || [];
        const prodList = (pRes.products || []).filter((p) => !p.isService);
        setSuppliers(supList);
        setProducts(prodList);
        const preSupId = searchParams.get('supplierId');
        if (preSupId && supList.some((s) => s._id === preSupId)) {
          setSupplierId(preSupId);
        } else if (supList.length > 0) {
          setSupplierId(supList[0]._id);
        }

        // Pre-fill product if coming from Low Stock / Stock / Product action
        const preProductId = searchParams.get('productId');
        const preQty = Number(searchParams.get('qty') || 10);
        if (preProductId) {
          const match = prodList.find((p) => p._id === preProductId);
          if (match) {
            setRows([
              {
                productId: match._id,
                name: match.name,
                brand: match.brand,
                tyreSize: match.tyreSize,
                currentStock: match.currentStock || 0,
                qty: preQty > 0 ? preQty : 10,
                unit: 'Piece',
                purchasePrice: match.purchaseCost || 0,
                discount: 0,
                gstRate: match.gstRate ?? 28,
              },
            ]);
          }
        }
      })
      .catch((err) => showToast(err.message, 'error'))
      .finally(() => setInitialLoading(false));
  }, []);

  const selectedSupplier = suppliers.find((s) => s._id === supplierId);
  const isInterState =
    Boolean(profile?.state) &&
    Boolean(selectedSupplier?.state) &&
    profile.state.trim().toLowerCase() !== selectedSupplier.state.trim().toLowerCase();

  const matchingProducts = useMemo(() => {
    const q = prodQuery.trim().toLowerCase();
    if (!q) return products.slice(0, 8);
    return products
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.brand.toLowerCase().includes(q) ||
          (p.tyreSize || '').toLowerCase().includes(q) ||
          (p.sku || '').toLowerCase().includes(q)
      )
      .slice(0, 10);
  }, [prodQuery, products]);

  const summary = useMemo(() => {
    let subtotal = 0;
    let totalDiscount = 0;
    let taxableTotal = 0;
    let gstTotal = 0;
    let lineSum = 0;

    const computedRows = rows.map((r) => {
      const gross = r.qty * r.purchasePrice;
      const disc = Math.min(gross, Math.max(0, Number(r.discount || 0)));
      const net = Math.max(0, gross - disc);
      const rate = Number(r.gstRate || 0);
      let taxable = 0;
      let gst = 0;
      let total = 0;

      if (taxMode === 'INCLUSIVE') {
        taxable = net / (1 + rate / 100);
        gst = net - taxable;
        total = net;
      } else {
        taxable = net;
        gst = (taxable * rate) / 100;
        total = taxable + gst;
      }

      subtotal += gross;
      totalDiscount += disc;
      taxableTotal += taxable;
      gstTotal += gst;
      lineSum += total;
      return { ...r, lineTotal: total };
    });

    const grandTotal = lineSum + Number(freightCost || 0);
    return { computedRows, subtotal, totalDiscount, taxableTotal, gstTotal, grandTotal };
  }, [rows, taxMode, freightCost]);

  useEffect(() => {
    if (Number(freightCost || 0) > 0) {
      setShowOptions(true);
    }
  }, [freightCost]);

  useEffect(() => {
    if (paymentMethod === 'Credit') {
      setPaidAmount(0);
    } else if (!paidManuallyEdited) {
      setPaidAmount(Math.round(summary.grandTotal * 100) / 100);
    }
  }, [summary.grandTotal, paymentMethod, paidManuallyEdited]);

  const addProduct = (p) => {
    setRows((prev) => {
      const idx = prev.findIndex((x) => x.productId === p._id);
      if (idx !== -1) {
        return prev.map((x, i) => (i === idx ? { ...x, qty: x.qty + 1 } : x));
      }
      return [
        ...prev,
        {
          productId: p._id,
          name: p.name,
          brand: p.brand,
          tyreSize: p.tyreSize,
          currentStock: p.currentStock || 0,
          qty: 1,
          unit: 'Piece',
          purchasePrice: p.purchaseCost || 0,
          discount: 0,
          gstRate: p.gstRate ?? 28,
        },
      ];
    });
    setProdQuery('');
    setShowDropdown(false);
  };

  const handleSave = async (e, withPrint = false) => {
    if (e?.preventDefault) e.preventDefault();
    if (!supplierId) {
      showToast('Please select or create a supplier.', 'error');
      return;
    }
    if (rows.length === 0) {
      showToast('Add at least one tyre to purchase.', 'error');
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.post('/purchases', {
        supplierId,
        supplierInvoiceNo,
        date,
        taxMode,
        freightCost: Number(freightCost || 0),
        paymentMethod,
        paymentReference,
        paidAmount: paymentMethod === 'Credit' ? 0 : Number(paidAmount || 0),
        notes,
        items: rows.map((r) => ({
          productId: r.productId,
          qty: Number(r.qty),
          unit: r.unit,
          purchasePrice: Number(r.purchasePrice),
          discount: Number(r.discount || 0),
          gstRate: Number(r.gstRate),
        })),
      });
      showToast(`Purchase ${res.purchase.purchaseNo} saved and stock updated.`, 'success');
      if (withPrint) {
        setPrintedPurchase(res.purchase);
      } else {
        navigate('/purchases');
      }
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleQuickProduct = async (e) => {
    e.preventDefault();
    try {
      const res = await api.post('/products', {
        ...newProd,
        gstRate: Number(newProd.gstRate),
        purchaseCost: Number(newProd.purchaseCost || 0),
        sellingPrice: Number(newProd.sellingPrice || 0),
        openingStock: 0,
        isService: false,
      });
      const created = res.product;
      setProducts((prev) => [created, ...prev]);
      addProduct(created);
      setProdModalOpen(false);
      setNewProd({ name: '', brand: '', tyreSize: '', sku: '', gstRate: 28, purchaseCost: '', sellingPrice: '' });
      showToast(`Tyre "${created.name}" created & added to purchase bill.`, 'success');
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleQuickSupplier = async (e) => {
    e.preventDefault();
    try {
      const res = await api.post('/suppliers', newSup);
      setSuppliers((prev) => [res.supplier, ...prev]);
      setSupplierId(res.supplier._id);
      setSupModalOpen(false);
      setNewSup({ name: '', mobile: '', category: 'Distributor', state: '', gstin: '' });
      showToast(`Supplier "${res.supplier.name}" created.`, 'success');
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const dueAmount = Math.max(0, summary.grandTotal - (paymentMethod === 'Credit' ? 0 : Number(paidAmount || 0)));

  return (
    <div className="flex flex-col gap-gutter-lg">
      <PageHeader
        title="Purchase Entry"
        subtitle="Record supplier tyre bills, update stock inventory, and track payables"
        actions={
          <>
            {can('editStock') && (
              <button
                type="button"
                onClick={() => setProdModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 bg-surface hover:bg-surface-subtle border border-border rounded font-label text-label-sm cursor-pointer"
              >
                <Icon name="add_circle" className="text-body-md" />
                Quick Add Tyre
              </button>
            )}
            <button
              type="button"
              onClick={() => setSupModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-lavender-tint text-on-lavender-tint border border-border rounded font-label text-label-sm cursor-pointer"
            >
              <Icon name="add_business" className="text-body-md" />
              Add Supplier
            </button>
          </>
        }
      />

      <SectionTabs tabs={PURCHASE_TABS} />

      {initialLoading ? (
        <FormSkeleton sections={1} showTable />
      ) : (
        <form onSubmit={handleSave} className="flex flex-col gap-gutter-lg">
          {/* Section 1: Supplier & Bill Info */}
          <div className="bg-surface border border-border rounded-lg p-4 flex flex-col gap-3">
            <h2 className="font-title text-title-md text-on-surface">Supplier &amp; Bill Info</h2>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-gutter-md">
              <label className="flex flex-col gap-1 md:col-span-2">
                <span className="font-label text-label-sm text-on-surface-muted">Supplier *</span>
                <select
                  required
                  value={supplierId}
                  onChange={(e) => setSupplierId(e.target.value)}
                  className="px-3 py-2 bg-surface border border-border rounded text-body-md"
                >
                  <option value="">Select Supplier</option>
                  {suppliers.map((s) => (
                    <option key={s._id} value={s._id}>
                      {s.name} ({s.category})
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm text-on-surface-muted">Supplier Bill / Invoice No.</span>
                <input
                  value={supplierInvoiceNo}
                  onChange={(e) => setSupplierInvoiceNo(e.target.value)}
                  placeholder="e.g. MRF-2026-881"
                  className="px-3 py-2 bg-surface border border-border rounded font-mono text-mono-sm"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm text-on-surface-muted">Purchase Date</span>
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="px-3 py-2 bg-surface border border-border rounded font-mono text-mono-sm"
                />
              </label>
            </div>
          </div>

          {/* Section 2: Items Table */}
          <div className="bg-surface border border-border rounded-lg p-4 flex flex-col gap-3">
            <div className="relative">
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm text-on-surface">Add Tyre to Purchase Bill</span>
                <input
                  type="search"
                  value={prodQuery}
                  onFocus={() => setShowDropdown(true)}
                  onBlur={() => setTimeout(() => setShowDropdown(false), 180)}
                  onChange={(e) => {
                    setProdQuery(e.target.value);
                    setShowDropdown(true);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && matchingProducts.length > 0) {
                      e.preventDefault();
                      addProduct(matchingProducts[0]);
                    }
                  }}
                  placeholder="Search tyre name, brand, size, SKU..."
                  className="w-full px-3 py-2 bg-surface border border-border rounded text-body-md"
                />
              </label>
              {showDropdown && (
                <div className="absolute left-0 right-0 mt-1 bg-surface border border-border rounded-md z-30 divide-y divide-border shadow-lg max-h-60 overflow-y-auto">
                  {matchingProducts.length === 0 ? (
                    <div className="p-3 text-body-sm text-on-surface-muted flex items-center justify-between">
                      <span>No matching tyres found.</span>
                      {can('editStock') && (
                        <button
                          type="button"
                          onMouseDown={() => setProdModalOpen(true)}
                          className="text-primary hover:underline font-label text-label-sm cursor-pointer"
                        >
                          + Quick Add Tyre
                        </button>
                      )}
                    </div>
                  ) : (
                    matchingProducts.map((p) => (
                      <button
                        key={p._id}
                        type="button"
                        onMouseDown={() => addProduct(p)}
                        className="w-full px-3 py-2 text-left hover:bg-lavender-tint flex items-center justify-between text-body-md cursor-pointer"
                      >
                        <span>
                          <strong>{p.name}</strong> • <span className="font-mono text-mono-sm">{p.tyreSize || p.sku}</span>
                        </span>
                        <span className="tabular-nums text-on-surface-muted">
                          Stock: {p.currentStock} • Cost: {formatINR(p.purchaseCost)}
                        </span>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>

            <div className="w-full border border-border rounded-md overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-table-header text-on-table-header">
                  <tr>
                    <th className="px-3 py-2.5 font-label text-label-sm">Product</th>
                    <th className="px-3 py-2.5 font-label text-label-sm">Tyre Size</th>
                    <th className="px-3 py-2.5 font-label text-label-sm text-right">Qty</th>
                    <th className="px-3 py-2.5 font-label text-label-sm text-right">Purchase Price (₹)</th>
                    <th className="px-3 py-2.5 font-label text-label-sm text-right">Discount (₹)</th>
                    <th className="px-3 py-2.5 font-label text-label-sm text-right">GST %</th>
                    <th className="px-3 py-2.5 font-label text-label-sm text-right">Total (₹)</th>
                    <th className="px-3 py-2.5 font-label text-label-sm text-center">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border text-body-md">
                  {summary.computedRows.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-8 text-center text-on-surface-muted">
                        Search and add tyres above to build this purchase entry.
                      </td>
                    </tr>
                  ) : (
                    summary.computedRows.map((r, idx) => (
                      <tr key={r.productId}>
                        <td className="px-3 py-2 font-medium">
                          {r.name}
                          <span className="block text-body-sm text-on-surface-muted">
                            {r.brand} • On Hand: {r.currentStock ?? '—'}
                          </span>
                        </td>
                        <td className="px-3 py-2 font-mono text-mono-sm text-on-surface-muted">{r.tyreSize}</td>
                        <td className="px-3 py-2 text-right">
                          <div className="inline-flex items-center border border-border rounded overflow-hidden">
                            <button
                              type="button"
                              onClick={() =>
                                setRows((prev) =>
                                  prev.map((x, i) => (i === idx ? { ...x, qty: Math.max(1, x.qty - 1) } : x))
                                )
                              }
                              aria-label="Decrease qty"
                              className="w-6 h-7 bg-surface-subtle hover:bg-lavender-tint font-bold cursor-pointer"
                            >
                              -
                            </button>
                            <input
                              type="number"
                              min={1}
                              value={r.qty}
                              onChange={(e) =>
                                setRows((prev) =>
                                  prev.map((x, i) => (i === idx ? { ...x, qty: Math.max(1, Number(e.target.value || 1)) } : x))
                                )
                              }
                              className="w-12 px-1 py-1 text-center tabular-nums focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                setRows((prev) =>
                                  prev.map((x, i) => (i === idx ? { ...x, qty: x.qty + 1 } : x))
                                )
                              }
                              aria-label="Increase qty"
                              className="w-6 h-7 bg-surface-subtle hover:bg-lavender-tint font-bold cursor-pointer"
                            >
                              +
                            </button>
                          </div>
                        </td>
                        <td className="px-3 py-2 text-right">
                          <input
                            type="number"
                            min={0}
                            value={r.purchasePrice}
                            onChange={(e) =>
                              setRows((prev) =>
                                prev.map((x, i) => (i === idx ? { ...x, purchasePrice: Number(e.target.value || 0) } : x))
                              )
                            }
                            className="w-24 px-2 py-1 text-right border border-border rounded tabular-nums"
                          />
                        </td>
                        <td className="px-3 py-2 text-right">
                          <input
                            type="number"
                            min={0}
                            value={r.discount}
                            onChange={(e) =>
                              setRows((prev) =>
                                prev.map((x, i) => (i === idx ? { ...x, discount: Number(e.target.value || 0) } : x))
                              )
                            }
                            className="w-20 px-2 py-1 text-right border border-border rounded tabular-nums"
                          />
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums">{r.gstRate}%</td>
                        <td className="px-3 py-2 text-right tabular-nums font-semibold">{formatINR(r.lineTotal, 2)}</td>
                        <td className="px-3 py-2 text-center">
                          <button
                            type="button"
                            onClick={() => setRows((prev) => prev.filter((_, i) => i !== idx))}
                            aria-label="Remove item"
                            className="w-7 h-7 rounded hover:bg-danger-bg text-on-surface-muted hover:text-on-danger-bg inline-flex items-center justify-center cursor-pointer"
                          >
                            <Icon name="delete" />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Section 3: 2-col Summary & Payment */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-start">
            <div className="lg:col-span-7 bg-surface border border-border rounded-lg p-4 flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <h2 className="font-title text-title-md text-on-surface">Payment &amp; Options</h2>
                <button
                  type="button"
                  onClick={() => setShowOptions((o) => !o)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-border bg-surface-subtle hover:bg-lavender-tint font-label text-label-sm text-on-surface cursor-pointer"
                >
                  <Icon name="tune" className="text-body-sm" />
                  Freight &amp; Options
                  <Icon name={showOptions ? 'expand_less' : 'expand_more'} className="text-body-sm" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-on-surface-muted">Payment Method</span>
                  <select
                    value={paymentMethod}
                    onChange={(e) => {
                      setPaymentMethod(e.target.value);
                      setPaidManuallyEdited(false);
                    }}
                    className="px-3 py-2 bg-surface border border-border rounded text-body-md"
                  >
                    <option value="Bank Transfer">Bank Transfer</option>
                    <option value="UPI">UPI</option>
                    <option value="Cash">Cash</option>
                    <option value="Cheque">Cheque</option>
                    <option value="Credit">Credit (Pay Later)</option>
                  </select>
                </label>

                <div className="flex flex-col gap-1">
                  <div className="flex items-center justify-between">
                    <span className="font-label text-label-sm text-on-surface-muted">Paid Amount (₹)</span>
                    {paymentMethod !== 'Credit' && summary.grandTotal > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setPaidManuallyEdited(false);
                          setPaidAmount(Math.round(summary.grandTotal * 100) / 100);
                        }}
                        className="text-[11px] font-label text-primary hover:underline cursor-pointer"
                      >
                        Pay Full
                      </button>
                    )}
                  </div>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    disabled={paymentMethod === 'Credit'}
                    value={paymentMethod === 'Credit' ? 0 : paidAmount}
                    onChange={(e) => {
                      setPaidManuallyEdited(true);
                      setPaidAmount(e.target.value);
                    }}
                    className="px-3 py-2 bg-surface border border-border rounded text-right font-label text-label-lg tabular-nums disabled:bg-surface-subtle"
                  />
                </div>
              </div>

              {showOptions && (
                <div className="bg-surface-subtle border border-border rounded-md p-3 flex flex-col gap-3">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="flex flex-col gap-1">
                      <span className="font-label text-label-sm text-on-surface-muted">Tax Mode</span>
                      <div className="grid grid-cols-2 bg-surface border border-border rounded p-0.5">
                        <button
                          type="button"
                          onClick={() => setTaxMode('EXCLUSIVE')}
                          className={`px-2 py-1.5 rounded font-label text-label-sm cursor-pointer ${
                            taxMode === 'EXCLUSIVE' ? 'bg-lavender-tint text-on-lavender-tint' : 'text-on-surface-muted'
                          }`}
                        >
                          Exclusive
                        </button>
                        <button
                          type="button"
                          onClick={() => setTaxMode('INCLUSIVE')}
                          className={`px-2 py-1.5 rounded font-label text-label-sm cursor-pointer ${
                            taxMode === 'INCLUSIVE' ? 'bg-lavender-tint text-on-lavender-tint' : 'text-on-surface-muted'
                          }`}
                        >
                          Inclusive
                        </button>
                      </div>
                    </div>

                    <label className="flex flex-col gap-1">
                      <span className="font-label text-label-sm text-on-surface-muted">Freight Cost (₹)</span>
                      <input
                        type="number"
                        min={0}
                        value={freightCost}
                        onChange={(e) => setFreightCost(e.target.value)}
                        className="px-3 py-2 bg-surface border border-border rounded text-right tabular-nums"
                      />
                    </label>

                    <label className="flex flex-col gap-1">
                      <span className="font-label text-label-sm text-on-surface-muted">Payment Ref / UTR</span>
                      <input
                        value={paymentReference}
                        onChange={(e) => setPaymentReference(e.target.value)}
                        placeholder="UTR / Cheque No."
                        className="px-3 py-2 bg-surface border border-border rounded font-mono text-mono-sm"
                      />
                    </label>
                  </div>

                  <label className="flex flex-col gap-1">
                    <span className="font-label text-label-sm text-on-surface-muted">Notes / LR Details</span>
                    <textarea
                      rows={2}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Transporter LR number, challan, or batch notes"
                      className="px-3 py-2 bg-surface border border-border rounded text-body-md"
                    />
                  </label>
                </div>
              )}
            </div>

            <div className="lg:col-span-5 bg-surface border border-border rounded-lg p-4 flex flex-col gap-2.5">
              <h2 className="font-title text-title-md text-on-surface pb-1 border-b border-border">Purchase Summary</h2>
              <div className="flex justify-between text-body-md">
                <span className="text-on-surface-muted">Subtotal</span>
                <span className="tabular-nums font-medium">{formatINR(summary.subtotal, 2)}</span>
              </div>
              <div className="flex justify-between text-body-md">
                <span className="text-on-surface-muted">Discount</span>
                <span className="tabular-nums text-on-danger-bg">- {formatINR(summary.totalDiscount, 2)}</span>
              </div>
              <div className="flex justify-between text-body-md">
                <span className="text-on-surface-muted">GST ({isInterState ? 'IGST' : 'CGST+SGST'})</span>
                <span className="tabular-nums">{formatINR(summary.gstTotal, 2)}</span>
              </div>
              {Number(freightCost || 0) > 0 && (
                <div className="flex justify-between text-body-md">
                  <span className="text-on-surface-muted">Freight / Transport</span>
                  <span className="tabular-nums">{formatINR(Number(freightCost || 0), 2)}</span>
                </div>
              )}
              <div className="border-t border-border pt-2 flex justify-between items-center">
                <span className="font-headline text-title-md">Total Purchase Amount</span>
                <span className="font-headline text-headline-lg text-primary tabular-nums">
                  {formatINR(summary.grandTotal, 2)}
                </span>
              </div>
              <div className="flex justify-between text-body-md">
                <span className="text-on-surface-muted">Due Payable</span>
                <span className={`font-headline text-title-md tabular-nums ${dueAmount > 0 ? 'text-on-danger-bg' : 'text-on-success-bg'}`}>
                  {formatINR(dueAmount, 2)}
                </span>
              </div>

              <div className="flex flex-col gap-2 pt-2 border-t border-border">
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full px-5 py-2.5 bg-primary hover:bg-primary-hover text-on-primary rounded font-label text-label-lg cursor-pointer disabled:opacity-60"
                >
                  {submitting ? 'Saving...' : 'Save Purchase & Update Stock'}
                </button>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => handleSave(null, true)}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-lavender-tint hover:bg-border text-on-lavender-tint border border-border rounded font-label text-label-sm cursor-pointer disabled:opacity-60"
                  >
                    <Icon name="print" className="text-body-md" />
                    Save &amp; Print
                  </button>
                  <Link
                    to="/purchases"
                    className="px-3 py-2 bg-surface hover:bg-surface-subtle border border-border rounded font-label text-label-lg text-center"
                  >
                    Cancel
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </form>
      )}

      <Modal open={prodModalOpen} title="Quick Add Tyre SKU" onClose={() => setProdModalOpen(false)}>
        <form onSubmit={handleQuickProduct} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="flex flex-col gap-1 sm:col-span-2">
            <span className="font-label text-label-sm">Tyre Name *</span>
            <input
              required
              value={newProd.name}
              onChange={(e) => setNewProd((p) => ({ ...p, name: e.target.value }))}
              placeholder="e.g. MRF ZLX 195/65 R15"
              className="px-3 py-2 border border-border rounded"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm">Brand *</span>
            <input
              required
              value={newProd.brand}
              onChange={(e) => setNewProd((p) => ({ ...p, brand: e.target.value }))}
              placeholder="MRF"
              className="px-3 py-2 border border-border rounded"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm">Tyre Size</span>
            <input
              value={newProd.tyreSize}
              onChange={(e) => setNewProd((p) => ({ ...p, tyreSize: e.target.value }))}
              placeholder="195/65 R15"
              className="px-3 py-2 border border-border rounded font-mono text-mono-sm"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm">SKU / Code *</span>
            <input
              required
              value={newProd.sku}
              onChange={(e) => setNewProd((p) => ({ ...p, sku: e.target.value.toUpperCase() }))}
              placeholder="MRF-ZLX-195"
              className="px-3 py-2 border border-border rounded font-mono text-mono-sm uppercase"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm">GST %</span>
            <select
              value={newProd.gstRate}
              onChange={(e) => setNewProd((p) => ({ ...p, gstRate: e.target.value }))}
              className="px-3 py-2 border border-border rounded"
            >
              <option value={28}>28%</option>
              <option value={18}>18%</option>
              <option value={12}>12%</option>
              <option value={5}>5%</option>
              <option value={0}>0%</option>
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm">Expected Cost (₹)</span>
            <input
              type="number"
              min={0}
              value={newProd.purchaseCost}
              onChange={(e) => setNewProd((p) => ({ ...p, purchaseCost: e.target.value }))}
              className="px-3 py-2 border border-border rounded tabular-nums"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm">Selling Price (₹) *</span>
            <input
              required
              type="number"
              min={0}
              value={newProd.sellingPrice}
              onChange={(e) => setNewProd((p) => ({ ...p, sellingPrice: e.target.value }))}
              className="px-3 py-2 border border-border rounded tabular-nums"
            />
          </label>
          <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setProdModalOpen(false)} className="px-3 py-2 border border-border rounded cursor-pointer">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 bg-primary text-on-primary rounded font-label text-label-sm cursor-pointer">
              Save &amp; Add to PO
            </button>
          </div>
        </form>
      </Modal>

      <Modal open={supModalOpen} title="Quick Add Supplier" onClose={() => setSupModalOpen(false)}>
        <form onSubmit={handleQuickSupplier} className="flex flex-col gap-3">
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm">Supplier Name *</span>
            <input
              required
              value={newSup.name}
              onChange={(e) => setNewSup((s) => ({ ...s, name: e.target.value }))}
              className="px-3 py-2 border border-border rounded"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm">Mobile *</span>
            <input
              required
              value={newSup.mobile}
              onChange={(e) => setNewSup((s) => ({ ...s, mobile: e.target.value }))}
              className="px-3 py-2 border border-border rounded font-mono text-mono-sm"
            />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm">Category</span>
              <select
                value={newSup.category}
                onChange={(e) => setNewSup((s) => ({ ...s, category: e.target.value }))}
                className="px-3 py-2 border border-border rounded"
              >
                <option>OEM Depot</option>
                <option>Distributor</option>
                <option>Wholesaler</option>
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm">State</span>
              <input
                value={newSup.state}
                onChange={(e) => setNewSup((s) => ({ ...s, state: e.target.value }))}
                className="px-3 py-2 border border-border rounded"
              />
            </label>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setSupModalOpen(false)} className="px-3 py-2 border border-border rounded cursor-pointer">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 bg-primary text-on-primary rounded font-label text-label-sm cursor-pointer">
              Save Supplier
            </button>
          </div>
        </form>
      </Modal>

      <InvoicePrintModal
        purchase={printedPurchase}
        profile={profile}
        onClose={() => {
          setPrintedPurchase(null);
          navigate('/purchases');
        }}
      />
    </div>
  );
}
