import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext.jsx';
import { ToastProvider } from './context/ToastContext.jsx';
import { AppShell } from './components/layout/AppShell.jsx';
import { AppBootSkeleton, AuthBootScreen } from './components/common/Skeleton.jsx';
import { getToken } from './lib/api.js';

import { SetupWizardPage } from './pages/auth/SetupWizardPage.jsx';
import { LoginPage } from './pages/auth/LoginPage.jsx';
import { DashboardPage } from './pages/dashboard/DashboardPage.jsx';

import { NewSalePage } from './pages/sales/NewSalePage.jsx';
import { AllSalesPage } from './pages/sales/AllSalesPage.jsx';
import { SalesReturnPage } from './pages/sales/SalesReturnPage.jsx';

import { NewPurchasePage } from './pages/purchases/NewPurchasePage.jsx';
import { AllPurchasesPage } from './pages/purchases/AllPurchasesPage.jsx';
import { PurchaseReturnPage } from './pages/purchases/PurchaseReturnPage.jsx';

import { ProductListPage } from './pages/products/ProductListPage.jsx';
import { ProductFormPage } from './pages/products/ProductFormPage.jsx';
import { LowStockPage } from './pages/products/LowStockPage.jsx';

import { CurrentStockPage } from './pages/stocks/CurrentStockPage.jsx';
import { StockAdjustmentPage } from './pages/stocks/StockAdjustmentPage.jsx';
import { StockHistoryPage } from './pages/stocks/StockHistoryPage.jsx';

import { CustomersPage } from './pages/customers/CustomersPage.jsx';
import { CustomerSummaryPage } from './pages/customers/CustomerSummaryPage.jsx';
import { CustomerDetailPage } from './pages/customers/CustomerDetailPage.jsx';

import { SuppliersPage } from './pages/suppliers/SuppliersPage.jsx';
import { SupplierDetailPage } from './pages/suppliers/SupplierDetailPage.jsx';

import { ExpensesPage } from './pages/expenses/ExpensesPage.jsx';
import { ReportsPage } from './pages/reports/ReportsPage.jsx';

import { SettingsLayout } from './pages/settings/SettingsLayout.jsx';
import { BusinessProfileTab } from './pages/settings/BusinessProfileTab.jsx';
import { InvoicePrinterTab } from './pages/settings/InvoicePrinterTab.jsx';
import { UsersPermissionsTab } from './pages/settings/UsersPermissionsTab.jsx';
import { BackupRestoreTab } from './pages/settings/BackupRestoreTab.jsx';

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
    return getToken() ? <AppBootSkeleton /> : <AuthBootScreen />;
  }

  if (bootError && !user) {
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
      <Routes>
        <Route path="/setup" element={<SetupWizardPage mode="setup" />} />
        <Route path="*" element={<Navigate to="/setup" replace />} />
      </Routes>
    );
  }

  if (!user) {
    return (
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<SetupWizardPage mode="register" />} />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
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
