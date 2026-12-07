import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../../lib/api.js';
import { formatINR, todayISO } from '../../lib/format.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { Icon, Modal, PageHeader, SectionTabs } from '../../components/common/UI.jsx';
import { FormSkeleton } from '../../components/common/Skeleton.jsx';
import { InvoicePrintModal } from '../../components/print/InvoicePrintModal.jsx';
import { optimizeImageUrl } from '../../lib/imageUpload.js';

const SALES_TABS = [
  { label: 'All Sales', to: '/sales', end: true },
  { label: 'New Sale (POS)', to: '/sales/new' },
  { label: 'Sales Return', to: '/sales/returns' },
];

export function NewSalePage() {
  const { can, profile } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const searchInputRef = useRef(null);

  const [customers, setCustomers] = useState([]);
  const [products, setProducts] = useState([]);
  const [initialLoading, setInitialLoading] = useState(true);

  const [date, setDate] = useState(todayISO());
  const [customerId, setCustomerId] = useState('');
  const [customerQuery, setCustomerQuery] = useState('Walk-in Cash Customer');
  const [showCustDrop, setShowCustDrop] = useState(false);
  const [customerName, setCustomerName] = useState('Walk-in Cash Customer');
  const [customerMobile, setCustomerMobile] = useState('');
  const [customerState, setCustomerState] = useState('');
  const [vehicleRegNo, setVehicleRegNo] = useState('');
  const [taxMode, setTaxMode] = useState('INCLUSIVE');
  const [paymentMethod, setPaymentMethod] = useState('Cash');
  const [splitPayments, setSplitPayments] = useState([
    { method: 'Cash', amount: 0, reference: '' },
    { method: 'UPI', amount: 0, reference: '' },
  ]);
  const [paidAmount, setPaidAmount] = useState(0);
  const [paidManuallyEdited, setPaidManuallyEdited] = useState(false);
  const [printFormat, setPrintFormat] = useState(profile?.defaultPrintFormat || '80mm Thermal Receipt');
  const [notes, setNotes] = useState('');

  const [prodQuery, setProdQuery] = useState('');
  const [showDropdown, setShowDropdown] = useState(false);
  const [showCost, setShowCost] = useState(false);
  const [showMoreOptions, setShowMoreOptions] = useState(false);
  const [rows, setRows] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const handleSaveRef = useRef(null);
  const [printedSale, setPrintedSale] = useState(null);

  // Quick-add Customer modal
  const [quickCustOpen, setQuickCustOpen] = useState(false);
  const [quickCust, setQuickCust] = useState({ name: '', mobile: '', type: 'Retail', state: '', gstin: '' });

  // Quick-add Tyre/Product modal
  const [quickProdOpen, setQuickProdOpen] = useState(false);
  const [quickProd, setQuickProd] = useState({
    name: '',
    brand: '',
    tyreSize: '',
    sku: '',
    gstRate: 28,
    purchaseCost: '',
    sellingPrice: '',
    openingStock: 4,
    isService: false,
  });

  useEffect(() => {
    Promise.all([api.get('/customers'), api.get('/products?active=true')])
      .then(([cRes, pRes]) => {
        const custList = cRes.customers || [];
        const prodList = pRes.products || [];
        setCustomers(custList);
        setProducts(prodList);

        const preCustId = searchParams.get('customerId');
        if (preCustId) {
          const matchCust = custList.find((c) => c._id === preCustId);
          if (matchCust) {
            setCustomerId(matchCust._id);
            setCustomerName(matchCust.name);
            setCustomerQuery(matchCust.name);
            setCustomerMobile(matchCust.mobile || '');
            setCustomerState(matchCust.state || '');
            if (matchCust.vehicles?.length > 0) {
              setVehicleRegNo(matchCust.vehicles[0].regNo || '');
            }
          }
        }

        const preProdId = searchParams.get('productId');
        if (preProdId) {
          const matchProd = prodList.find((p) => p._id === preProdId);
          if (matchProd && (matchProd.isService || matchProd.currentStock > 0)) {
            setRows([
              {
                productId: matchProd._id,
                name: matchProd.name,
                brand: matchProd.brand,
                tyreSize: matchProd.tyreSize,
                imageUrl: matchProd.imageUrl || '',
                isService: matchProd.isService,
                stock: matchProd.currentStock,
                cost: matchProd.purchaseCost || 0,
                qty: 1,
                unitPrice: matchProd.sellingPrice,
                discount: 0,
                gstRate: matchProd.gstRate ?? 28,
              },
            ]);
          }
        }
      })
      .catch((err) => showToast(err.message, 'error'))
      .finally(() => setInitialLoading(false));
  }, []);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'F2') {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.key === 'F9') {
        e.preventDefault();
        handleSaveRef.current?.(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const matchingCustomers = useMemo(() => {
    const q = customerQuery.trim().toLowerCase();
    if (!q || q === 'walk-in cash customer') return customers.slice(0, 8);
    return customers
      .filter(
        (c) =>
          c.name.toLowerCase().includes(q) ||
          c.mobile.toLowerCase().includes(q) ||
          (c.vehicles || []).some((v) => (v.regNo || '').toLowerCase().includes(q))
      )
      .slice(0, 8);
  }, [customerQuery, customers]);

  const matchingProducts = useMemo(() => {
    const q = prodQuery.trim().toLowerCase();
    if (!q) return products.slice(0, 8);
    return products
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.brand.toLowerCase().includes(q) ||
          (p.tyreSize || '').toLowerCase().includes(q) ||
          (p.sku || '').toLowerCase().includes(q) ||
          (p.barcode || '').toLowerCase().includes(q)
      )
      .slice(0, 10);
  }, [prodQuery, products]);

  const isInterState =
    Boolean(profile?.state) &&
    Boolean(customerState) &&
    profile.state.trim().toLowerCase() !== customerState.trim().toLowerCase();

  const summary = useMemo(() => {
    let subtotal = 0;
    let totalDiscount = 0;
    let taxableTotal = 0;
    let gstTotal = 0;
    let grandTotal = 0;
    let totalCost = 0;

    const computedRows = rows.map((r) => {
      const gross = r.qty * r.unitPrice;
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

      const lineCost = Number(r.cost || 0) * r.qty;
      const lineMargin = taxable - lineCost;
      const lineMarginPct = taxable > 0 ? (lineMargin / taxable) * 100 : 0;

      subtotal += gross;
      totalDiscount += disc;
      taxableTotal += taxable;
      gstTotal += gst;
      grandTotal += total;
      totalCost += lineCost;

      return { ...r, taxable, lineCost, lineMargin, lineMarginPct, lineTotal: total };
    });

    const totalMargin = taxableTotal - totalCost;
    const totalMarginPct = taxableTotal > 0 ? (totalMargin / taxableTotal) * 100 : 0;

    return {
      computedRows,
      subtotal,
      totalDiscount,
      taxableTotal,
      cgst: isInterState ? 0 : gstTotal / 2,
      sgst: isInterState ? 0 : gstTotal / 2,
      igst: isInterState ? gstTotal : 0,
      grandTotal,
      totalCost,
      totalMargin,
      totalMarginPct,
    };
  }, [rows, taxMode, isInterState]);

  useEffect(() => {
    if (paymentMethod === 'Credit') {
      setPaidAmount(0);
    } else if (paymentMethod === 'Split') {
      const sum = splitPayments.reduce((s, p) => s + Number(p.amount || 0), 0);
      setPaidAmount(sum);
    } else if (!paidManuallyEdited) {
      setPaidAmount(Math.round(summary.grandTotal * 100) / 100);
    }
  }, [summary.grandTotal, paymentMethod, splitPayments, paidManuallyEdited]);

  const addProduct = (product) => {
    if (!product.isService && product.currentStock <= 0) {
      showToast(`${product.name} is out of stock.`, 'error');
      return;
    }
    setRows((prev) => {
      const idx = prev.findIndex((x) => x.productId === product._id);
      if (idx !== -1) {
        const next = [...prev];
        const maxQty = product.isService ? 999 : product.currentStock;
        if (next[idx].qty + 1 > maxQty) {
          showToast(`Only ${maxQty} units available in stock.`, 'error');
          return prev;
        }
        next[idx] = { ...next[idx], qty: next[idx].qty + 1 };
        return next;
      }
      return [
        ...prev,
        {
          productId: product._id,
          name: product.name,
          brand: product.brand,
          tyreSize: product.tyreSize,
          imageUrl: product.imageUrl || '',
          isService: product.isService,
          stock: product.currentStock,
          cost: product.purchaseCost || 0,
          qty: 1,
          unitPrice: product.sellingPrice,
          discount: 0,
          gstRate: product.gstRate ?? 28,
        },
      ];
    });
    setProdQuery('');
    setShowDropdown(false);
  };

  const selectWalkIn = () => {
    setCustomerId('');
    setCustomerName('Walk-in Cash Customer');
    setCustomerQuery('Walk-in Cash Customer');
    setCustomerMobile('');
    setCustomerState('');
    setShowCustDrop(false);
  };

  const clearBill = () => {
    setRows([]);
    setNotes('');
    setVehicleRegNo('');
    setPaymentMethod('Cash');
    setPaidAmount(0);
    setPaidManuallyEdited(false);
    selectWalkIn();
  };

  const selectCustomer = (c) => {
    setCustomerId(c._id);
    setCustomerName(c.name);
    setCustomerQuery(c.name);
    setCustomerMobile(c.mobile);
    setCustomerState(c.state || '');
    if (c.vehicles?.length > 0 && !vehicleRegNo) {
      setVehicleRegNo(c.vehicles[0].regNo || '');
    }
    setShowCustDrop(false);
  };

  const handleQuickCustomerSave = async (e) => {
    e.preventDefault();
    try {
      const res = await api.post('/customers', quickCust);
      const created = res.customer;
      setCustomers((prev) => [created, ...prev]);
      selectCustomer(created);
      setQuickCust({ name: '', mobile: '', type: 'Retail', state: '', gstin: '' });
      setQuickCustOpen(false);
      showToast(`Customer "${created.name}" added.`, 'success');
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleQuickProductSave = async (e) => {
    e.preventDefault();
    try {
      const res = await api.post('/products', {
        ...quickProd,
        gstRate: Number(quickProd.gstRate),
        purchaseCost: Number(quickProd.purchaseCost || 0),
        sellingPrice: Number(quickProd.sellingPrice || 0),
        openingStock: quickProd.isService ? 0 : Number(quickProd.openingStock || 0),
      });
      const created = res.product;
      setProducts((prev) => [created, ...prev]);
      addProduct(created);
      setQuickProdOpen(false);
      setQuickProd({
        name: '',
        brand: '',
        tyreSize: '',
        sku: '',
        gstRate: 28,
        purchaseCost: '',
        sellingPrice: '',
        openingStock: 4,
        isService: false,
      });
      showToast(`Product "${created.name}" added to catalog & bill.`, 'success');
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleSave = async (withPrint = false) => {
    if (submittingRef.current) return;
    if (rows.length === 0) {
      showToast('Add at least one tyre or service item to bill.', 'error');
      return;
    }
    const effectivePaid = paymentMethod === 'Credit' ? 0 : Number(paidAmount || 0);
    if (paymentMethod === 'Split') {
      if (effectivePaid <= 0) {
        showToast('Split payment total must be greater than ₹0.', 'error');
        return;
      }
      if (effectivePaid > summary.grandTotal + 0.01) {
        showToast('Split payment total cannot exceed Grand Total.', 'error');
        return;
      }
    }
    const balance = Math.max(0, summary.grandTotal - effectivePaid);
    if (balance > 0.01 && !customerId) {
      showToast('Select or add a customer account for Credit / Partial balance bills.', 'error');
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    try {
      const res = await api.post('/sales', {
        date,
        customerId: customerId || null,
        customerName: customerName.trim() || 'Walk-in Cash Customer',
        customerMobile,
        customerState,
        vehicleRegNo,
        taxMode,
        paymentMethod,
        splitPayments: paymentMethod === 'Split' ? splitPayments : [],
        paidAmount: effectivePaid,
        printFormat,
        notes,
        items: rows.map((r) => ({
          productId: r.productId,
          qty: Number(r.qty),
          unitPrice: Number(r.unitPrice),
          discount: Number(r.discount || 0),
          gstRate: Number(r.gstRate),
        })),
      });

      showToast(`Invoice ${res.sale.invoiceNo} saved!`, 'success');
      if (withPrint) {
        setPrintedSale(res.sale);
      } else {
        navigate('/sales');
      }
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };
  handleSaveRef.current = handleSave;

  const balanceDue = Math.max(0, summary.grandTotal - Number(paidAmount || 0));
  const selectedCustomerObj = customers.find((c) => c._id === customerId) || null;
  const projectedOutstanding = selectedCustomerObj
    ? (selectedCustomerObj.outstandingBalance || 0) + balanceDue
    : 0;
  const creditLimitExceeded =
    Boolean(selectedCustomerObj?.creditLimit) &&
    balanceDue > 0 &&
    projectedOutstanding > selectedCustomerObj.creditLimit;

  return (
    <div className="flex flex-col gap-gutter-lg">
      <PageHeader
        title="New Sale / POS Billing"
        subtitle="F2: Focus Search • F9: Save & Print"
      />

      <SectionTabs tabs={SALES_TABS} />

      {initialLoading ? (
        <FormSkeleton sections={1} showTable />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-start">
          {/* Left POS Column: Customer + Search + Cart */}
          <div className="lg:col-span-8 flex flex-col gap-gutter-lg">
            {/* Customer + Vehicle Strip */}
            <div className="bg-surface border border-border rounded-lg p-4 flex flex-col gap-3">
              <div className="grid grid-cols-1 md:grid-cols-12 gap-gutter-md">
                {/* Searchable Customer Combobox */}
                <div className="flex flex-col gap-1 md:col-span-6 relative">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-label text-label-sm text-on-surface-muted">Customer Account</span>
                    <div className="flex items-center gap-2.5">
                      {customerId && (
                        <button
                          type="button"
                          onClick={selectWalkIn}
                          className="text-body-sm text-on-surface-muted hover:text-on-surface hover:underline cursor-pointer"
                        >
                          Walk-in
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setQuickCustOpen(true)}
                        className="font-label text-label-sm text-primary hover:underline cursor-pointer"
                      >
                        + New Customer
                      </button>
                    </div>
                  </div>
                  <input
                    type="search"
                    value={customerQuery}
                    onFocus={() => setShowCustDrop(true)}
                    onBlur={() => setTimeout(() => setShowCustDrop(false), 180)}
                    onChange={(e) => {
                      const val = e.target.value;
                      setCustomerQuery(val);
                      if (customerId) {
                        setCustomerId('');
                        setCustomerState('');
                      }
                      setCustomerName(val.trim() ? val : 'Walk-in Cash Customer');
                      setShowCustDrop(true);
                    }}
                    placeholder="Search customer by name, mobile, vehicle..."
                    className="px-3 py-2 bg-surface border border-border rounded text-body-md focus:outline-none focus:border-brand-purple"
                  />
                  {showCustDrop && (
                    <div className="absolute top-full left-0 right-0 mt-1 bg-surface border border-border rounded-md z-30 divide-y divide-border shadow-lg max-h-56 overflow-y-auto">
                      <button
                        type="button"
                        onMouseDown={selectWalkIn}
                        className="w-full px-3 py-2 text-left hover:bg-lavender-tint font-medium text-body-sm cursor-pointer"
                      >
                        Walk-in Cash Customer
                      </button>
                      {matchingCustomers.map((c) => (
                        <button
                          key={c._id}
                          type="button"
                          onMouseDown={() => selectCustomer(c)}
                          className="w-full px-3 py-2 text-left hover:bg-lavender-tint flex items-center justify-between text-body-sm cursor-pointer"
                        >
                          <span>
                            <strong>{c.name}</strong> ({c.type})
                          </span>
                          <span className="font-mono text-mono-sm text-on-surface-muted">{c.mobile}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <label className="flex flex-col gap-1 md:col-span-3">
                  <span className="font-label text-label-sm text-on-surface-muted">Customer Mobile</span>
                  <input
                    type="tel"
                    value={customerMobile}
                    onChange={(e) => setCustomerMobile(e.target.value)}
                    placeholder="10-digit mobile"
                    className="px-3 py-2 bg-surface border border-border rounded font-mono text-mono-sm focus:outline-none focus:border-brand-purple"
                  />
                </label>

                <label className="flex flex-col gap-1 md:col-span-3">
                  <span className="font-label text-label-sm text-on-surface-muted">Vehicle Reg. No.</span>
                  <input
                    type="text"
                    value={vehicleRegNo}
                    onChange={(e) => setVehicleRegNo(e.target.value.toUpperCase())}
                    placeholder="KL 07 AB 1234"
                    className="px-3 py-2 bg-surface border border-border rounded font-mono text-mono-sm uppercase focus:outline-none focus:border-brand-purple"
                  />
                </label>
              </div>

              {selectedCustomerObj && (
                <div
                  className={`px-3 py-2 rounded border text-body-sm flex flex-wrap items-center justify-between gap-2 ${
                    creditLimitExceeded
                      ? 'bg-danger-bg border-danger text-on-danger-bg'
                      : 'bg-surface-subtle border-border text-on-surface-muted'
                  }`}
                >
                  <div className="flex flex-wrap items-center gap-4">
                    <span>
                      Current Due:{' '}
                      <strong className="tabular-nums text-on-surface">
                        {formatINR(selectedCustomerObj.outstandingBalance)}
                      </strong>
                    </span>
                    <span>
                      Credit Limit:{' '}
                      <strong className="tabular-nums text-on-surface">
                        {selectedCustomerObj.creditLimit > 0
                          ? formatINR(selectedCustomerObj.creditLimit)
                          : 'Unlimited'}
                      </strong>
                    </span>
                  </div>
                  {creditLimitExceeded && (
                    <span className="font-label text-label-sm">
                      Warning: Projected due ({formatINR(projectedOutstanding)}) exceeds credit limit!
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* Tyre Search + Quick Add Chips */}
            <div className="bg-surface border border-border rounded-lg p-4 flex flex-col gap-3">
              <div className="relative">
                <div className="flex flex-col gap-1">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="pos-product-search"
                      className="font-label text-label-sm text-on-surface"
                    >
                      Search Tyre or Service (F2)
                    </label>
                    {can('editStock') && (
                      <button
                        type="button"
                        onClick={() => setQuickProdOpen(true)}
                        className="font-label text-label-sm text-primary hover:underline cursor-pointer"
                      >
                        + New Tyre
                      </button>
                    )}
                  </div>
                  <div className="relative flex items-center">
                    <Icon
                      name="qr_code_scanner"
                      className="text-brand-purple text-title-md absolute left-3.5 pointer-events-none"
                    />
                    <input
                      id="pos-product-search"
                      ref={searchInputRef}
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
                      placeholder="Type tyre name, brand, size (195/65 R15), SKU or scan barcode..."
                      className="w-full pl-11 pr-3 py-2 bg-surface border border-border rounded text-body-md focus:outline-none focus:border-brand-purple"
                    />
                  </div>
                </div>

                {showDropdown && (
                  <div className="absolute left-0 right-0 mt-1 bg-surface border border-border rounded-md z-30 divide-y divide-border shadow-lg max-h-64 overflow-y-auto">
                    {matchingProducts.length === 0 ? (
                      <div className="p-3 text-body-sm text-on-surface-muted flex items-center justify-between">
                        <span>No matching tyres in catalog.</span>
                        {can('editStock') && (
                          <button
                            type="button"
                            onMouseDown={() => setQuickProdOpen(true)}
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
                          className="w-full px-3 py-2 text-left hover:bg-lavender-tint flex items-center justify-between gap-3 text-body-md cursor-pointer"
                        >
                          <span className="flex items-center gap-2.5 min-w-0">
                            {p.imageUrl ? (
                              <img
                                src={optimizeImageUrl(p.imageUrl, { width: 96, height: 96, crop: 'fill' })}
                                alt={p.name}
                                className="w-8 h-8 rounded object-cover shrink-0 border border-border"
                              />
                            ) : (
                              <span className="w-8 h-8 rounded bg-surface-subtle border border-border flex items-center justify-center shrink-0 text-on-surface-muted">
                                <Icon name="tire_repair" className="text-body-sm" />
                              </span>
                            )}
                            <span className="truncate">
                              <strong>{p.name}</strong> •{' '}
                              <span className="font-mono text-mono-sm text-on-surface-muted">{p.tyreSize || p.sku}</span>
                            </span>
                          </span>
                          <span
                            className={`tabular-nums font-label text-label-sm shrink-0 ${
                              !p.isService && p.currentStock <= 0 ? 'text-on-danger-bg' : 'text-on-success-bg'
                            }`}
                          >
                            {p.isService ? 'Service' : `Stock: ${p.currentStock}`} • {formatINR(p.sellingPrice)}
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>

              {products.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-label text-label-sm text-on-surface-muted mr-1">Quick Add:</span>
                  {products
                    .filter((p) => p.isService || p.currentStock > 0)
                    .sort((a, b) => Number(b.isService) - Number(a.isService))
                    .slice(0, 6)
                    .map((p) => (
                      <button
                        key={p._id}
                        type="button"
                        onClick={() => addProduct(p)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-surface-subtle hover:bg-lavender-tint border border-border rounded-full text-body-sm text-on-surface cursor-pointer"
                      >
                        <Icon name="add" className="text-[14px] text-primary" />
                        <span className="font-medium">{p.name}</span>
                        {p.tyreSize && <span className="font-mono text-mono-sm text-on-surface-muted">{p.tyreSize}</span>}
                        <span className="text-primary font-label text-label-sm tabular-nums">
                          {formatINR(p.sellingPrice)}
                        </span>
                      </button>
                    ))}
                </div>
              )}
            </div>

            {/* Clean 6-Column Cart Table (+ optional Cost & Margin) */}
            <div className="bg-surface border border-border rounded-lg overflow-hidden flex flex-col">
              <div className="px-4 py-2.5 bg-surface-subtle border-b border-border flex flex-wrap items-center justify-between gap-2">
                <span className="font-title text-title-md text-on-surface">
                  Bill Items ({summary.computedRows.length})
                </span>
                {rows.length > 0 && can('viewPurchaseCost') && can('viewProfitMargins') && (
                  <button
                    type="button"
                    onClick={() => setShowCost((c) => !c)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-surface hover:bg-lavender-tint border border-border rounded font-label text-label-sm cursor-pointer"
                  >
                    <Icon name={showCost ? 'visibility_off' : 'visibility'} className="text-body-md" />
                    {showCost ? 'Hide Cost & Margin' : 'Show Cost & Margin'}
                  </button>
                )}
              </div>

              <div className="w-full overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-table-header text-on-table-header">
                    <tr>
                      <th className="px-3 py-2.5 font-label text-label-sm">Product</th>
                      <th className="px-3 py-2.5 font-label text-label-sm text-right">Qty</th>
                      {showCost && can('viewPurchaseCost') && (
                        <th className="px-3 py-2.5 font-label text-label-sm text-right">Cost (₹)</th>
                      )}
                      <th className="px-3 py-2.5 font-label text-label-sm text-right">Price (₹)</th>
                      {can('applyDiscounts') && (
                        <th className="px-3 py-2.5 font-label text-label-sm text-right">Disc (₹)</th>
                      )}
                      {showCost && can('viewPurchaseCost') && can('viewProfitMargins') && (
                        <th className="px-3 py-2.5 font-label text-label-sm text-right">Margin</th>
                      )}
                      <th className="px-3 py-2.5 font-label text-label-sm text-right">Total (₹)</th>
                      <th className="px-3 py-2.5 font-label text-label-sm text-center">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border bg-surface text-body-md">
                    {summary.computedRows.length === 0 ? (
                      <tr>
                        <td
                          colSpan={
                            5 +
                            (can('applyDiscounts') ? 1 : 0) +
                            (showCost && can('viewPurchaseCost') ? 1 : 0) +
                            (showCost && can('viewPurchaseCost') && can('viewProfitMargins') ? 1 : 0)
                          }
                          className="px-4 py-10 text-center text-on-surface-muted"
                        >
                          Search above or click any Quick Add item to start billing.
                        </td>
                      </tr>
                    ) : (
                      summary.computedRows.map((r, idx) => (
                        <tr key={r.productId}>
                          <td className="px-3 py-2.5">
                            <div className="flex items-center gap-2.5">
                              {r.imageUrl ? (
                                <img
                                  src={optimizeImageUrl(r.imageUrl, { width: 96, height: 96, crop: 'fill' })}
                                  alt={r.name}
                                  className="w-8 h-8 rounded object-cover shrink-0 border border-border"
                                />
                              ) : (
                                <div className="w-8 h-8 rounded bg-surface-subtle border border-border flex items-center justify-center shrink-0 text-on-surface-muted">
                                  <Icon name="tire_repair" className="text-body-sm" />
                                </div>
                              )}
                              <div>
                                <div className="font-medium text-on-surface">
                                  {r.name} <span className="text-body-sm text-on-surface-muted">({r.brand})</span>
                                </div>
                                <div className="flex flex-wrap items-center gap-2 text-body-sm text-on-surface-muted mt-0.5">
                                  {r.tyreSize && <span className="font-mono text-mono-sm">{r.tyreSize}</span>}
                                  <span>• {r.isService ? 'Service' : `Stock: ${r.stock}`}</span>
                                  <span>• GST {r.gstRate}%</span>
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-right">
                            <div className="inline-flex items-center border border-border rounded overflow-hidden">
                              <button
                                type="button"
                                onClick={() =>
                                  setRows((prev) =>
                                    prev.map((x, i) => (i === idx ? { ...x, qty: Math.max(1, x.qty - 1) } : x))
                                  )
                                }
                                aria-label="Decrease qty"
                                className="w-6 h-7 bg-surface-subtle hover:bg-lavender-tint text-on-surface font-bold cursor-pointer"
                              >
                                -
                              </button>
                              <input
                                type="number"
                                min={1}
                                max={r.isService ? 999 : r.stock}
                                value={r.qty}
                                onChange={(e) => {
                                  const maxQty = r.isService ? 999 : r.stock;
                                  const v = Math.min(maxQty, Math.max(1, Number(e.target.value || 1)));
                                  setRows((prev) => prev.map((x, i) => (i === idx ? { ...x, qty: v } : x)));
                                }}
                                className="w-12 px-1 py-1 text-center tabular-nums focus:outline-none"
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  setRows((prev) =>
                                    prev.map((x, i) => {
                                      if (i !== idx) return x;
                                      const maxQty = x.isService ? 999 : x.stock;
                                      return { ...x, qty: Math.min(maxQty, x.qty + 1) };
                                    })
                                  )
                                }
                                aria-label="Increase qty"
                                className="w-6 h-7 bg-surface-subtle hover:bg-lavender-tint text-on-surface font-bold cursor-pointer"
                              >
                                +
                              </button>
                            </div>
                          </td>
                          {showCost && can('viewPurchaseCost') && (
                            <td className="px-3 py-2.5 text-right tabular-nums text-on-surface-muted">
                              {formatINR(r.cost, 2)}
                            </td>
                          )}
                          <td className="px-3 py-2.5 text-right">
                            <input
                              type="number"
                              min={0}
                              value={r.unitPrice}
                              onChange={(e) => {
                                const v = Number(e.target.value || 0);
                                setRows((prev) => prev.map((x, i) => (i === idx ? { ...x, unitPrice: v } : x)));
                              }}
                              className="w-24 px-2 py-1 text-right border border-border rounded tabular-nums"
                            />
                          </td>
                          {can('applyDiscounts') && (
                            <td className="px-3 py-2.5 text-right">
                              <input
                                type="number"
                                min={0}
                                value={r.discount}
                                onChange={(e) => {
                                  const v = Number(e.target.value || 0);
                                  setRows((prev) => prev.map((x, i) => (i === idx ? { ...x, discount: v } : x)));
                                }}
                                className="w-20 px-2 py-1 text-right border border-border rounded tabular-nums"
                              />
                            </td>
                          )}
                          {showCost && can('viewPurchaseCost') && can('viewProfitMargins') && (
                            <td className="px-3 py-2.5 text-right tabular-nums text-body-sm">
                              <span
                                className={
                                  r.lineMargin >= 0 ? 'text-on-success-bg font-semibold' : 'text-on-danger-bg font-bold'
                                }
                              >
                                {formatINR(r.lineMargin, 2)} ({r.lineMarginPct.toFixed(1)}%)
                              </span>
                            </td>
                          )}
                          <td className="px-3 py-2.5 text-right tabular-nums font-semibold">
                            {formatINR(r.lineTotal, 2)}
                          </td>
                          <td className="px-3 py-2.5 text-center">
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

              {showCost && can('viewPurchaseCost') && can('viewProfitMargins') && rows.length > 0 && (
                <div className="px-4 py-2.5 bg-lavender-tint/50 border-t border-border flex flex-wrap items-center justify-between gap-3 text-body-sm">
                  <div className="flex flex-wrap items-center gap-4">
                    <span>
                      Taxable: <strong className="tabular-nums">{formatINR(summary.taxableTotal, 2)}</strong>
                    </span>
                    <span>
                      Cost (Excl. GST): <strong className="tabular-nums">{formatINR(summary.totalCost, 2)}</strong>
                    </span>
                  </div>
                  <div
                    className={
                      summary.totalMargin >= 0 ? 'text-on-success-bg font-semibold' : 'text-on-danger-bg font-bold'
                    }
                  >
                    Est. Margin: {formatINR(summary.totalMargin, 2)} ({summary.totalMarginPct.toFixed(1)}%)
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Right POS Column: Sticky Checkout Summary Card */}
          <div className="lg:col-span-4 lg:sticky lg:top-4 bg-surface border border-border rounded-lg p-4 flex flex-col gap-3.5">
            <div className="flex items-center justify-between pb-2 border-b border-border">
              <h2 className="font-title text-title-md text-on-surface">Checkout Summary</h2>
              <button
                type="button"
                onClick={() => setShowMoreOptions((o) => !o)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-border bg-surface-subtle hover:bg-lavender-tint font-label text-label-sm text-on-surface cursor-pointer"
              >
                <Icon name="tune" className="text-body-sm" />
                More Options
                <Icon name={showMoreOptions ? 'expand_less' : 'expand_more'} className="text-body-sm" />
              </button>
            </div>

            {showMoreOptions && (
              <div className="bg-surface-subtle border border-border rounded-md p-3 flex flex-col gap-2.5">
                <div className="grid grid-cols-2 gap-2">
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-label-sm text-on-surface-muted">Invoice Date</span>
                    <input
                      type="date"
                      value={date}
                      onChange={(e) => setDate(e.target.value)}
                      className="px-2.5 py-1.5 bg-surface border border-border rounded font-mono text-mono-sm"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-label-sm text-on-surface-muted">Print Format</span>
                    <select
                      value={printFormat}
                      onChange={(e) => setPrintFormat(e.target.value)}
                      className="px-2.5 py-1.5 bg-surface border border-border rounded text-body-sm"
                    >
                      <option>80mm Thermal Receipt</option>
                      <option>58mm Compact Thermal</option>
                      <option>A4 GST Tax Invoice</option>
                    </select>
                  </label>
                </div>

                <div className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-on-surface-muted">Tax Mode</span>
                  <div className="grid grid-cols-2 bg-surface border border-border rounded p-0.5">
                    <button
                      type="button"
                      onClick={() => setTaxMode('INCLUSIVE')}
                      className={`px-2 py-1 rounded font-label text-label-sm cursor-pointer ${
                        taxMode === 'INCLUSIVE' ? 'bg-lavender-tint text-on-lavender-tint' : 'text-on-surface-muted'
                      }`}
                    >
                      GST Inclusive
                    </button>
                    <button
                      type="button"
                      onClick={() => setTaxMode('EXCLUSIVE')}
                      className={`px-2 py-1 rounded font-label text-label-sm cursor-pointer ${
                        taxMode === 'EXCLUSIVE' ? 'bg-lavender-tint text-on-lavender-tint' : 'text-on-surface-muted'
                      }`}
                    >
                      GST Exclusive
                    </button>
                  </div>
                </div>

                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-on-surface-muted">Notes / Warranty Ref</span>
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Optional warranty or odometer note"
                    className="px-2.5 py-1.5 bg-surface border border-border rounded text-body-sm"
                  />
                </label>
              </div>
            )}

            {/* Totals Breakdown */}
            <div className="flex flex-col gap-1.5 text-body-md">
              <div className="flex justify-between">
                <span className="text-on-surface-muted">Subtotal</span>
                <span className="tabular-nums font-medium">{formatINR(summary.subtotal, 2)}</span>
              </div>
              {summary.totalDiscount > 0 && (
                <div className="flex justify-between">
                  <span className="text-on-surface-muted">Discount</span>
                  <span className="tabular-nums text-on-danger-bg">- {formatINR(summary.totalDiscount, 2)}</span>
                </div>
              )}
              <div className="flex justify-between text-body-sm text-on-surface-muted">
                <span>Taxable (Excl. GST)</span>
                <span className="tabular-nums">{formatINR(summary.taxableTotal, 2)}</span>
              </div>
              {isInterState ? (
                <div className="flex justify-between text-body-sm text-on-surface-muted">
                  <span>IGST</span>
                  <span className="tabular-nums">{formatINR(summary.igst, 2)}</span>
                </div>
              ) : (
                <div className="flex justify-between text-body-sm text-on-surface-muted">
                  <span>CGST + SGST</span>
                  <span className="tabular-nums">{formatINR(summary.cgst + summary.sgst, 2)}</span>
                </div>
              )}
              <div className="border-t border-border pt-2 mt-1 flex justify-between items-center">
                <span className="font-headline text-title-md text-on-surface">Grand Total</span>
                <span className="font-headline text-headline-lg text-primary tabular-nums">
                  {formatINR(summary.grandTotal, 2)}
                </span>
              </div>
            </div>

            {/* Payment Method Pills */}
            <div className="flex flex-col gap-1.5 pt-2 border-t border-border">
              <span className="font-label text-label-sm text-on-surface">Payment Method</span>
              <div className="grid grid-cols-3 gap-1.5">
                {['Cash', 'UPI', 'Card', 'Bank Transfer', 'Credit', 'Split'].map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => {
                      setPaymentMethod(m);
                      setPaidManuallyEdited(false);
                    }}
                    className={`px-2 py-1.5 rounded border font-label text-label-sm text-center truncate cursor-pointer ${
                      paymentMethod === m
                        ? 'border-brand-purple bg-lavender-tint text-on-lavender-tint'
                        : 'border-border bg-surface hover:bg-surface-subtle text-on-surface'
                    }`}
                  >
                    {m === 'Bank Transfer' ? 'Bank' : m}
                  </button>
                ))}
              </div>
            </div>

            {/* Split Breakdown */}
            {paymentMethod === 'Split' && (
              <div className="bg-surface-subtle border border-border rounded-md p-2.5 flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <span className="font-label text-label-sm text-on-surface">Split Breakdown</span>
                  <button
                    type="button"
                    onClick={() => {
                      const firstAmt = Number(splitPayments[0]?.amount || 0);
                      const rem = Math.max(0, Math.round((summary.grandTotal - firstAmt) * 100) / 100);
                      setSplitPayments((prev) => prev.map((x, idx) => (idx === 1 ? { ...x, amount: rem } : x)));
                    }}
                    className="font-label text-label-sm text-primary hover:underline cursor-pointer"
                  >
                    Fill 2nd
                  </button>
                </div>
                {splitPayments.map((sp, i) => (
                  <div key={i} className="grid grid-cols-3 gap-1.5">
                    <select
                      value={sp.method}
                      onChange={(e) =>
                        setSplitPayments((prev) =>
                          prev.map((x, idx) => (idx === i ? { ...x, method: e.target.value } : x))
                        )
                      }
                      className="px-1.5 py-1 bg-surface border border-border rounded text-body-sm"
                    >
                      <option value="Cash">Cash</option>
                      <option value="UPI">UPI</option>
                      <option value="Card">Card</option>
                      <option value="Bank Transfer">Bank</option>
                    </select>
                    <input
                      type="number"
                      min={0}
                      value={sp.amount}
                      onChange={(e) =>
                        setSplitPayments((prev) =>
                          prev.map((x, idx) => (idx === i ? { ...x, amount: Number(e.target.value || 0) } : x))
                        )
                      }
                      placeholder="Amt"
                      className="px-2 py-1 bg-surface border border-border rounded text-right tabular-nums text-body-sm"
                    />
                    <input
                      type="text"
                      value={sp.reference}
                      onChange={(e) =>
                        setSplitPayments((prev) =>
                          prev.map((x, idx) => (idx === i ? { ...x, reference: e.target.value } : x))
                        )
                      }
                      placeholder="Ref"
                      className="px-2 py-1 bg-surface border border-border rounded text-body-sm"
                    />
                  </div>
                ))}
              </div>
            )}

            {/* Paid & Due */}
            <div className="grid grid-cols-2 gap-2 pt-1">
              <div className="flex flex-col gap-1">
                <div className="flex items-center justify-between">
                  <span className="font-label text-label-sm text-on-surface-muted">Paid (₹)</span>
                  {paymentMethod !== 'Split' && paymentMethod !== 'Credit' && summary.grandTotal > 0 && (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setPaidManuallyEdited(false);
                          setPaidAmount(Math.round(summary.grandTotal * 100) / 100);
                        }}
                        className="text-[11px] font-label text-primary hover:underline cursor-pointer"
                      >
                        Full
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setPaidManuallyEdited(true);
                          setPaidAmount(0);
                        }}
                        className="text-[11px] font-label text-on-surface-muted hover:underline cursor-pointer"
                      >
                        ₹0
                      </button>
                    </div>
                  )}
                </div>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={paymentMethod === 'Credit' ? 0 : paidAmount}
                  disabled={paymentMethod === 'Split' || paymentMethod === 'Credit'}
                  onChange={(e) => {
                    setPaidManuallyEdited(true);
                    setPaidAmount(e.target.value);
                  }}
                  className="px-2.5 py-1.5 bg-surface border border-border rounded text-right font-label text-label-lg tabular-nums disabled:bg-surface-subtle"
                />
              </div>
              <div className="flex flex-col gap-1 justify-end text-right">
                <span className="font-label text-label-sm text-on-surface-muted">Balance Due</span>
                <span
                  className={`font-headline text-title-md tabular-nums py-1 ${
                    balanceDue > 0 ? 'text-on-danger-bg' : 'text-on-success-bg'
                  }`}
                >
                  {formatINR(balanceDue, 2)}
                </span>
              </div>
            </div>

            {balanceDue > 0.01 && !customerId && (
              <div className="px-2.5 py-2 rounded bg-warning-bg text-on-warning-bg text-body-sm flex items-center justify-between gap-2">
                <span>Credit balance requires a saved customer.</span>
                <button
                  type="button"
                  onClick={() => setQuickCustOpen(true)}
                  className="font-label text-label-sm underline shrink-0 cursor-pointer"
                >
                  + Add
                </button>
              </div>
            )}

            {/* Save Actions */}
            <div className="flex flex-col gap-2 pt-2 border-t border-border">
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleSave(true)}
                className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 bg-primary hover:bg-primary-hover text-on-primary rounded font-label text-label-lg cursor-pointer disabled:opacity-60"
              >
                <Icon name="print" />
                {submitting ? 'Saving...' : 'Save & Print (F9)'}
              </button>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => handleSave(false)}
                  className="px-3 py-2 bg-lavender-tint hover:bg-border text-on-lavender-tint border border-border rounded font-label text-label-lg cursor-pointer disabled:opacity-60"
                >
                  Save Bill
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={clearBill}
                  className="px-3 py-2 bg-surface hover:bg-surface-subtle border border-border rounded font-label text-label-lg text-center cursor-pointer disabled:opacity-60"
                >
                  Clear Bill
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Quick Add Customer Modal */}
      <Modal open={quickCustOpen} title="Quick Add Customer" onClose={() => setQuickCustOpen(false)}>
        <form onSubmit={handleQuickCustomerSave} className="flex flex-col gap-3">
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm">Customer Name *</span>
            <input
              required
              value={quickCust.name}
              onChange={(e) => setQuickCust((c) => ({ ...c, name: e.target.value }))}
              className="px-3 py-2 border border-border rounded text-body-md"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm">Mobile Number *</span>
            <input
              required
              value={quickCust.mobile}
              onChange={(e) => setQuickCust((c) => ({ ...c, mobile: e.target.value }))}
              className="px-3 py-2 border border-border rounded font-mono text-mono-sm"
            />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm">Type</span>
              <select
                value={quickCust.type}
                onChange={(e) => setQuickCust((c) => ({ ...c, type: e.target.value }))}
                className="px-3 py-2 border border-border rounded text-body-md"
              >
                <option value="Retail">Retail</option>
                <option value="Fleet">Fleet</option>
                <option value="Garage">Garage</option>
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm">State</span>
              <input
                value={quickCust.state}
                onChange={(e) => setQuickCust((c) => ({ ...c, state: e.target.value }))}
                className="px-3 py-2 border border-border rounded text-body-md"
              />
            </label>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setQuickCustOpen(false)} className="px-3 py-2 border border-border rounded cursor-pointer">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 bg-primary text-on-primary rounded font-label text-label-sm cursor-pointer">
              Save Customer
            </button>
          </div>
        </form>
      </Modal>

      {/* Quick Add Tyre Modal */}
      <Modal open={quickProdOpen} title="Quick Add Tyre / Service" onClose={() => setQuickProdOpen(false)}>
        <form onSubmit={handleQuickProductSave} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="flex flex-col gap-1 sm:col-span-2">
            <span className="font-label text-label-sm">Product Name *</span>
            <input
              required
              value={quickProd.name}
              onChange={(e) => setQuickProd((p) => ({ ...p, name: e.target.value }))}
              placeholder="e.g. MRF ZVTV 195/65 R15"
              className="px-3 py-2 border border-border rounded"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm">Brand *</span>
            <input
              required
              value={quickProd.brand}
              onChange={(e) => setQuickProd((p) => ({ ...p, brand: e.target.value }))}
              placeholder="MRF / Apollo / Service"
              className="px-3 py-2 border border-border rounded"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm">Tyre Size</span>
            <input
              value={quickProd.tyreSize}
              onChange={(e) => setQuickProd((p) => ({ ...p, tyreSize: e.target.value }))}
              placeholder="195/65 R15"
              className="px-3 py-2 border border-border rounded font-mono text-mono-sm"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm">SKU *</span>
            <input
              required
              value={quickProd.sku}
              onChange={(e) => setQuickProd((p) => ({ ...p, sku: e.target.value.toUpperCase() }))}
              placeholder="MRF-1956515"
              className="px-3 py-2 border border-border rounded font-mono text-mono-sm uppercase"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm">GST Rate %</span>
            <select
              value={quickProd.gstRate}
              onChange={(e) => setQuickProd((p) => ({ ...p, gstRate: e.target.value }))}
              className="px-3 py-2 border border-border rounded"
            >
              <option value={28}>28%</option>
              <option value={18}>18%</option>
              <option value={12}>12%</option>
              <option value={0}>0%</option>
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm">Purchase Cost Excl. GST (₹)</span>
            <input
              type="number"
              min={0}
              value={quickProd.purchaseCost}
              onChange={(e) => setQuickProd((p) => ({ ...p, purchaseCost: e.target.value }))}
              className="px-3 py-2 border border-border rounded tabular-nums"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm">Selling Price Incl. GST (₹) *</span>
            <input
              required
              type="number"
              min={0}
              value={quickProd.sellingPrice}
              onChange={(e) => setQuickProd((p) => ({ ...p, sellingPrice: e.target.value }))}
              className="px-3 py-2 border border-border rounded tabular-nums"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm">Opening Stock</span>
            <input
              type="number"
              min={0}
              disabled={quickProd.isService}
              value={quickProd.openingStock}
              onChange={(e) => setQuickProd((p) => ({ ...p, openingStock: e.target.value }))}
              className="px-3 py-2 border border-border rounded tabular-nums"
            />
          </label>
          <label className="flex items-center gap-2 text-body-sm pt-5">
            <input
              type="checkbox"
              checked={quickProd.isService}
              onChange={(e) => setQuickProd((p) => ({ ...p, isService: e.target.checked }))}
            />
            Service item (no stock)
          </label>
          <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setQuickProdOpen(false)} className="px-3 py-2 border border-border rounded cursor-pointer">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 bg-primary text-on-primary rounded font-label text-label-sm cursor-pointer">
              Save &amp; Add to Bill
            </button>
          </div>
        </form>
      </Modal>

      <InvoicePrintModal
        sale={printedSale}
        profile={profile}
        onClose={() => {
          setPrintedSale(null);
          navigate('/sales');
        }}
      />
    </div>
  );
}
