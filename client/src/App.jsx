import { Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext.jsx';
import { ToastProvider } from './context/ToastContext.jsx';
import { AppShell } from './components/layout/AppShell.jsx';
import { RouteErrorBoundary } from './components/common/RouteErrorBoundary.jsx';
import { AppBootSkeleton, AuthBootScreen } from './components/common/Skeleton.jsx';
import { getToken } from './lib/api.js';
import { lazyNamed, pageLoaders } from './lib/routePrefetch.js';

const SetupWizardPage = lazyNamed(pageLoaders['/setup'], 'SetupWizardPage');
const LoginPage = lazyNamed(pageLoaders['/login'], 'LoginPage');
const DashboardPage = lazyNamed(pageLoaders['/'], 'DashboardPage');

const NewSalePage = lazyNamed(pageLoaders['/sales/new'], 'NewSalePage');
const AllSalesPage = lazyNamed(pageLoaders['/sales'], 'AllSalesPage');
const SalesReturnPage = lazyNamed(pageLoaders['/sales/returns'], 'SalesReturnPage');

const NewPurchasePage = lazyNamed(pageLoaders['/purchases/new'], 'NewPurchasePage');
const AllPurchasesPage = lazyNamed(pageLoaders['/purchases'], 'AllPurchasesPage');
const PurchaseReturnPage = lazyNamed(pageLoaders['/purchases/returns'], 'PurchaseReturnPage');

const ProductListPage = lazyNamed(pageLoaders['/products'], 'ProductListPage');
const ProductFormPage = lazyNamed(pageLoaders['/products/new'], 'ProductFormPage');
const LowStockPage = lazyNamed(pageLoaders['/products/low-stock'], 'LowStockPage');

const CurrentStockPage = lazyNamed(pageLoaders['/stocks'], 'CurrentStockPage');
const StockAdjustmentPage = lazyNamed(pageLoaders['/stocks/adjustments'], 'StockAdjustmentPage');
const StockHistoryPage = lazyNamed(pageLoaders['/stocks/history'], 'StockHistoryPage');

const CustomersPage = lazyNamed(pageLoaders['/customers'], 'CustomersPage');
const CustomerSummaryPage = lazyNamed(pageLoaders['/customers/summary'], 'CustomerSummaryPage');
const CustomerDetailPage = lazyNamed(pageLoaders['/customers/detail'], 'CustomerDetailPage');

const SuppliersPage = lazyNamed(pageLoaders['/suppliers'], 'SuppliersPage');
const SupplierDetailPage = lazyNamed(pageLoaders['/suppliers/detail'], 'SupplierDetailPage');

const ExpensesPage = lazyNamed(pageLoaders['/expenses'], 'ExpensesPage');
const ReportsPage = lazyNamed(pageLoaders['/reports'], 'ReportsPage');

const SettingsLayout = lazyNamed(pageLoaders['/settings'], 'SettingsLayout');
const BusinessProfileTab = lazyNamed(pageLoaders['/settings/profile'], 'BusinessProfileTab');
const InvoicePrinterTab = lazyNamed(pageLoaders['/settings/invoice'], 'InvoicePrinterTab');
const UsersPermissionsTab = lazyNamed(pageLoaders['/settings/users'], 'UsersPermissionsTab');
const BackupRestoreTab = lazyNamed(pageLoaders['/settings/backup'], 'BackupRestoreTab');

function RequirePerm({ perm, children }) {
  const { can } = useAuth();
  if (!can(perm)) {
    return <Navigate to="/" replace />;
  }
  return children;
}

function SettingsIndexRedirect() {
  const { can } = useAuth();
  if (can('manageUsers')) return <Navigate to="profile" replace />;
  if (can('manageBackups')) return <Navigate to="backup" replace />;
  return <Navigate to="/" replace />;
}

function AppRoutes() {
  const { user, needsSetup, loading, bootError, clearBootError, refreshAuth, can } = useAuth();

  if (loading) {
    return <AppBootSkeleton />;
  }

  if (bootError && !user && getToken()) {
    return (
      <AuthBootScreen
        error={bootError}
        onRetry={refreshAuth}
        onContinueLogin={clearBootError}
      />
    );
  }

  if (needsSetup) {
    return (
      <RouteErrorBoundary>
        <Suspense fallback={<AuthBootScreen />}>
          <Routes>
            <Route path="/setup" element={<SetupWizardPage mode="setup" />} />
            <Route path="*" element={<Navigate to="/setup" replace />} />
          </Routes>
        </Suspense>
      </RouteErrorBoundary>
    );
  }

  if (!user) {
    return (
      <RouteErrorBoundary>
        <Suspense fallback={<AuthBootScreen />}>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<SetupWizardPage mode="register" />} />
            <Route path="*" element={<Navigate to="/login" replace />} />
          </Routes>
        </Suspense>
      </RouteErrorBoundary>
    );
  }

  return (
    <Routes>
      <Route path="/" element={<AppShell />}>
        <Route index element={<DashboardPage />} />

        <Route path="sales" element={<AllSalesPage />} />
        <Route path="sales/new" element={<NewSalePage />} />
        <Route path="sales/returns" element={<SalesReturnPage />} />

        <Route path="purchases" element={<RequirePerm perm="viewPurchaseCost"><AllPurchasesPage /></RequirePerm>} />
        <Route path="purchases/new" element={<RequirePerm perm="viewPurchaseCost"><NewPurchasePage /></RequirePerm>} />
        <Route path="purchases/returns" element={<RequirePerm perm="viewPurchaseCost"><PurchaseReturnPage /></RequirePerm>} />

        <Route path="products" element={<ProductListPage />} />
        <Route path="products/new" element={<RequirePerm perm="editStock"><ProductFormPage /></RequirePerm>} />
        <Route path="products/:id/edit" element={<RequirePerm perm="editStock"><ProductFormPage /></RequirePerm>} />
        <Route path="products/low-stock" element={<LowStockPage />} />

        <Route path="stocks" element={<CurrentStockPage />} />
        <Route path="stocks/adjustments" element={<RequirePerm perm="editStock"><StockAdjustmentPage /></RequirePerm>} />
        <Route path="stocks/history" element={<StockHistoryPage />} />

        <Route path="customers" element={<CustomersPage />} />
        <Route path="customers/summary" element={<CustomerSummaryPage />} />
        <Route path="customers/:id" element={<CustomerDetailPage />} />

        <Route path="suppliers" element={<RequirePerm perm="viewPurchaseCost"><SuppliersPage /></RequirePerm>} />
        <Route path="suppliers/:id" element={<RequirePerm perm="viewPurchaseCost"><SupplierDetailPage /></RequirePerm>} />

        <Route path="expenses" element={<ExpensesPage />} />
        <Route path="reports" element={<ReportsPage />} />

        <Route
          path="settings"
          element={
            can('manageUsers') || can('manageBackups') ? <SettingsLayout /> : <Navigate to="/" replace />
          }
        >
          <Route index element={<SettingsIndexRedirect />} />
          <Route path="profile" element={<RequirePerm perm="manageUsers"><BusinessProfileTab /></RequirePerm>} />
          <Route path="invoice" element={<RequirePerm perm="manageUsers"><InvoicePrinterTab /></RequirePerm>} />
          <Route path="users" element={<RequirePerm perm="manageUsers"><UsersPermissionsTab /></RequirePerm>} />
          <Route path="backup" element={<RequirePerm perm="manageBackups"><BackupRestoreTab /></RequirePerm>} />
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <AppRoutes />
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  );
}
