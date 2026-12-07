import { useEffect, useState } from 'react';
import { useApp, useHostStyles } from '@modelcontextprotocol/ext-apps/react';

function formatINR(num) {
  const n = Number(num || 0);
  return `₹${n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export default function App() {
  const [state, setState] = useState(null);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [tab, setTab] = useState('summary');
  const [lookupKind, setLookupKind] = useState('products');
  const [lookupQuery, setLookupQuery] = useState('');

  // Sign in inputs
  const [mobile, setMobile] = useState('');
  const [password, setPassword] = useState('');

  // Quick action forms
  const [actionMode, setActionMode] = useState('bill');
  const [billProductId, setBillProductId] = useState('');
  const [billCustomerId, setBillCustomerId] = useState('');
  const [billQty, setBillQty] = useState(1);
  const [billPayMethod, setBillPayMethod] = useState('Cash');
  const [billDiscount, setBillDiscount] = useState(0);

  const [payCustomerId, setPayCustomerId] = useState('');
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState('UPI');

  const [adjProductId, setAdjProductId] = useState('');
  const [adjMode, setAdjMode] = useState('ADD');
  const [adjQty, setAdjQty] = useState(1);
  const [adjReason, setAdjReason] = useState('Physical stock audit');

  const applyToolResult = (result) => {
    const sc = result?.structuredContent;
    if (!sc) return;
    setState(sc);
    if (sc.view === 'lookup') setTab('lookup');
    if (sc.products?.length && !billProductId) setBillProductId(sc.products[0]._id);
    if (sc.products?.length && !adjProductId) {
      const firstPhys = sc.products.find((p) => !p.isService);
      if (firstPhys) setAdjProductId(firstPhys._id);
    }
    const firstDue = (sc.customers || []).find((c) => c.currentBalance > 0);
    if (firstDue && !payCustomerId) {
      setPayCustomerId(firstDue._id);
      setPayAmount(String(firstDue.currentBalance));
    }
  };

  const { app, isConnected, error } = useApp({
    appInfo: { name: 'TyreFlow Quick Panel', version: '1.0.0' },
    capabilities: {},
    onAppCreated: (createdApp) => {
      createdApp.ontoolresult = (result) => {
        setErrorMsg('');
        applyToolResult(result);
      };
      createdApp.onerror = (err) => {
        setErrorMsg(err?.message || 'Communication error with MCP host');
      };
    },
  });

  useHostStyles(app, app?.getHostContext());

  const runAppTool = async (name, args = {}) => {
    if (!app) return;
    setBusy(true);
    setErrorMsg('');
    try {
      const res = await app.callServerTool({ name, arguments: args });
      if (res?.isError) {
        const txt = res.content?.map((c) => c.text).filter(Boolean).join(' ') || 'Action failed';
        setErrorMsg(txt);
      } else {
        applyToolResult(res);
      }
    } catch (err) {
      setErrorMsg(err?.message || 'Failed to reach TyreFlow MCP server');
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (isConnected && app && !state) {
      runAppTool('app_get_state');
    }
  }, [isConnected, app]);

  if (error) {
    return (
      <div className="wrap">
        <div className="banner-err">Failed to connect to Antigravity host: {error.message}</div>
      </div>
    );
  }

  if (!isConnected || !state) {
    return (
      <div className="wrap">
        <div className="card">Connecting to TyreFlow Quick Panel...</div>
      </div>
    );
  }

  const perms = state.user?.permissions || {};
  const can = (k) => state.user?.role === 'Owner' || Boolean(perms[k]);

  const handleLogin = (e) => {
    e.preventDefault();
    runAppTool('app_login', { mobile: mobile.trim(), password });
  };

  const handleLookup = (e) => {
    e.preventDefault();
    const toolName =
      lookupKind === 'products'
        ? 'lookup_tyre_stock'
        : lookupKind === 'customers'
          ? 'lookup_customer_dues'
          : 'lookup_invoice';
    runAppTool(toolName, { query: lookupQuery.trim() });
  };

  const handleStageAction = (e) => {
    e.preventDefault();
    if (actionMode === 'bill') {
      runAppTool('app_stage_bill', {
        productId: billProductId,
        qty: Number(billQty),
        customerId: billCustomerId || undefined,
        paymentMethod: billPayMethod,
        discount: can('applyDiscounts') ? Number(billDiscount || 0) : 0,
      });
    } else if (actionMode === 'payment') {
      runAppTool('app_stage_payment', {
        customerId: payCustomerId,
        amount: Number(payAmount),
        method: payMethod,
      });
    } else if (actionMode === 'stock') {
      runAppTool('app_stage_stock_adjust', {
        productId: adjProductId,
        mode: adjMode,
        qty: Number(adjQty),
        reason: adjReason.trim() || 'Physical stock audit',
      });
    }
  };

  const handleConfirmDraft = () => {
    const d = state.draft;
    if (!d) return;
    if (d.type === 'bill') runAppTool('app_post_bill', { draftId: d.draftId });
    else if (d.type === 'payment') runAppTool('app_post_payment', { draftId: d.draftId });
    else if (d.type === 'stock_adjust') runAppTool('app_post_stock_adjust', { draftId: d.draftId });
  };

  return (
    <div className="wrap">
      <div className="card row-between">
        <div>
          <div style={{ fontWeight: 700, fontSize: 16 }}>TyreFlow Quick Panel</div>
          <div className="muted">
            {state.authenticated
              ? `Signed in: ${state.user.name} (${state.user.role})`
              : `API: ${state.apiUrl}`}
          </div>
        </div>
        {state.authenticated && (
          <div className="row-gap">
            <button type="button" className="btn" disabled={busy} onClick={() => runAppTool('app_get_state')}>
              Refresh
            </button>
            <button type="button" className="btn" disabled={busy} onClick={() => runAppTool('app_logout')}>
              Sign Out
            </button>
          </div>
        )}
      </div>

      {errorMsg && <div className="banner-err">{errorMsg}</div>}
      {state.message && !errorMsg && <div className="banner-ok">{state.message}</div>}

      {!state.authenticated ? (
        <form onSubmit={handleLogin} className="card list">
          <div style={{ fontWeight: 700 }}>Staff Sign In</div>
          <div className="muted">
            Uses your TyreFlow account so you only see screens and numbers permitted for your role.
          </div>
          <div className="field">
            <label>Mobile Number</label>
            <input
              type="text"
              value={mobile}
              onChange={(e) => setMobile(e.target.value)}
              placeholder="e.g. 9876543210"
              required
            />
          </div>
          <div className="field">
            <label>Password</label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter password"
              required
            />
          </div>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? 'Signing in...' : 'Sign In to TyreFlow'}
          </button>
        </form>
      ) : (
        <>
          {state.draft && (
            <div className="confirm-card">
              <div className="row-between">
                <strong style={{ fontSize: 15 }}>{state.draft.title}</strong>
                <span className="badge">Approval Required</span>
              </div>
              <div className="list" style={{ gap: 5 }}>
                {state.draft.summaryLines.map((line) => (
                  <div key={line.label} className="row-between" style={{ fontSize: 13 }}>
                    <span className="muted">{line.label}</span>
                    <strong style={line.highlight ? { fontSize: 15 } : undefined}>{line.value}</strong>
                  </div>
                ))}
              </div>
              <div className="row-gap">
                <button type="button" className="btn btn-success" disabled={busy} onClick={handleConfirmDraft}>
                  {busy ? 'Posting...' : 'Confirm & Post'}
                </button>
                <button
                  type="button"
                  className="btn"
                  disabled={busy}
                  onClick={() => runAppTool('app_cancel_draft', { draftId: state.draft.draftId })}
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          <div className="tabs">
            <button
              type="button"
              className={`tab-btn ${tab === 'summary' ? 'active' : ''}`}
              onClick={() => setTab('summary')}
            >
              Today
            </button>
            <button
              type="button"
              className={`tab-btn ${tab === 'lookup' ? 'active' : ''}`}
              onClick={() => setTab('lookup')}
            >
              Quick Lookup
            </button>
            <button
              type="button"
              className={`tab-btn ${tab === 'action' ? 'active' : ''}`}
              onClick={() => setTab('action')}
            >
              Quick Action
            </button>
          </div>

          {tab === 'summary' && (
            <div className="list">
              <div className="grid-2">
                <div className="card">
                  <div className="muted">Today’s Sales</div>
                  <div className="kpi-val">{formatINR(state.kpis?.salesAmount || 0)}</div>
                  <div className="muted">{state.kpis?.salesCount || 0} bills today</div>
                </div>
                <div className="card">
                  <div className="muted">Customer Dues</div>
                  <div className="kpi-val">{formatINR(state.kpis?.customerOutstanding || 0)}</div>
                  <div className="muted">{state.kpis?.customerDueInvoices || 0} open bills</div>
                </div>
                {can('viewProfitMargins') && state.kpis?.netProfit !== null && (
                  <div className="card">
                    <div className="muted">Today’s Net Profit</div>
                    <div className="kpi-val">{formatINR(state.kpis?.netProfit)}</div>
                  </div>
                )}
                {(can('viewPurchaseCost') || can('viewProfitMargins')) && state.kpis?.cashInHand !== null && (
                  <div className="card">
                    <div className="muted">Cash &amp; Bank</div>
                    <div className="kpi-val">
                      {formatINR((state.kpis?.cashInHand || 0) + (state.kpis?.bankBalance || 0))}
                    </div>
                  </div>
                )}
              </div>

              <div className="card list">
                <strong>Recent Bills</strong>
                {(state.recentSales || []).length === 0 ? (
                  <div className="muted">No sales bills recorded yet.</div>
                ) : (
                  state.recentSales.slice(0, 6).map((s) => (
                    <div key={s._id} className="list-item">
                      <div>
                        <strong>{s.invoiceNo}</strong> • {s.customerName}
                        <div className="muted">
                          {s.paymentMethod} • {s.status}
                        </div>
                      </div>
                      <div style={{ textAlign: 'right' }}>
                        <strong>{formatINR(s.grandTotal)}</strong>
                        {s.balanceDue > 0 && <div className="muted">Due {formatINR(s.balanceDue)}</div>}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {tab === 'lookup' && (
            <div className="card list">
              <form onSubmit={handleLookup} className="row-gap">
                <select
                  value={lookupKind}
                  onChange={(e) => setLookupKind(e.target.value)}
                  style={{ width: 150 }}
                >
                  <option value="products">Tyre Stock</option>
                  <option value="customers">Customer Dues</option>
                  <option value="sales">Invoices</option>
                </select>
                <input
                  type="search"
                  value={lookupQuery}
                  onChange={(e) => setLookupQuery(e.target.value)}
                  placeholder="Type size (195/65 R15), customer, or invoice..."
                  style={{ flex: 1, minWidth: 160 }}
                />
                <button type="submit" className="btn btn-primary" disabled={busy}>
                  Search
                </button>
              </form>

              <div className="list">
                {(() => {
                  const activeKind = state.searchResults?.kind || lookupKind;
                  const items =
                    state.searchResults?.items ||
                    (activeKind === 'products'
                      ? state.products
                      : activeKind === 'customers'
                        ? state.customers
                        : state.recentSales) ||
                    [];

                  if (items.length === 0) {
                    return <div className="muted">No matching records found.</div>;
                  }

                  if (activeKind === 'products') {
                    return items.map((p) => (
                      <div key={p._id} className="list-item">
                        <div>
                          <strong>{p.name}</strong> {p.tyreSize ? <span className="muted">({p.tyreSize})</span> : null}
                          <div className="muted">
                            {p.brand} • Sell {formatINR(p.sellingPrice)}
                            {can('viewPurchaseCost') && p.purchaseCost !== undefined
                              ? ` • Cost ${formatINR(p.purchaseCost)}`
                              : ''}
                          </div>
                        </div>
                        <div className="row-gap">
                          <span className="badge">{p.isService ? 'Service' : `${p.currentStock} left`}</span>
                          <button
                            type="button"
                            className="btn"
                            onClick={() => {
                              setBillProductId(p._id);
                              setActionMode('bill');
                              setTab('action');
                            }}
                          >
                            Bill
                          </button>
                        </div>
                      </div>
                    ));
                  }

                  if (activeKind === 'customers') {
                    return items.map((c) => (
                      <div key={c._id} className="list-item">
                        <div>
                          <strong>{c.name}</strong>
                          <div className="muted">{c.mobile || 'No mobile'} • {c.type}</div>
                        </div>
                        <div className="row-gap">
                          <strong>Due {formatINR(c.currentBalance)}</strong>
                          {c.currentBalance > 0 && (
                            <button
                              type="button"
                              className="btn"
                              onClick={() => {
                                setPayCustomerId(c._id);
                                setPayAmount(String(c.currentBalance));
                                setActionMode('payment');
                                setTab('action');
                              }}
                            >
                              Collect
                            </button>
                          )}
                        </div>
                      </div>
                    ));
                  }

                  return items.map((s) => (
                    <div key={s._id} className="list-item">
                      <div>
                        <strong>{s.invoiceNo}</strong> • {s.customerName}
                        <div className="muted">{s.paymentMethod} • {s.status}</div>
                      </div>
                      <div style={{ textAlign: 'right' }}>
                        <strong>{formatINR(s.grandTotal)}</strong>
                        {s.balanceDue > 0 && <div className="muted">Due {formatINR(s.balanceDue)}</div>}
                      </div>
                    </div>
                  ));
                })()}
              </div>
            </div>
          )}

          {tab === 'action' && (
            <form onSubmit={handleStageAction} className="card list">
              <div className="tabs">
                <button
                  type="button"
                  className={`tab-btn ${actionMode === 'bill' ? 'active' : ''}`}
                  onClick={() => setActionMode('bill')}
                >
                  Quick Bill
                </button>
                <button
                  type="button"
                  className={`tab-btn ${actionMode === 'payment' ? 'active' : ''}`}
                  onClick={() => setActionMode('payment')}
                >
                  Collect Due
                </button>
                {can('editStock') && (
                  <button
                    type="button"
                    className={`tab-btn ${actionMode === 'stock' ? 'active' : ''}`}
                    onClick={() => setActionMode('stock')}
                  >
                    Adjust Stock
                  </button>
                )}
              </div>

              {actionMode === 'bill' && (
                <>
                  <div className="field">
                    <label>Tyre / Service</label>
                    <select value={billProductId} onChange={(e) => setBillProductId(e.target.value)} required>
                      {(state.products || []).map((p) => (
                        <option key={p._id} value={p._id}>
                          {p.name} {p.tyreSize ? `(${p.tyreSize})` : ''} — {formatINR(p.sellingPrice)} [{p.isService ? 'Service' : `${p.currentStock} left`}]
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="grid-2">
                    <div className="field">
                      <label>Qty</label>
                      <input type="number" min="1" value={billQty} onChange={(e) => setBillQty(e.target.value)} required />
                    </div>
                    <div className="field">
                      <label>Payment Mode</label>
                      <select value={billPayMethod} onChange={(e) => setBillPayMethod(e.target.value)}>
                        <option value="Cash">Cash</option>
                        <option value="UPI">UPI</option>
                        <option value="Card">Card</option>
                        <option value="Bank Transfer">Bank Transfer</option>
                        <option value="Credit">Credit (Add to Customer Due)</option>
                      </select>
                    </div>
                  </div>
                  <div className="field">
                    <label>Customer (Optional unless Credit)</label>
                    <select value={billCustomerId} onChange={(e) => setBillCustomerId(e.target.value)}>
                      <option value="">Walk-in Customer</option>
                      {(state.customers || []).map((c) => (
                        <option key={c._id} value={c._id}>
                          {c.name} ({c.mobile || 'No mobile'})
                        </option>
                      ))}
                    </select>
                  </div>
                  {can('applyDiscounts') && (
                    <div className="field">
                      <label>Discount (₹)</label>
                      <input
                        type="number"
                        min="0"
                        value={billDiscount}
                        onChange={(e) => setBillDiscount(e.target.value)}
                      />
                    </div>
                  )}
                </>
              )}

              {actionMode === 'payment' && (
                <>
                  <div className="field">
                    <label>Customer with Pending Due</label>
                    <select
                      value={payCustomerId}
                      onChange={(e) => {
                        setPayCustomerId(e.target.value);
                        const match = (state.customers || []).find((c) => c._id === e.target.value);
                        if (match) setPayAmount(String(match.currentBalance || 0));
                      }}
                      required
                    >
                      <option value="">Select customer...</option>
                      {(state.customers || [])
                        .filter((c) => c.currentBalance > 0)
                        .map((c) => (
                          <option key={c._id} value={c._id}>
                            {c.name} — Due {formatINR(c.currentBalance)}
                          </option>
                        ))}
                    </select>
                  </div>
                  <div className="grid-2">
                    <div className="field">
                      <label>Amount Received (₹)</label>
                      <input
                        type="number"
                        min="1"
                        step="0.01"
                        value={payAmount}
                        onChange={(e) => setPayAmount(e.target.value)}
                        required
                      />
                    </div>
                    <div className="field">
                      <label>Mode</label>
                      <select value={payMethod} onChange={(e) => setPayMethod(e.target.value)}>
                        <option value="UPI">UPI</option>
                        <option value="Cash">Cash</option>
                        <option value="Bank Transfer">Bank Transfer</option>
                        <option value="Card">Card</option>
                      </select>
                    </div>
                  </div>
                </>
              )}

              {actionMode === 'stock' && can('editStock') && (
                <>
                  <div className="field">
                    <label>Tyre Product</label>
                    <select value={adjProductId} onChange={(e) => setAdjProductId(e.target.value)} required>
                      {(state.products || [])
                        .filter((p) => !p.isService)
                        .map((p) => (
                          <option key={p._id} value={p._id}>
                            {p.name} ({p.tyreSize || p.sku}) — Current: {p.currentStock}
                          </option>
                        ))}
                    </select>
                  </div>
                  <div className="grid-2">
                    <div className="field">
                      <label>Change Type</label>
                      <select value={adjMode} onChange={(e) => setAdjMode(e.target.value)}>
                        <option value="ADD">Add Units (+)</option>
                        <option value="SUBTRACT">Remove Units (−)</option>
                      </select>
                    </div>
                    <div className="field">
                      <label>Quantity</label>
                      <input type="number" min="1" value={adjQty} onChange={(e) => setAdjQty(e.target.value)} required />
                    </div>
                  </div>
                  <div className="field">
                    <label>Reason</label>
                    <input
                      type="text"
                      value={adjReason}
                      onChange={(e) => setAdjReason(e.target.value)}
                      required
                    />
                  </div>
                </>
              )}

              <button type="submit" className="btn btn-primary" disabled={busy}>
                Preview &amp; Request Confirmation
              </button>
            </form>
          )}
        </>
      )}
    </div>
  );
}
