import { lazy } from 'react';

export const pageLoaders = {
  '/setup': () => import('../pages/auth/SetupWizardPage.jsx'),
  '/login': () => import('../pages/auth/LoginPage.jsx'),
  '/': () => import('../pages/dashboard/DashboardPage.jsx'),

  '/sales': () => import('../pages/sales/AllSalesPage.jsx'),
  '/sales/new': () => import('../pages/sales/NewSalePage.jsx'),
  '/sales/returns': () => import('../pages/sales/SalesReturnPage.jsx'),

  '/purchases': () => import('../pages/purchases/AllPurchasesPage.jsx'),
  '/purchases/new': () => import('../pages/purchases/NewPurchasePage.jsx'),
  '/purchases/returns': () => import('../pages/purchases/PurchaseReturnPage.jsx'),

  '/products': () => import('../pages/products/ProductListPage.jsx'),
  '/products/new': () => import('../pages/products/ProductFormPage.jsx'),
  '/products/low-stock': () => import('../pages/products/LowStockPage.jsx'),

  '/stocks': () => import('../pages/stocks/CurrentStockPage.jsx'),
  '/stocks/adjustments': () => import('../pages/stocks/StockAdjustmentPage.jsx'),
  '/stocks/history': () => import('../pages/stocks/StockHistoryPage.jsx'),

  '/customers': () => import('../pages/customers/CustomersPage.jsx'),
  '/customers/summary': () => import('../pages/customers/CustomerSummaryPage.jsx'),
  '/customers/detail': () => import('../pages/customers/CustomerDetailPage.jsx'),

  '/suppliers': () => import('../pages/suppliers/SuppliersPage.jsx'),
  '/suppliers/detail': () => import('../pages/suppliers/SupplierDetailPage.jsx'),

  '/expenses': () => import('../pages/expenses/ExpensesPage.jsx'),
  '/reports': () => import('../pages/reports/ReportsPage.jsx'),

  '/settings': () => import('../pages/settings/SettingsLayout.jsx'),
  '/settings/profile': () => import('../pages/settings/BusinessProfileTab.jsx'),
  '/settings/invoice': () => import('../pages/settings/InvoicePrinterTab.jsx'),
  '/settings/users': () => import('../pages/settings/UsersPermissionsTab.jsx'),
  '/settings/backup': () => import('../pages/settings/BackupRestoreTab.jsx'),
};

export function lazyNamed(loader, exportName) {
  return lazy(() => loader().then((mod) => ({ default: mod[exportName] })));
}

const prefetched = new Set();

export function prefetchRoute(to) {
  if (!to) return;
  const path = to.split('?')[0];
  const keys = path.startsWith('/settings') && path !== '/settings' ? ['/settings', path] : [path];
  for (const key of keys) {
    const loader = pageLoaders[key];
    if (!loader || prefetched.has(key)) continue;
    prefetched.add(key);
    loader().catch(() => {
      prefetched.delete(key);
    });
  }
}

let commonScheduled = false;

export function prefetchCommonRoutes() {
  if (commonScheduled || typeof window === 'undefined') return;
  commonScheduled = true;
  const run = () => {
    prefetchRoute('/');
    prefetchRoute('/sales/new');
    prefetchRoute('/stocks');
    prefetchRoute('/customers');
  };
  if (typeof window.requestIdleCallback === 'function') {
    window.requestIdleCallback(run, { timeout: 1500 });
  } else {
    window.setTimeout(run, 800);
  }
}
