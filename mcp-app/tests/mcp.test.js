import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SERVER_ENTRY = path.resolve(__dirname, '../server/index.js');

function startMockApi() {
  let postedSales = 0;
  let postedAdjusts = 0;
  const cashierUser = {
    _id: 'u_cashier_1',
    name: 'Test Cashier',
    role: 'Cashier',
    permissions: {
      viewPurchaseCost: false,
      viewProfitMargins: false,
      editStock: false,
      applyDiscounts: false,
      manageUsers: false,
      manageBackups: false,
      deleteTransactions: false,
    },
  };
  const products = [
    {
      _id: 'p_1',
      name: 'MRF ZVTV 195/65 R15',
      brand: 'MRF',
      tyreSize: '195/65 R15',
      sku: 'MRF-195-65-15',
      isService: false,
      currentStock: 8,
      minStockQty: 2,
      sellingPrice: 5600,
      gstRate: 28,
    },
  ];
  const customers = [
    { _id: 'c_1', name: 'Raza Travels', mobile: '9876543210', type: 'Fleet', currentBalance: 4500 },
  ];

  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const bodyStr = Buffer.concat(chunks).toString('utf8');
      const body = bodyStr ? JSON.parse(bodyStr) : {};
      const url = new URL(req.url, 'http://127.0.0.1');
      const p = url.pathname;
      const json = (code, obj) => {
        res.writeHead(code, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(obj));
      };

      if (req.method === 'POST' && p === '/api/v1/auth/login') {
        return json(200, { token: 'mock_jwt', user: cashierUser });
      }
      if (req.headers.authorization !== 'Bearer mock_jwt') {
        return json(401, { message: 'Unauthorized' });
      }
      if (p === '/api/v1/auth/me') return json(200, { user: cashierUser });
      if (p === '/api/v1/dashboard') {
        return json(200, {
          kpis: { salesAmount: 11200, salesCount: 2, customerOutstanding: 4500, cashInHand: null, netProfit: null },
        });
      }
      if (p === '/api/v1/products') return json(200, { products });
      if (p === '/api/v1/products/p_1') return json(200, { product: products[0] });
      if (p === '/api/v1/customers') return json(200, { customers });
      if (p === '/api/v1/customers/c_1') return json(200, { customer: customers[0] });
      if (req.method === 'GET' && p === '/api/v1/sales') return json(200, { sales: [] });
      if (req.method === 'POST' && p === '/api/v1/sales') {
        postedSales += 1;
        products[0].currentStock -= body.items[0].qty;
        return json(201, { sale: { _id: 's_1', invoiceNo: 'INV-001', grandTotal: 11200 } });
      }
      if (req.method === 'POST' && p === '/api/v1/stocks/adjust') {
        postedAdjusts += 1;
        return json(201, { product: products[0] });
      }
      return json(404, { message: `Unhandled mock route: ${p}` });
    });
  });

  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({
        baseUrl: `http://127.0.0.1:${addr.port}/api/v1`,
        getCounts: () => ({ postedSales, postedAdjusts }),
        close: () => new Promise((r) => server.close(r)),
      });
    });
  });
}

test('TyreFlow MCP App exposes ui resource, entrypoints, role isolation, and Confirm & Post guardrails', async () => {
  const mock = await startMockApi();
  const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tyreflow-mcp-test-'));

  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [SERVER_ENTRY, `--data_dir=${tmpDataDir}`],
    env: {
      ...process.env,
      TYREFLOW_API_URL: mock.baseUrl,
    },
  });
  const client = new Client({ name: 'test-host', version: '1.0.0' });

  try {
    await client.connect(transport);

    // 1. UI Resource check
    const resources = await client.listResources();
    const uiRes = resources.resources.find((r) => r.uri === 'ui://tyreflow/app.html');
    assert.ok(uiRes);
    assert.equal(uiRes.mimeType, 'text/html;profile=mcp-app');

    const readRes = await client.readResource({ uri: 'ui://tyreflow/app.html' });
    const html = readRes.contents[0].text;
    assert.ok(html.includes('<div id="root">'));
    assert.equal(Buffer.byteLength(html, 'utf8') < 10 * 1024 * 1024, true);

    // 2. Tools & visibility/entrypoints metadata
    const toolsList = await client.listTools();
    const openTool = toolsList.tools.find((t) => t.name === 'open_tyreflow');
    assert.ok(openTool);
    assert.equal(openTool._meta?.ui?.resourceUri, 'ui://tyreflow/app.html');
    assert.equal(openTool._meta?.['com.google.antigravity/ui']?.entrypoints?.length, 2);

    const appPostBill = toolsList.tools.find((t) => t.name === 'app_post_bill');
    assert.deepEqual(appPostBill?._meta?.ui?.visibility, ['app']);

    // 3. Unauthenticated open prompts login
    const unauth = await client.callTool({ name: 'open_tyreflow', arguments: {} });
    assert.equal(unauth.isError, undefined, `open_tyreflow error: ${JSON.stringify(unauth)}`);
    assert.equal(unauth.structuredContent.authenticated, false);
    assert.equal(unauth.structuredContent.view, 'login');

    // 4. App sign-in as Cashier
    const loginRes = await client.callTool({
      name: 'app_login',
      arguments: { mobile: '9999900000', password: 'secret' },
    });
    assert.equal(loginRes.isError, undefined, `app_login error: ${JSON.stringify(loginRes)}`);
    assert.equal(loginRes.structuredContent.authenticated, true);
    assert.equal(loginRes.structuredContent.user.role, 'Cashier');
    assert.equal(loginRes.structuredContent.kpis.cashInHand, null);

    // 5. Lookup respects stripped cost
    const lookupRes = await client.callTool({ name: 'lookup_tyre_stock', arguments: { query: 'MRF' } });
    assert.equal(lookupRes.structuredContent.searchResults.items[0].purchaseCost, undefined);

    // 6. Model prepare_quick_bill stages draft WITHOUT posting to API
    const stageRes = await client.callTool({
      name: 'prepare_quick_bill',
      arguments: { productId: 'p_1', qty: 2, paymentMethod: 'Cash' },
    });
    assert.equal(stageRes.structuredContent.view, 'confirm');
    const draftId = stageRes.structuredContent.draft.draftId;
    assert.ok(draftId);
    assert.equal(mock.getCounts().postedSales, 0);

    // 7. Explicit Confirm & Post executes POST /sales once
    const postRes = await client.callTool({ name: 'app_post_bill', arguments: { draftId } });
    assert.equal(mock.getCounts().postedSales, 1);
    assert.equal(postRes.structuredContent.draft, null);

    // 8. Replaying draftId is rejected
    const replayRes = await client.callTool({ name: 'app_post_bill', arguments: { draftId } });
    assert.equal(replayRes.isError, true);
    assert.equal(mock.getCounts().postedSales, 1);

    // 9. Cashier cannot stage stock adjustment (missing editStock permission)
    const deniedAdj = await client.callTool({
      name: 'prepare_stock_adjust',
      arguments: { productId: 'p_1', mode: 'ADD', qty: 1, reason: 'Test' },
    });
    assert.equal(deniedAdj.isError, true);
    assert.equal(mock.getCounts().postedAdjusts, 0);
  } finally {
    await client.close();
    await mock.close();
    fs.rmSync(tmpDataDir, { recursive: true, force: true });
  }
});
