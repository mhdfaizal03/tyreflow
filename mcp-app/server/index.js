import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APP_URI = 'ui://tyreflow/app.html';
const DEFAULT_API_URL = (process.env.TYREFLOW_API_URL || 'http://localhost:5000/api/v1').replace(/\/+$/, '');

function resolveDataDir() {
  const flag = process.argv.find((a) => a.startsWith('--data_dir='));
  if (flag) return path.resolve(flag.slice('--data_dir='.length));
  if (process.env.PLUGIN_DATA) return path.resolve(process.env.PLUGIN_DATA);
  return path.resolve(__dirname, '../.data');
}

const DATA_DIR = resolveDataDir();
const SESSION_FILE = path.join(DATA_DIR, 'session.json');
const pendingDrafts = new Map();
const DRAFT_TTL_MS = 15 * 60 * 1000;

function ensureDataDir() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

function readSession() {
  try {
    if (!fs.existsSync(SESSION_FILE)) return null;
    const raw = fs.readFileSync(SESSION_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return parsed?.token ? parsed : null;
  } catch {
    return null;
  }
}

function writeSession(session) {
  ensureDataDir();
  fs.writeFileSync(SESSION_FILE, JSON.stringify(session, null, 2), { mode: 0o600 });
}

function clearSession() {
  try {
    if (fs.existsSync(SESSION_FILE)) fs.unlinkSync(SESSION_FILE);
  } catch {
    // Ignore cleanup errors
  }
}

function pruneDrafts() {
  const now = Date.now();
  for (const [id, draft] of pendingDrafts.entries()) {
    if (now - draft.createdAt > DRAFT_TTL_MS) pendingDrafts.delete(id);
  }
}

async function apiRequest(endpoint, { method = 'GET', body, tokenOverride } = {}) {
  const session = readSession();
  const token = tokenOverride ?? session?.token;
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;

  let res;
  try {
    res = await fetch(`${DEFAULT_API_URL}${endpoint}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error(
      `Cannot connect to TyreFlow API at ${DEFAULT_API_URL}. Make sure the TyreFlow server is running.`
    );
  }

  let data = {};
  try {
    data = await res.json();
  } catch {
    data = {};
  }

  if (res.status === 401 && !tokenOverride) {
    clearSession();
    throw new Error('Session expired. Please sign in again inside the TyreFlow Quick Panel.');
  }

  if (!res.ok) {
    throw new Error(data?.message || data?.error || `TyreFlow API failed (${res.status})`);
  }

  return data;
}

async function requireAuthUser() {
  const session = readSession();
  if (!session?.token) {
    return { authenticated: false, user: null };
  }
  try {
    const me = await apiRequest('/auth/me');
    const user = me.user || session.user;
    writeSession({ token: session.token, user });
    return { authenticated: true, user };
  } catch {
    return { authenticated: false, user: null };
  }
}

function formatINR(num) {
  const n = Number(num || 0);
  return `₹${n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function computeLinePreview({ product, qty, discount = 0, taxMode = 'INCLUSIVE' }) {
  const unitPrice = Number(product.sellingPrice || 0);
  const gstRate = Number(product.gstRate ?? 28);
  const gross = Math.max(0, unitPrice * qty - discount);
  if (taxMode === 'EXCLUSIVE') {
    const taxable = gross;
    const gstAmount = (taxable * gstRate) / 100;
    const lineTotal = taxable + gstAmount;
    return { unitPrice, gstRate, taxable, gstAmount, lineTotal };
  }
  const taxable = gross / (1 + gstRate / 100);
  const gstAmount = gross - taxable;
  return { unitPrice, gstRate, taxable, gstAmount, lineTotal: gross };
}

function trimProduct(p) {
  return {
    _id: p._id,
    name: p.name,
    brand: p.brand,
    tyreSize: p.tyreSize || '',
    sku: p.sku || '',
    isService: Boolean(p.isService),
    currentStock: p.currentStock ?? 0,
    minStockQty: p.minStockQty ?? 0,
    sellingPrice: p.sellingPrice ?? 0,
    gstRate: p.gstRate ?? 28,
    ...(p.purchaseCost !== undefined ? { purchaseCost: p.purchaseCost } : {}),
  };
}

function trimCustomer(c) {
  return {
    _id: c._id,
    name: c.name,
    mobile: c.mobile || '',
    type: c.type || 'Retail',
    currentBalance: c.currentBalance ?? 0,
    creditLimit: c.creditLimit ?? 0,
  };
}

function trimSale(s) {
  return {
    _id: s._id,
    invoiceNo: s.invoiceNo,
    date: s.date,
    customerName: s.customerName,
    grandTotal: s.grandTotal ?? 0,
    paidAmount: s.paidAmount ?? 0,
    balanceDue: s.balanceDue ?? 0,
    paymentMethod: s.paymentMethod,
    status: s.status,
  };
}

function buildStageBillDraft({ user, product, customer, qty, paymentMethod, discount = 0 }) {
  if (!product) throw new Error('Product not found.');
  if (!product.isService && (product.currentStock || 0) < qty) {
    throw new Error(`Only ${product.currentStock || 0} units of ${product.name} are in stock.`);
  }
  const effectiveDiscount = user?.permissions?.applyDiscounts ? Number(discount || 0) : 0;
  const calc = computeLinePreview({ product, qty, discount: effectiveDiscount, taxMode: 'INCLUSIVE' });
  const totalRounded = Math.round(calc.lineTotal);
  const paidAmount = paymentMethod === 'Credit' ? 0 : totalRounded;

  if (paymentMethod === 'Credit' && !customer) {
    throw new Error('Select a saved customer before creating a Credit bill.');
  }

  const draftId = crypto.randomUUID();
  const draft = {
    draftId,
    type: 'bill',
    ownerUserId: user._id,
    createdAt: Date.now(),
    title: 'Confirm New Customer Bill',
    summaryLines: [
      { label: 'Customer', value: customer ? `${customer.name} (${customer.mobile || 'No mobile'})` : 'Walk-in Customer' },
      { label: 'Item', value: `${product.name}${product.tyreSize ? ` • ${product.tyreSize}` : ''} × ${qty}` },
      { label: 'Payment Mode', value: paymentMethod },
      {
        label: 'Stock Change',
        value: product.isService ? 'Service item (no stock deduction)' : `${product.currentStock} -> ${product.currentStock - qty}`,
      },
      ...(effectiveDiscount > 0 ? [{ label: 'Discount', value: formatINR(effectiveDiscount) }] : []),
      { label: 'Total Amount (incl. GST)', value: formatINR(totalRounded), highlight: true },
    ],
    payload: {
      customerId: customer?._id || undefined,
      customerName: customer?.name || 'Walk-in Customer',
      taxMode: 'INCLUSIVE',
      paymentMethod,
      paidAmount,
      items: [
        {
          productId: product._id,
          qty,
          unitPrice: product.sellingPrice,
          discount: effectiveDiscount,
          gstRate: product.gstRate ?? 28,
        },
      ],
    },
  };

  pruneDrafts();
  pendingDrafts.set(draftId, draft);
  return draft;
}

function buildStagePaymentDraft({ user, customer, amount, method, reference = '' }) {
  if (!customer) throw new Error('Customer not found.');
  const dueBefore = Number(customer.currentBalance || 0);
  if (dueBefore <= 0) {
    throw new Error(`${customer.name} currently has zero pending balance.`);
  }
  if (amount <= 0 || amount > dueBefore) {
    throw new Error(`Payment amount must be between ₹1 and ${formatINR(dueBefore)}.`);
  }

  const draftId = crypto.randomUUID();
  const dueAfter = Math.max(0, dueBefore - amount);
  const draft = {
    draftId,
    type: 'payment',
    ownerUserId: user._id,
    createdAt: Date.now(),
    title: 'Confirm Payment Collection',
    summaryLines: [
      { label: 'Customer', value: `${customer.name} (${customer.mobile || 'No mobile'})` },
      { label: 'Payment Mode', value: method },
      { label: 'Amount Received', value: formatINR(amount), highlight: true },
      { label: 'Balance Before', value: formatINR(dueBefore) },
      { label: 'Balance After', value: formatINR(dueAfter) },
    ],
    customerId: customer._id,
    payload: { amount, method, reference },
  };

  pruneDrafts();
  pendingDrafts.set(draftId, draft);
  return draft;
}

function buildStageStockAdjustDraft({ user, product, mode, qty, reason }) {
  if (!user?.permissions?.editStock) {
    throw new Error('Permission denied: your role does not have "editStock" permission.');
  }
  if (!product) throw new Error('Tyre / product not found.');
  if (product.isService) throw new Error('Service items do not track physical stock.');

  const before = Number(product.currentStock || 0);
  const after = mode === 'ADD' ? before + qty : before - qty;
  if (after < 0) {
    throw new Error(`Cannot subtract ${qty} units — only ${before} currently in stock.`);
  }

  const draftId = crypto.randomUUID();
  const draft = {
    draftId,
    type: 'stock_adjust',
    ownerUserId: user._id,
    createdAt: Date.now(),
    title: 'Confirm Stock Adjustment',
    summaryLines: [
      { label: 'Product', value: `${product.name}${product.tyreSize ? ` (${product.tyreSize})` : ''}` },
      { label: 'Change', value: `${mode === 'ADD' ? '+' : '−'}${qty} units` },
      { label: 'Stock Before', value: `${before} units` },
      { label: 'Stock After', value: `${after} units`, highlight: true },
      { label: 'Reason', value: reason },
    ],
    payload: { productId: product._id, mode, qty, reason },
  };

  pruneDrafts();
  pendingDrafts.set(draftId, draft);
  return draft;
}

async function buildPanelState({ view = 'home', message = '', searchResults = null, draft = null } = {}) {
  const auth = await requireAuthUser();
  if (!auth.authenticated) {
    return {
      authenticated: false,
      user: null,
      apiUrl: DEFAULT_API_URL,
      view: 'login',
      message,
    };
  }

  const [dashRes, prodRes, custRes, saleRes] = await Promise.all([
    apiRequest('/dashboard?range=today').catch(() => null),
    apiRequest('/products?active=true').catch(() => ({ products: [] })),
    apiRequest('/customers').catch(() => ({ customers: [] })),
    apiRequest('/sales?limit=8').catch(() => ({ sales: [] })),
  ]);

  return {
    authenticated: true,
    user: auth.user,
    apiUrl: DEFAULT_API_URL,
    view,
    message,
    kpis: dashRes?.kpis || null,
    products: (prodRes.products || []).slice(0, 20).map(trimProduct),
    customers: (custRes.customers || []).slice(0, 20).map(trimCustomer),
    recentSales: (saleRes.sales || []).slice(0, 8).map(trimSale),
    searchResults,
    draft,
  };
}

function getAppHtml() {
  const htmlPath = process.env.TYREFLOW_APP_HTML
    ? path.resolve(process.env.TYREFLOW_APP_HTML)
    : path.resolve(__dirname, '../dist/index.html');
  if (!fs.existsSync(htmlPath)) {
    throw new Error(`Missing built MCP App bundle at ${htmlPath}. Run "npm run build --prefix mcp-app".`);
  }
  return fs.readFileSync(htmlPath, 'utf8');
}

const server = new McpServer({
  name: 'tyreflow-erp',
  version: '1.0.0',
});

// UI Resource
server.registerResource(
  'tyreflow-app-html',
  APP_URI,
  {
    title: 'TyreFlow Quick Panel UI',
    description: 'Interactive TyreFlow ERP side panel for stock lookup, dues check, and confirmed quick actions',
    mimeType: 'text/html;profile=mcp-app',
    _meta: {
      ui: {
        prefersBorder: false,
      },
    },
  },
  async () => ({
    contents: [
      {
        uri: APP_URI,
        mimeType: 'text/html;profile=mcp-app',
        text: getAppHtml(),
      },
    ],
  })
);

const MODEL_UI_META = { ui: { resourceUri: APP_URI } };
const APP_ONLY_META = { ui: { visibility: ['app'] } };

// 1. Entrypoint tool for Side Pane (+) and Sidebar
server.registerTool(
  'open_tyreflow',
  {
    title: 'TyreFlow Quick Panel',
    description: 'Open the TyreFlow ERP quick panel to inspect stock, invoices, customer dues, or stage confirmed quick actions.',
    inputSchema: {},
    annotations: { readOnlyHint: true },
    _meta: {
      ui: { resourceUri: APP_URI },
      'com.google.antigravity/ui': {
        entrypoints: [
          { type: 'aux_pane', title: 'TyreFlow Quick Panel' },
          { type: 'global', title: 'TyreFlow ERP' },
        ],
      },
    },
  },
  async () => {
    const state = await buildPanelState({ view: 'home' });
    const summary = state.authenticated
      ? `TyreFlow Quick Panel opened for ${state.user.name} (${state.user.role}). Today's sales: ${formatINR(state.kpis?.netTaxableSales || 0)} across ${state.kpis?.salesCount || 0} bills.`
      : 'TyreFlow Quick Panel opened. Staff member needs to sign in inside the panel.';
    return {
      content: [{ type: 'text', text: summary }],
      structuredContent: state,
    };
  }
);

// 2. Read-only lookup tools
server.registerTool(
  'lookup_tyre_stock',
  {
    title: 'Lookup Tyre Stock',
    description: 'Search tyres by brand, name, tyre size (e.g. 195/65 R15), or SKU and view live stock & selling prices.',
    inputSchema: { query: z.string().trim().optional() },
    annotations: { readOnlyHint: true },
    _meta: MODEL_UI_META,
  },
  async ({ query = '' }) => {
    const auth = await requireAuthUser();
    if (!auth.authenticated) {
      const state = await buildPanelState({ view: 'login', message: 'Please sign in inside TyreFlow Quick Panel first.' });
      return { content: [{ type: 'text', text: 'Not signed in. Prompted staff sign-in inside TyreFlow Quick Panel.' }], structuredContent: state };
    }

    const res = await apiRequest(`/products?q=${encodeURIComponent(query)}&active=true`);
    const matches = (res.products || []).slice(0, 20).map(trimProduct);
    const state = await buildPanelState({
      view: 'lookup',
      message: `Found ${matches.length} tyre/service matches${query ? ` for "${query}"` : ''}.`,
      searchResults: { kind: 'products', query, items: matches },
    });

    const textLines = matches.slice(0, 8).map(
      (p) => `- ${p.name} (${p.tyreSize || p.sku}): ${p.isService ? 'Service' : `${p.currentStock} in stock`}, Sell ${formatINR(p.sellingPrice)}`
    );
    return {
      content: [{ type: 'text', text: matches.length ? `Tyre Stock Results:\n${textLines.join('\n')}` : `No tyres matched "${query}".` }],
      structuredContent: state,
    };
  }
);

server.registerTool(
  'lookup_invoice',
  {
    title: 'Lookup Sales Invoices',
    description: 'Search sales invoices by invoice number, customer name, or vehicle number.',
    inputSchema: { query: z.string().trim().optional() },
    annotations: { readOnlyHint: true },
    _meta: MODEL_UI_META,
  },
  async ({ query = '' }) => {
    const auth = await requireAuthUser();
    if (!auth.authenticated) {
      const state = await buildPanelState({ view: 'login', message: 'Please sign in inside TyreFlow Quick Panel first.' });
      return { content: [{ type: 'text', text: 'Not signed in. Prompted staff sign-in inside TyreFlow Quick Panel.' }], structuredContent: state };
    }

    const res = await apiRequest(`/sales?q=${encodeURIComponent(query)}&limit=15`);
    const sales = (res.sales || []).slice(0, 15).map(trimSale);
    const state = await buildPanelState({
      view: 'lookup',
      message: `Found ${sales.length} invoices${query ? ` matching "${query}"` : ''}.`,
      searchResults: { kind: 'sales', query, items: sales },
    });

    const lines = sales.slice(0, 8).map(
      (s) => `- ${s.invoiceNo} | ${s.customerName} | ${formatINR(s.grandTotal)} | ${s.status} (Due: ${formatINR(s.balanceDue)})`
    );
    return {
      content: [{ type: 'text', text: sales.length ? `Invoices:\n${lines.join('\n')}` : `No invoices matched "${query}".` }],
      structuredContent: state,
    };
  }
);

server.registerTool(
  'lookup_customer_dues',
  {
    title: 'Lookup Customer Dues',
    description: 'Check customer credit balances and pending receivables by customer name or mobile.',
    inputSchema: { query: z.string().trim().optional() },
    annotations: { readOnlyHint: true },
    _meta: MODEL_UI_META,
  },
  async ({ query = '' }) => {
    const auth = await requireAuthUser();
    if (!auth.authenticated) {
      const state = await buildPanelState({ view: 'login', message: 'Please sign in inside TyreFlow Quick Panel first.' });
      return { content: [{ type: 'text', text: 'Not signed in. Prompted staff sign-in inside TyreFlow Quick Panel.' }], structuredContent: state };
    }

    const res = await apiRequest(`/customers?q=${encodeURIComponent(query)}`);
    const customers = (res.customers || []).slice(0, 20).map(trimCustomer);
    const withDue = customers.filter((c) => c.currentBalance > 0);
    const state = await buildPanelState({
      view: 'lookup',
      message: `${withDue.length} customer(s) with pending dues shown.`,
      searchResults: { kind: 'customers', query, items: customers },
    });

    const lines = (withDue.length ? withDue : customers)
      .slice(0, 8)
      .map((c) => `- ${c.name} (${c.mobile || 'No mobile'}): Due ${formatINR(c.currentBalance)}`);
    return {
      content: [{ type: 'text', text: customers.length ? `Customer Accounts:\n${lines.join('\n')}` : `No customers matched "${query}".` }],
      structuredContent: state,
    };
  }
);

server.registerTool(
  'get_daily_summary',
  {
    title: 'Get Today Summary',
    description: 'Fetch today’s sales, low stock count, and dues summary scoped strictly to the signed-in user role.',
    inputSchema: {},
    annotations: { readOnlyHint: true },
    _meta: MODEL_UI_META,
  },
  async () => {
    const state = await buildPanelState({ view: 'home' });
    if (!state.authenticated) {
      return { content: [{ type: 'text', text: 'Not signed in. Sign in inside TyreFlow Quick Panel first.' }], structuredContent: state };
    }
    const k = state.kpis || {};
    const parts = [
      `Today's Sales: ${formatINR(k.salesAmount || 0)} (${k.salesCount || 0} bills)`,
      `Customer Receivables: ${formatINR(k.customerOutstanding || 0)}`,
    ];
    if (k.netProfit !== null && k.netProfit !== undefined) parts.push(`Net Profit: ${formatINR(k.netProfit)}`);
    if (k.cashInHand !== null && k.cashInHand !== undefined) parts.push(`Cash: ${formatINR(k.cashInHand)} | Bank: ${formatINR(k.bankBalance)}`);

    return {
      content: [{ type: 'text', text: `Today's Summary (${state.user.role}): ${parts.join(' • ')}` }],
      structuredContent: state,
    };
  }
);

// 3. Staged Write Tools (Model calls only create a Draft Preview — NEVER write to DB)
server.registerTool(
  'prepare_quick_bill',
  {
    title: 'Prepare Quick Bill (Requires Confirmation)',
    description:
      'Stage a quick bill preview card inside the TyreFlow Quick Panel. Does NOT post to database until the user clicks Confirm & Post.',
    inputSchema: {
      productId: z.string().min(1),
      qty: z.number().int().min(1).default(1),
      customerId: z.string().optional(),
      paymentMethod: z.enum(['Cash', 'UPI', 'Card', 'Bank Transfer', 'Credit']).default('Cash'),
      discount: z.number().min(0).default(0),
    },
    annotations: { readOnlyHint: true },
    _meta: MODEL_UI_META,
  },
  async ({ productId, qty, customerId, paymentMethod, discount }) => {
    const auth = await requireAuthUser();
    if (!auth.authenticated) {
      const state = await buildPanelState({ view: 'login', message: 'Sign in first before preparing a bill.' });
      return { content: [{ type: 'text', text: 'Please sign in inside TyreFlow Quick Panel first.' }], structuredContent: state };
    }

    const [prodRes, custRes] = await Promise.all([
      apiRequest(`/products/${encodeURIComponent(productId)}`),
      customerId ? apiRequest(`/customers/${encodeURIComponent(customerId)}`) : Promise.resolve(null),
    ]);

    const draft = buildStageBillDraft({
      user: auth.user,
      product: prodRes.product,
      customer: custRes?.customer || null,
      qty,
      paymentMethod,
      discount,
    });
    const state = await buildPanelState({ view: 'confirm', draft });
    return {
      content: [
        {
          type: 'text',
          text: `Quick Bill staged for confirmation (${draft.summaryLines.find((l) => l.highlight)?.value}). Click "Confirm & Post" in the TyreFlow Quick Panel to save.`,
        },
      ],
      structuredContent: state,
    };
  }
);

server.registerTool(
  'prepare_payment_collection',
  {
    title: 'Prepare Payment Collection (Requires Confirmation)',
    description:
      'Stage a customer payment collection preview inside the TyreFlow Quick Panel. Does NOT update customer balance until the user clicks Confirm & Post.',
    inputSchema: {
      customerId: z.string().min(1),
      amount: z.number().positive(),
      method: z.enum(['Cash', 'UPI', 'Card', 'Bank Transfer']).default('UPI'),
      reference: z.string().optional(),
    },
    annotations: { readOnlyHint: true },
    _meta: MODEL_UI_META,
  },
  async ({ customerId, amount, method, reference }) => {
    const auth = await requireAuthUser();
    if (!auth.authenticated) {
      const state = await buildPanelState({ view: 'login', message: 'Sign in first before collecting payment.' });
      return { content: [{ type: 'text', text: 'Please sign in inside TyreFlow Quick Panel first.' }], structuredContent: state };
    }

    const custRes = await apiRequest(`/customers/${encodeURIComponent(customerId)}`);
    const draft = buildStagePaymentDraft({ user: auth.user, customer: custRes.customer, amount, method, reference });
    const state = await buildPanelState({ view: 'confirm', draft });
    return {
      content: [
        {
          type: 'text',
          text: `Payment collection of ${formatINR(amount)} from ${custRes.customer.name} staged. Click "Confirm & Post" in the panel to record.`,
        },
      ],
      structuredContent: state,
    };
  }
);

server.registerTool(
  'prepare_stock_adjust',
  {
    title: 'Prepare Stock Adjustment (Requires Confirmation)',
    description:
      'Stage a stock count adjustment preview inside the TyreFlow Quick Panel. Requires editStock permission and explicit Confirm & Post click.',
    inputSchema: {
      productId: z.string().min(1),
      mode: z.enum(['ADD', 'SUBTRACT']),
      qty: z.number().int().min(1),
      reason: z.string().trim().min(2).default('Quick physical audit'),
    },
    annotations: { readOnlyHint: true },
    _meta: MODEL_UI_META,
  },
  async ({ productId, mode, qty, reason }) => {
    const auth = await requireAuthUser();
    if (!auth.authenticated) {
      const state = await buildPanelState({ view: 'login', message: 'Sign in first before adjusting stock.' });
      return { content: [{ type: 'text', text: 'Please sign in inside TyreFlow Quick Panel first.' }], structuredContent: state };
    }

    const prodRes = await apiRequest(`/products/${encodeURIComponent(productId)}`);
    const draft = buildStageStockAdjustDraft({ user: auth.user, product: prodRes.product, mode, qty, reason });
    const state = await buildPanelState({ view: 'confirm', draft });
    return {
      content: [
        {
          type: 'text',
          text: `Stock adjustment staged for ${prodRes.product.name}. Click "Confirm & Post" in the panel to apply.`,
        },
      ],
      structuredContent: state,
    };
  }
);

// 4. App-Only Tools (called exclusively by the interactive MCP App panel UI)
server.registerTool(
  'app_get_state',
  {
    title: 'App State',
    inputSchema: {},
    _meta: APP_ONLY_META,
  },
  async () => {
    const state = await buildPanelState({ view: 'home' });
    return { content: [{ type: 'text', text: 'ok' }], structuredContent: state };
  }
);

server.registerTool(
  'app_login',
  {
    title: 'App Sign In',
    inputSchema: { mobile: z.string().min(3), password: z.string().min(1) },
    _meta: APP_ONLY_META,
  },
  async ({ mobile, password }) => {
    const loginRes = await apiRequest('/auth/login', {
      method: 'POST',
      body: { mobile, password },
      tokenOverride: '',
    });
    if (!loginRes?.token) throw new Error('Invalid login response');
    writeSession({ token: loginRes.token, user: loginRes.user });
    const state = await buildPanelState({ view: 'home', message: `Signed in as ${loginRes.user.name} (${loginRes.user.role}).` });
    return { content: [{ type: 'text', text: 'Signed in' }], structuredContent: state };
  }
);

server.registerTool(
  'app_logout',
  {
    title: 'App Sign Out',
    inputSchema: {},
    _meta: APP_ONLY_META,
  },
  async () => {
    clearSession();
    pendingDrafts.clear();
    const state = await buildPanelState({ view: 'login', message: 'Signed out.' });
    return { content: [{ type: 'text', text: 'Signed out' }], structuredContent: state };
  }
);

server.registerTool(
  'app_stage_bill',
  {
    title: 'Stage Bill in Panel',
    inputSchema: {
      productId: z.string().min(1),
      qty: z.number().int().min(1),
      customerId: z.string().optional(),
      paymentMethod: z.enum(['Cash', 'UPI', 'Card', 'Bank Transfer', 'Credit']),
      discount: z.number().min(0).default(0),
    },
    _meta: APP_ONLY_META,
  },
  async ({ productId, qty, customerId, paymentMethod, discount }) => {
    const auth = await requireAuthUser();
    if (!auth.authenticated) throw new Error('Please sign in first.');
    const [prodRes, custRes] = await Promise.all([
      apiRequest(`/products/${encodeURIComponent(productId)}`),
      customerId ? apiRequest(`/customers/${encodeURIComponent(customerId)}`) : Promise.resolve(null),
    ]);
    const draft = buildStageBillDraft({
      user: auth.user,
      product: prodRes.product,
      customer: custRes?.customer || null,
      qty,
      paymentMethod,
      discount,
    });
    const state = await buildPanelState({ view: 'confirm', draft });
    return { content: [{ type: 'text', text: 'Staged' }], structuredContent: state };
  }
);

server.registerTool(
  'app_stage_payment',
  {
    title: 'Stage Payment in Panel',
    inputSchema: {
      customerId: z.string().min(1),
      amount: z.number().positive(),
      method: z.enum(['Cash', 'UPI', 'Card', 'Bank Transfer']),
      reference: z.string().optional(),
    },
    _meta: APP_ONLY_META,
  },
  async ({ customerId, amount, method, reference }) => {
    const auth = await requireAuthUser();
    if (!auth.authenticated) throw new Error('Please sign in first.');
    const custRes = await apiRequest(`/customers/${encodeURIComponent(customerId)}`);
    const draft = buildStagePaymentDraft({ user: auth.user, customer: custRes.customer, amount, method, reference });
    const state = await buildPanelState({ view: 'confirm', draft });
    return { content: [{ type: 'text', text: 'Staged' }], structuredContent: state };
  }
);

server.registerTool(
  'app_stage_stock_adjust',
  {
    title: 'Stage Stock Adjust in Panel',
    inputSchema: {
      productId: z.string().min(1),
      mode: z.enum(['ADD', 'SUBTRACT']),
      qty: z.number().int().min(1),
      reason: z.string().trim().min(2),
    },
    _meta: APP_ONLY_META,
  },
  async ({ productId, mode, qty, reason }) => {
    const auth = await requireAuthUser();
    if (!auth.authenticated) throw new Error('Please sign in first.');
    const prodRes = await apiRequest(`/products/${encodeURIComponent(productId)}`);
    const draft = buildStageStockAdjustDraft({ user: auth.user, product: prodRes.product, mode, qty, reason });
    const state = await buildPanelState({ view: 'confirm', draft });
    return { content: [{ type: 'text', text: 'Staged' }], structuredContent: state };
  }
);

server.registerTool(
  'app_cancel_draft',
  {
    title: 'Cancel Draft',
    inputSchema: { draftId: z.string().min(1) },
    _meta: APP_ONLY_META,
  },
  async ({ draftId }) => {
    pendingDrafts.delete(draftId);
    const state = await buildPanelState({ view: 'home', message: 'Action cancelled. No changes were saved.' });
    return { content: [{ type: 'text', text: 'Cancelled' }], structuredContent: state };
  }
);

async function commitDraft(expectedType, draftId, executor) {
  const auth = await requireAuthUser();
  if (!auth.authenticated) throw new Error('Please sign in first.');
  pruneDrafts();
  const draft = pendingDrafts.get(draftId);
  if (!draft || draft.type !== expectedType) {
    throw new Error('This confirmation preview expired or was already submitted.');
  }
  if (draft.ownerUserId !== auth.user._id) {
    throw new Error('This draft belongs to a different signed-in staff member.');
  }
  pendingDrafts.delete(draftId);
  const message = await executor(draft);
  const state = await buildPanelState({ view: 'home', message });
  return { content: [{ type: 'text', text: message }], structuredContent: state };
}

server.registerTool(
  'app_post_bill',
  {
    title: 'Confirm and Post Bill',
    inputSchema: { draftId: z.string().min(1) },
    _meta: APP_ONLY_META,
  },
  async ({ draftId }) =>
    commitDraft('bill', draftId, async (draft) => {
      const res = await apiRequest('/sales', { method: 'POST', body: draft.payload });
      return `Bill ${res.sale?.invoiceNo || ''} posted successfully (${formatINR(res.sale?.grandTotal || 0)}).`;
    })
);

server.registerTool(
  'app_post_payment',
  {
    title: 'Confirm and Post Payment',
    inputSchema: { draftId: z.string().min(1) },
    _meta: APP_ONLY_META,
  },
  async ({ draftId }) =>
    commitDraft('payment', draftId, async (draft) => {
      await apiRequest(`/customers/${encodeURIComponent(draft.customerId)}/payments`, {
        method: 'POST',
        body: draft.payload,
      });
      return `Payment of ${formatINR(draft.payload.amount)} recorded successfully.`;
    })
);

server.registerTool(
  'app_post_stock_adjust',
  {
    title: 'Confirm and Post Stock Adjustment',
    inputSchema: { draftId: z.string().min(1) },
    _meta: APP_ONLY_META,
  },
  async ({ draftId }) =>
    commitDraft('stock_adjust', draftId, async (draft) => {
      const res = await apiRequest('/stocks/adjust', { method: 'POST', body: draft.payload });
      return `Stock updated cleanly. New balance: ${res.product?.currentStock ?? ''} units.`;
    })
);

const transport = new StdioServerTransport();
await server.connect(transport);
