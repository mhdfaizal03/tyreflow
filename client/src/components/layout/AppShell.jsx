import { Suspense, useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { api } from '../../lib/api.js';
import { optimizeImageUrl } from '../../lib/imageUpload.js';
import { prefetchRoute } from '../../lib/routePrefetch.js';
import { Icon, Modal } from '../common/UI.jsx';
import { ImageUploadField } from '../common/ImageUploadField.jsx';
import { RouteErrorBoundary } from '../common/RouteErrorBoundary.jsx';
import { KpiGridSkeleton, Shimmer, TableSkeleton } from '../common/Skeleton.jsx';
import { WorkflowGuideModal } from '../common/WorkflowGuideModal.jsx';

export function AppShell() {
  const { user, profile, logout, can, refreshAuth } = useAuth();
  const { showToast } = useToast();
  const location = useLocation();
  const navigate = useNavigate();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const [searchQ, setSearchQ] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [alerts, setAlerts] = useState({ count: 0, lowStockCount: 0, alerts: [] });
  const [alertsLoading, setAlertsLoading] = useState(true);
  const [alertsRefreshing, setAlertsRefreshing] = useState(false);
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [alertFilter, setAlertFilter] = useState('all');
  const [profileOpen, setProfileOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [myProfileOpen, setMyProfileOpen] = useState(false);
  const [myProfileSaving, setMyProfileSaving] = useState(false);
  const [logoError, setLogoError] = useState(false);
  const [myProfileForm, setMyProfileForm] = useState({
    name: '',
    email: '',
    avatarUrl: '',
    avatarPublicId: '',
  });

  useEffect(() => {
    setLogoError(false);
  }, [profile?.logoUrl]);

  const searchRef = useRef(null);
  const searchInputRef = useRef(null);
  const alertsRef = useRef(null);
  const profileRef = useRef(null);

  // Global keyboard shortcuts (Ctrl/Cmd+K or '/' to search, Esc to dismiss popovers)
  useEffect(() => {
    const onKey = (e) => {
      const tag = document.activeElement?.tagName;
      const inInput = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
      if (((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') || (e.key === '/' && !inInput)) {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
      } else if (e.key === 'Escape') {
        setSearchOpen(false);
        setAlertsOpen(false);
        setProfileOpen(false);
      }
    };
    const onClickOutside = (e) => {
      if (alertsRef.current && !alertsRef.current.contains(e.target)) setAlertsOpen(false);
      if (profileRef.current && !profileRef.current.contains(e.target)) setProfileOpen(false);
    };
    window.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onClickOutside);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onClickOutside);
    };
  }, []);

  // Close mobile drawer when route changes
  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  // Fetch live alerts
  useEffect(() => {
    let active = true;
    setAlertsLoading(true);
    api
      .get('/search/alerts')
      .then((res) => {
        if (active) setAlerts(res);
      })
      .catch(() => { })
      .finally(() => {
        if (active) setAlertsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [location.pathname]);

  const handleRefreshAlerts = async () => {
    if (alertsRefreshing) return;
    setAlertsRefreshing(true);
    try {
      const res = await api.get('/search/alerts');
      setAlerts(res);
    } catch {
      showToast('Could not refresh alerts.', 'error');
    } finally {
      setAlertsRefreshing(false);
    }
  };

  const searchSeqRef = useRef(0);

  // Global search debounce
  useEffect(() => {
    const q = searchQ.trim();
    if (!q) {
      searchSeqRef.current += 1;
      setSearchResults([]);
      setSearching(false);
      return;
    }
    const seq = ++searchSeqRef.current;
    setSearching(true);
    setSearchOpen(true);
    const timer = setTimeout(async () => {
      try {
        const res = await api.get(`/search?q=${encodeURIComponent(q)}`);
        if (seq === searchSeqRef.current) {
          setSearchResults(res.results || []);
          setSearchOpen(true);
        }
      } catch {
        if (seq === searchSeqRef.current) setSearchResults([]);
      } finally {
        if (seq === searchSeqRef.current) setSearching(false);
      }
    }, 220);
    return () => clearTimeout(timer);
  }, [searchQ]);

  const initials = (user?.name || 'TF')
    .split(' ')
    .map((w) => w[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  const openMyProfileModal = () => {
    setProfileOpen(false);
    setMyProfileForm({
      name: user?.name || '',
      email: user?.email || '',
      avatarUrl: user?.avatarUrl || '',
      avatarPublicId: user?.avatarPublicId || '',
    });
    setMyProfileOpen(true);
  };

  const handleSaveMyProfile = async (e) => {
    e.preventDefault();
    setMyProfileSaving(true);
    try {
      await api.put('/auth/me/profile', {
        name: myProfileForm.name.trim(),
        email: myProfileForm.email.trim(),
        avatarUrl: myProfileForm.avatarUrl || '',
        avatarPublicId: myProfileForm.avatarPublicId || '',
      });
      await refreshAuth();
      showToast('Profile updated.', 'success');
      setMyProfileOpen(false);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setMyProfileSaving(false);
    }
  };

  const navItemClass = ({ isActive }) =>
    `flex items-center gap-gutter-md px-3 py-2 rounded font-label text-label-lg transition-colors ${isActive
      ? 'bg-lavender-tint text-on-lavender-tint'
      : 'hover:bg-surface-subtle text-on-surface'
    }`;

  const settingsNavClass = ({ isActive }) =>
    navItemClass({ isActive: isActive || location.pathname.startsWith('/settings') });

  const inventoryNavClass = ({ isActive }) =>
    navItemClass({
      isActive: isActive || location.pathname.startsWith('/stocks') || location.pathname.startsWith('/products'),
    });

  const getAlertCategory = (a) => {
    if (a.category) return a.category;
    if (a.id?.startsWith('stock-')) return 'stock';
    if (a.id?.startsWith('sale-')) return 'receivable';
    if (a.id?.startsWith('purchase-')) return 'payable';
    return 'stock';
  };

  const getAlertIcon = (category) => {
    if (category === 'receivable') return 'account_balance_wallet';
    if (category === 'payable') return 'local_shipping';
    return 'inventory_2';
  };

  const allAlerts = alerts.alerts || [];
  const criticalCount =
    alerts.summary?.criticalCount ??
    allAlerts.filter((a) => (a.badgeTone || a.severity) === 'danger').length;
  const stockAlertCount =
    alerts.summary?.lowStockCount ??
    allAlerts.filter((a) => getAlertCategory(a) === 'stock').length;
  const receivableAlertCount =
    alerts.summary?.receivableCount ??
    allAlerts.filter((a) => getAlertCategory(a) === 'receivable').length;
  const payableAlertCount =
    alerts.summary?.payableCount ??
    allAlerts.filter((a) => getAlertCategory(a) === 'payable').length;

  const activeAlertFilter =
    alertFilter === 'payable' && !can('viewPurchaseCost') ? 'all' : alertFilter;
  const filteredAlerts =
    activeAlertFilter === 'all'
      ? allAlerts
      : allAlerts.filter((a) => getAlertCategory(a) === activeAlertFilter);

  const alertTabs = [
    { id: 'all', label: 'All', count: allAlerts.length },
    { id: 'stock', label: 'Stock', count: stockAlertCount },
    { id: 'receivable', label: 'Receivables', count: receivableAlertCount },
    ...(can('viewPurchaseCost')
      ? [{ id: 'payable', label: 'Payables', count: payableAlertCount }]
      : []),
  ];

  const alertsUpdatedLabel = alerts.updatedAt
    ? new Date(alerts.updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : null;

  return (
    <div className="min-h-screen flex bg-main-bg">
      {/* Mobile backdrop */}
      {mobileOpen && (
        <div
          onClick={() => setMobileOpen(false)}
          className="no-print fixed inset-0 bg-black/30 z-30 lg:hidden"
        />
      )}

      {/* Left Collapsible Sidebar */}
      <aside
        className={`no-print fixed lg:static inset-y-0 left-0 z-40 ${collapsed ? 'w-16' : 'w-60'
          } ${mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
          } shrink-0 min-h-screen bg-surface border-r border-border flex flex-col transition-all`}
      >
        <div className="overflow-y-auto flex-1">
          <div className="h-14 px-4 border-b border-border flex items-center justify-between gap-gutter-sm">
            <Link to="/" className="flex items-center gap-gutter-sm min-w-0">
              {profile?.logoUrl && !logoError ? (
                <img
                  src={optimizeImageUrl(profile.logoUrl, { width: 128, height: 128, crop: 'limit' })}
                  alt={profile?.shopName || 'Shop Logo'}
                  onError={() => setLogoError(true)}
                  className="w-9 h-9 rounded-lg object-contain p-0.5 border border-border shrink-0 bg-surface"
                />
              ) : (
                <span className="w-9 h-9 rounded-lg bg-primary text-on-primary flex items-center justify-center shrink-0">
                  <Icon name="tire_repair" />
                </span>
              )}
              {!collapsed && (
                <span className="font-headline text-title-md text-on-surface truncate">
                  {profile?.shopName || 'TyreFlow'}
                </span>
              )}
            </Link>
            <button
              type="button"
              onClick={() => setCollapsed((c) => !c)}
              aria-label="Collapse sidebar"
              className="hidden lg:flex w-7 h-7 rounded hover:bg-lavender-tint text-on-surface-muted hover:text-on-lavender-tint items-center justify-center cursor-pointer"
            >
              <Icon name={collapsed ? 'menu' : 'menu_open'} />
            </button>
          </div>

          <nav aria-label="Main navigation" className="p-3 flex flex-col gap-gutter-xs">
            <Link
              to="/sales/new"
              title={collapsed ? 'New Bill (POS)' : undefined}
              onMouseEnter={() => prefetchRoute('/sales/new')}
              onFocus={() => prefetchRoute('/sales/new')}
              className="mb-1 flex items-center justify-center gap-2 px-3 py-2 rounded bg-primary hover:bg-primary-hover text-on-primary font-label text-label-lg transition-colors"
            >
              <Icon name="point_of_sale" className="text-title-md shrink-0" />
              {!collapsed && <span className="truncate">+ New Bill (POS)</span>}
            </Link>

            <NavLink
              to="/"
              end
              title={collapsed ? 'Dashboard' : undefined}
              onMouseEnter={() => prefetchRoute('/')}
              onFocus={() => prefetchRoute('/')}
              className={navItemClass}
            >
              <Icon name="dashboard" className="text-title-md shrink-0" />
              {!collapsed && <span className="truncate">Dashboard</span>}
            </NavLink>

            <NavLink
              to="/sales"
              title={collapsed ? 'Billing' : undefined}
              onMouseEnter={() => prefetchRoute('/sales')}
              onFocus={() => prefetchRoute('/sales')}
              className={navItemClass}
            >
              <Icon name="point_of_sale" className="text-title-md shrink-0" />
              {!collapsed && <span className="truncate">Billing</span>}
            </NavLink>

            {can('viewPurchaseCost') && (
              <NavLink
                to="/purchases"
                title={collapsed ? 'Purchases' : undefined}
                onMouseEnter={() => prefetchRoute('/purchases')}
                onFocus={() => prefetchRoute('/purchases')}
                className={navItemClass}
              >
                <Icon name="shopping_cart" className="text-title-md shrink-0" />
                {!collapsed && <span className="truncate">Purchases</span>}
              </NavLink>
            )}

            <NavLink
              to="/stocks"
              title={collapsed ? 'Tyres & Stock' : undefined}
              onMouseEnter={() => prefetchRoute('/stocks')}
              onFocus={() => prefetchRoute('/stocks')}
              className={inventoryNavClass}
            >
              <Icon name="tire_repair" className="text-title-md shrink-0" />
              {!collapsed && (
                <span className="flex-1 flex items-center justify-between min-w-0 gap-2">
                  <span className="truncate">Tyres &amp; Stock</span>
                  {alerts.lowStockCount > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full bg-warning-bg text-on-warning-bg font-label text-label-sm tabular-nums shrink-0">
                      {alerts.lowStockCount}
                    </span>
                  )}
                </span>
              )}
            </NavLink>

            <NavLink
              to="/customers"
              title={collapsed ? 'Customers' : undefined}
              onMouseEnter={() => prefetchRoute('/customers')}
              onFocus={() => prefetchRoute('/customers')}
              className={navItemClass}
            >
              <Icon name="group" className="text-title-md shrink-0" />
              {!collapsed && <span className="truncate">Customers</span>}
            </NavLink>

            {can('viewPurchaseCost') && (
              <NavLink
                to="/suppliers"
                title={collapsed ? 'Suppliers' : undefined}
                onMouseEnter={() => prefetchRoute('/suppliers')}
                onFocus={() => prefetchRoute('/suppliers')}
                className={navItemClass}
              >
                <Icon name="local_shipping" className="text-title-md shrink-0" />
                {!collapsed && <span className="truncate">Suppliers</span>}
              </NavLink>
            )}

            <NavLink
              to="/expenses"
              title={collapsed ? 'Expenses' : undefined}
              onMouseEnter={() => prefetchRoute('/expenses')}
              onFocus={() => prefetchRoute('/expenses')}
              className={navItemClass}
            >
              <Icon name="receipt" className="text-title-md shrink-0" />
              {!collapsed && <span className="truncate">Expenses</span>}
            </NavLink>

            <NavLink
              to="/reports"
              title={collapsed ? 'Reports' : undefined}
              onMouseEnter={() => prefetchRoute('/reports')}
              onFocus={() => prefetchRoute('/reports')}
              className={navItemClass}
            >
              <Icon name="bar_chart" className="text-title-md shrink-0" />
              {!collapsed && <span className="truncate">Reports</span>}
            </NavLink>

            {(can('manageUsers') || can('manageBackups')) && (
              <NavLink
                to={can('manageUsers') ? '/settings/profile' : '/settings/backup'}
                title={collapsed ? 'Settings' : undefined}
                onMouseEnter={() => prefetchRoute(can('manageUsers') ? '/settings/profile' : '/settings/backup')}
                onFocus={() => prefetchRoute(can('manageUsers') ? '/settings/profile' : '/settings/backup')}
                className={settingsNavClass}
              >
                <Icon name="settings" className="text-title-md shrink-0" />
                {!collapsed && <span className="truncate">Settings</span>}
              </NavLink>
            )}
          </nav>
        </div>
      </aside>

      {/* Main Content Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="no-print h-14 bg-surface border-b border-border px-3 sm:px-4 lg:px-5 flex items-center justify-between gap-2 sm:gap-gutter-lg sticky top-0 z-20">
          <div className="flex items-center gap-2 flex-1 min-w-0 max-w-md relative" ref={searchRef}>
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden w-9 h-9 shrink-0 rounded border border-border flex items-center justify-center cursor-pointer"
              aria-label="Open menu"
            >
              <Icon name="menu" />
            </button>
            <label className="relative flex items-center flex-1 min-w-0">
              <Icon name="search" className="text-title-md text-on-surface-muted absolute left-3 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="search"
                value={searchQ}
                onChange={(e) => setSearchQ(e.target.value)}
                onFocus={() => searchResults.length > 0 && setSearchOpen(true)}
                onBlur={() => setTimeout(() => setSearchOpen(false), 180)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && searchResults.length > 0) {
                    e.preventDefault();
                    navigate(searchResults[0].to);
                    setSearchQ('');
                    setSearchOpen(false);
                  }
                }}
                placeholder="Search invoices, tyres (195/65 R15), customers..."
                className="w-full min-w-0 pl-9 pr-3 md:pr-14 py-1.5 bg-surface-subtle border border-border rounded text-body-md text-on-surface placeholder:text-on-surface-muted focus:outline-none focus:border-brand-purple focus:ring-1 focus:ring-brand-purple"
              />
              <kbd className="hidden md:inline-block absolute right-2.5 px-1.5 py-0.5 text-[10px] font-mono text-on-surface-muted bg-surface border border-border rounded pointer-events-none">
                ⌘K
              </kbd>
            </label>

            {searchOpen && (searching || searchResults.length > 0 || searchQ.trim().length > 0) && (
              <div className="fixed inset-x-3 top-16 sm:inset-auto sm:top-auto sm:left-0 sm:right-0 sm:mt-1.5 bg-surface border border-border rounded-xl sm:rounded-md shadow-lg z-40 divide-y divide-border max-h-[65vh] sm:max-h-80 overflow-y-auto">
                {searching ? (
                  Array.from({ length: 3 }).map((_, i) => (
                    <div key={i} className="px-3 py-2.5 flex items-center justify-between gap-2">
                      <div className="flex flex-col gap-1.5 flex-1">
                        <Shimmer className="h-3.5 w-32 rounded" />
                        <Shimmer className="h-3 w-48 rounded" />
                      </div>
                      <Shimmer className="h-4 w-12 rounded" />
                    </div>
                  ))
                ) : searchResults.length === 0 ? (
                  <div className="px-3 py-3 text-body-sm text-on-surface-muted text-center">
                    No matching tyres, invoices, customers, or suppliers.
                  </div>
                ) : (
                  searchResults.map((r) => (
                    <button
                      key={`${r.type}-${r.id}`}
                      type="button"
                      onMouseDown={() => {
                        navigate(r.to);
                        setSearchQ('');
                        setSearchOpen(false);
                      }}
                      className="w-full px-3 py-2 text-left hover:bg-lavender-tint flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <span className="block min-w-0">
                        <span className="block font-label text-label-sm text-on-surface truncate">{r.title}</span>
                        <span className="block font-body text-body-sm text-on-surface-muted truncate">{r.subtitle}</span>
                      </span>
                      <span className="px-2 py-0.5 rounded bg-surface-subtle text-on-surface-muted font-mono text-mono-sm uppercase shrink-0">
                        {r.type}
                      </span>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>

          <div className="flex items-center gap-1.5 sm:gap-gutter-md shrink-0">
            {/* Notifications */}
            <div className="relative" ref={alertsRef}>
              <button
                type="button"
                onClick={() => {
                  setAlertsOpen((o) => !o);
                  setProfileOpen(false);
                }}
                aria-label="Notifications"
                className="relative w-9 h-9 rounded border border-border bg-surface hover:bg-surface-subtle flex items-center justify-center text-on-surface cursor-pointer"
              >
                <Icon name="notifications" />
                {alerts.count > 0 && (
                  <span className="absolute -top-1 -right-1 inline-flex items-center justify-center min-w-4 h-4 px-1 rounded-full bg-primary text-on-primary font-label text-label-sm tabular-nums">
                    {alerts.count}
                  </span>
                )}
              </button>

              {alertsOpen && (
                <>
                  <div
                    onClick={() => setAlertsOpen(false)}
                    className="fixed inset-0 bg-black/25 z-30 sm:hidden"
                    aria-hidden="true"
                  />
                  <div className="fixed inset-x-3 top-16 sm:inset-auto sm:top-auto sm:right-0 sm:mt-2 sm:w-96 bg-surface border border-border rounded-xl shadow-xl z-40 overflow-hidden flex flex-col max-h-[calc(100vh-5.5rem)] sm:max-h-[30rem]">
                    <div className="px-3.5 py-2.5 border-b border-border flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <Icon name="notifications_active" className="text-title-md text-brand-purple shrink-0" />
                        <span className="font-label text-label-lg text-on-surface truncate">Live Alerts</span>
                        <span className="px-1.5 py-0.5 rounded-full bg-surface-subtle border border-border font-label text-label-sm text-on-surface-muted tabular-nums shrink-0">
                          {alerts.count}
                        </span>
                        {criticalCount > 0 && (
                          <span className="px-1.5 py-0.5 rounded-full bg-danger-bg text-on-danger-bg font-label text-label-sm tabular-nums shrink-0">
                            {criticalCount} critical
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={handleRefreshAlerts}
                          disabled={alertsRefreshing}
                          aria-label="Refresh alerts"
                          title="Refresh alerts"
                          className="w-7 h-7 rounded hover:bg-surface-subtle text-on-surface-muted hover:text-on-surface flex items-center justify-center cursor-pointer disabled:opacity-60"
                        >
                          <Icon name="refresh" className={`text-title-md ${alertsRefreshing ? 'animate-spin' : ''}`} />
                        </button>
                        <button
                          type="button"
                          onClick={() => setAlertsOpen(false)}
                          aria-label="Close alerts"
                          className="sm:hidden w-7 h-7 rounded hover:bg-surface-subtle text-on-surface-muted hover:text-on-surface flex items-center justify-center cursor-pointer"
                        >
                          <Icon name="close" className="text-title-md" />
                        </button>
                      </div>
                    </div>

                    <div className="px-3.5 py-2 border-b border-border bg-surface-subtle flex items-center gap-1.5 overflow-x-auto">
                      {alertTabs.map((tab) => {
                        const active = activeAlertFilter === tab.id;
                        return (
                          <button
                            key={tab.id}
                            type="button"
                            onClick={() => setAlertFilter(tab.id)}
                            className={`shrink-0 whitespace-nowrap inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-label text-label-sm transition-colors cursor-pointer ${
                              active
                                ? 'bg-lavender-tint text-on-lavender-tint'
                                : 'bg-surface border border-border text-on-surface-muted hover:text-on-surface'
                            }`}
                          >
                            <span>{tab.label}</span>
                            <span className="tabular-nums opacity-80">{tab.count}</span>
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex-1 overflow-y-auto divide-y divide-border">
                      {alertsLoading ? (
                        Array.from({ length: 3 }).map((_, i) => (
                          <div key={i} className="px-3.5 py-3 flex items-start gap-2.5">
                            <Shimmer className="w-8 h-8 rounded-lg shrink-0" />
                            <div className="flex flex-col gap-1.5 flex-1">
                              <Shimmer className="h-3.5 w-44 rounded" />
                              <Shimmer className="h-3 w-32 rounded" />
                            </div>
                          </div>
                        ))
                      ) : filteredAlerts.length === 0 ? (
                        <div className="p-6 text-center font-body text-body-sm text-on-surface-muted">
                          {allAlerts.length === 0
                            ? 'All clear — no low stock or overdue dues.'
                            : 'No alerts in this category.'}
                        </div>
                      ) : (
                        filteredAlerts.map((a) => {
                          const category = getAlertCategory(a);
                          const tone = a.badgeTone || (a.severity === 'danger' ? 'danger' : 'warning');
                          const badgeText = a.badge || (tone === 'danger' ? 'Critical' : 'Attention');
                          const toneBadgeClass =
                            tone === 'danger'
                              ? 'bg-danger-bg text-on-danger-bg'
                              : 'bg-warning-bg text-on-warning-bg';
                          return (
                            <button
                              key={a.id}
                              type="button"
                              onClick={() => {
                                setAlertsOpen(false);
                                navigate(a.to);
                              }}
                              className="w-full px-3.5 py-2.5 text-left hover:bg-surface-subtle cursor-pointer flex items-start gap-2.5 transition-colors"
                            >
                              <span
                                className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${toneBadgeClass}`}
                              >
                                <Icon name={getAlertIcon(category)} className="text-title-md" />
                              </span>
                              <span className="flex-1 min-w-0 flex flex-col gap-0.5">
                                <span className="flex items-center justify-between gap-2">
                                  <span className="font-label text-label-sm text-on-surface truncate">
                                    {a.title}
                                  </span>
                                  <span
                                    className={`shrink-0 px-1.5 py-0.5 rounded-full font-label text-[11px] leading-tight ${toneBadgeClass}`}
                                  >
                                    {badgeText}
                                  </span>
                                </span>
                                <span className="flex items-center justify-between gap-2">
                                  <span className="font-body text-body-sm text-on-surface-muted truncate">
                                    {a.detail}
                                  </span>
                                  {(a.metric || a.relativeTime) && (
                                    <span className="shrink-0 font-label text-[11px] text-on-surface-muted tabular-nums">
                                      {a.metric || a.relativeTime}
                                    </span>
                                  )}
                                </span>
                                {a.metric && a.relativeTime && (
                                  <span className="font-body text-[11px] text-on-surface-muted">
                                    {a.relativeTime}
                                  </span>
                                )}
                              </span>
                              <Icon
                                name="chevron_right"
                                className="text-body-md text-on-surface-muted shrink-0 self-center"
                              />
                            </button>
                          );
                        })
                      )}
                    </div>

                    <div className="px-3.5 py-2 border-t border-border bg-surface-subtle flex items-center justify-between gap-2 text-body-sm">
                      <span className="text-on-surface-muted truncate">
                        {alertsUpdatedLabel ? `Updated ${alertsUpdatedLabel}` : `${alerts.count} active alerts`}
                      </span>
                      <div className="flex items-center gap-3 shrink-0 font-label text-label-sm">
                        <Link
                          to="/products/low-stock"
                          onClick={() => setAlertsOpen(false)}
                          className="text-primary hover:text-primary-hover"
                        >
                          Low Stock
                        </Link>
                        <Link
                          to="/customers/summary"
                          onClick={() => setAlertsOpen(false)}
                          className="text-primary hover:text-primary-hover"
                        >
                          Customers
                        </Link>
                      </div>
                    </div>
                  </div>
                </>
              )}
            </div>

            {/* User Profile */}
            <div className="relative" ref={profileRef}>
              <button
                type="button"
                onClick={() => {
                  setProfileOpen((o) => !o);
                  setAlertsOpen(false);
                }}
                className="flex items-center gap-gutter-sm pl-1.5 sm:pl-2 pr-2 sm:pr-2.5 py-1 rounded border border-border bg-surface hover:bg-surface-subtle cursor-pointer"
              >
                {user?.avatarUrl ? (
                  <img
                    src={optimizeImageUrl(user.avatarUrl, { width: 96, height: 96, crop: 'fill' })}
                    alt={user.name || 'User'}
                    className="w-7 h-7 rounded-full object-cover border border-border shrink-0"
                  />
                ) : (
                  <span className="w-7 h-7 rounded-full bg-lavender-tint text-on-lavender-tint flex items-center justify-center font-label text-label-sm shrink-0">
                    {initials}
                  </span>
                )}
                <span className="text-left hidden sm:block">
                  <span className="block font-label text-label-sm text-on-surface">{user?.name}</span>
                  <span className="block font-body text-body-sm text-on-surface-muted">
                    {user?.role} • {profile?.city || profile?.state || 'Store'}
                  </span>
                </span>
                <Icon name="expand_more" className="text-body-md text-on-surface-muted" />
              </button>

              {profileOpen && (
                <div className="absolute right-0 mt-2 w-56 max-w-[calc(100vw-1.5rem)] bg-surface border border-border rounded-lg shadow-lg z-40 py-1">
                  <div className="sm:hidden px-3.5 py-2 border-b border-border">
                    <div className="font-label text-label-sm text-on-surface truncate">{user?.name}</div>
                    <div className="font-body text-body-sm text-on-surface-muted truncate">
                      {user?.role} • {profile?.city || profile?.state || profile?.shopName || 'Store'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={openMyProfileModal}
                    className="w-full text-left px-3.5 py-2 text-body-md text-on-surface hover:bg-surface-subtle cursor-pointer flex items-center gap-2.5"
                  >
                    <Icon name="person" className="text-title-md text-on-surface-muted shrink-0" />
                    <span>My Profile</span>
                  </button>
                  {can('manageUsers') && (
                    <Link
                      to="/settings/profile"
                      onClick={() => setProfileOpen(false)}
                      className="flex items-center gap-2.5 px-3.5 py-2 text-body-md text-on-surface hover:bg-surface-subtle"
                    >
                      <Icon name="storefront" className="text-title-md text-on-surface-muted shrink-0" />
                      <span>Business Profile</span>
                    </Link>
                  )}
                  {can('manageUsers') && (
                    <Link
                      to="/settings/users"
                      onClick={() => setProfileOpen(false)}
                      className="flex items-center gap-2.5 px-3.5 py-2 text-body-md text-on-surface hover:bg-surface-subtle"
                    >
                      <Icon name="manage_accounts" className="text-title-md text-on-surface-muted shrink-0" />
                      <span>Staff &amp; Permissions</span>
                    </Link>
                  )}
                  {can('manageBackups') && (
                    <Link
                      to="/settings/backup"
                      onClick={() => setProfileOpen(false)}
                      className="flex items-center gap-2.5 px-3.5 py-2 text-body-md text-on-surface hover:bg-surface-subtle"
                    >
                      <Icon name="backup" className="text-title-md text-on-surface-muted shrink-0" />
                      <span>Backup &amp; Restore</span>
                    </Link>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setProfileOpen(false);
                      setGuideOpen(true);
                    }}
                    className="w-full text-left px-3.5 py-2 text-body-md text-on-surface hover:bg-surface-subtle cursor-pointer flex items-center gap-2.5"
                  >
                    <Icon name="help_outline" className="text-title-md text-on-surface-muted shrink-0" />
                    <span>Quick Start Guide</span>
                  </button>
                  <button
                    type="button"
                    onClick={logout}
                    className="w-full text-left px-3.5 py-2 text-body-md text-on-danger-bg hover:bg-danger-bg cursor-pointer flex items-center gap-2.5"
                  >
                    <Icon name="logout" className="text-title-md shrink-0" />
                    <span>Sign Out</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="p-3.5 sm:p-page-margin flex-1 flex flex-col gap-gutter-lg">
          <RouteErrorBoundary resetKey={location.pathname}>
            <Suspense
              fallback={
                <div className="flex flex-col gap-gutter-lg">
                  <KpiGridSkeleton count={4} />
                  <TableSkeleton columns={['Loading', 'Details', 'Status', 'Value']} rows={4} />
                </div>
              }
            >
              <Outlet />
            </Suspense>
          </RouteErrorBoundary>
        </main>
      </div>

      <WorkflowGuideModal open={guideOpen} onClose={() => setGuideOpen(false)} />

      <Modal
        open={myProfileOpen}
        title="My Profile"
        onClose={() => setMyProfileOpen(false)}
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleSaveMyProfile} className="flex flex-col gap-4">
          <ImageUploadField
            label="Profile Photo"
            value={myProfileForm.avatarUrl}
            publicId={myProfileForm.avatarPublicId}
            folder="avatars"
            maxDim={600}
            shape="circle"
            onChange={({ url, publicId }) =>
              setMyProfileForm((f) => ({ ...f, avatarUrl: url, avatarPublicId: publicId }))
            }
          />
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm text-on-surface">Full Name *</span>
            <input
              required
              minLength={2}
              value={myProfileForm.name}
              onChange={(e) => setMyProfileForm((f) => ({ ...f, name: e.target.value }))}
              className="px-3 py-2 border border-border rounded text-body-md"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm text-on-surface">Email</span>
            <input
              type="email"
              value={myProfileForm.email}
              onChange={(e) => setMyProfileForm((f) => ({ ...f, email: e.target.value }))}
              placeholder="name@shop.com"
              className="px-3 py-2 border border-border rounded text-body-md"
            />
          </label>
          <div className="flex justify-end gap-2 pt-2 border-t border-border">
            <button
              type="button"
              onClick={() => setMyProfileOpen(false)}
              className="px-4 py-2 border border-border rounded font-label text-label-sm cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={myProfileSaving}
              className="px-5 py-2 bg-primary hover:bg-primary-hover text-on-primary rounded font-label text-label-lg cursor-pointer disabled:opacity-60"
            >
              {myProfileSaving ? 'Saving...' : 'Save Profile'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
