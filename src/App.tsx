import React from 'react';
import { Building2, LogIn, Layers, ShieldCheck, Boxes } from 'lucide-react';
import {
  getCurrentUser,
  loginWithPassword,
  logOut,
  registerWithPassword,
  type AppUser,
} from './lib/api.ts';
import { generateId } from './lib/format.ts';
import {
  AppleButton,
  AppleInput,
  AppleModal,
  AppleSelect,
  ErrorBoundary,
  SegmentedControl,
  SquircleCard,
  ToastBannerHost,
} from './components/ui/AppleKit.tsx';
import { AppShell } from './components/layout/AppShell.tsx';
import { DashboardOverview } from './pages/DashboardOverview.tsx';
import { InventoryPage } from './pages/InventoryPage.tsx';
import { WarehousePage } from './pages/WarehousePage.tsx';
import { OrdersPage } from './pages/OrdersPage.tsx';
import { ProcurementPage } from './pages/ProcurementPage.tsx';
import { LogisticsPage } from './pages/LogisticsPage.tsx';
import { ChannelsPage } from './pages/ChannelsPage.tsx';
import { ReturnsFinancePage } from './pages/ReturnsFinancePage.tsx';
import { DataManagementPage } from './pages/DataManagementPage.tsx';
import { AnalyticsPage } from './pages/AnalyticsPage.tsx';
import { HandheldPage } from './pages/HandheldPage.tsx';
import { AdministrationPage } from './pages/AdministrationPage.tsx';
import {
  createTenantWorkspace,
  fetchTenantBundle,
  listUserWorkspaces,
  seedSampleOperationsData,
} from './services/wmsService.ts';
import {
  computeAvailableStock,
  type AuditLog,
  type ChannelConnection,
  type DataOperationJob,
  type InventoryBalance,
  type NavSectionKey,
  type PlanId,
  type Product,
  type PurchaseOrder,
  type ReturnRequest,
  type SalesOrder,
  type Shipment,
  type StockLedgerEntry,
  type Tenant,
  type TenantMember,
  type ToastItem,
  type UserWorkspaceRef,
  type Warehouse,
} from './types/domain.ts';

function WorkspaceApp() {
  const [authReady, setAuthReady] = React.useState(false);
  const [user, setUser] = React.useState<AppUser | null>(null);
  const [signingIn, setSigningIn] = React.useState(false);
  const [authMode, setAuthMode] = React.useState<'login' | 'register'>('login');
  const [authEmail, setAuthEmail] = React.useState('');
  const [authPassword, setAuthPassword] = React.useState('');
  const [authDisplayName, setAuthDisplayName] = React.useState('');
  const [authError, setAuthError] = React.useState('');

  const [darkMode, setDarkMode] = React.useState<boolean>(() => {
    try {
      return localStorage.getItem('meridian_theme') === 'dark';
    } catch {
      return false;
    }
  });

  React.useEffect(() => {
    const root = document.documentElement;
    if (darkMode) root.classList.add('dark');
    else root.classList.remove('dark');
    try {
      localStorage.setItem('meridian_theme', darkMode ? 'dark' : 'light');
    } catch {
      // ignore storage errors
    }
  }, [darkMode]);

  const [workspaces, setWorkspaces] = React.useState<UserWorkspaceRef[]>([]);
  const [activeTenantId, setActiveTenantId] = React.useState<string>('');
  const [loadingWorkspaces, setLoadingWorkspaces] = React.useState(false);

  // Tenant Bundle State
  const [tenant, setTenant] = React.useState<Tenant | null>(null);
  const [members, setMembers] = React.useState<TenantMember[]>([]);
  const [warehouses, setWarehouses] = React.useState<Warehouse[]>([]);
  const [products, setProducts] = React.useState<Product[]>([]);
  const [inventory, setInventory] = React.useState<InventoryBalance[]>([]);
  const [ledger, setLedger] = React.useState<StockLedgerEntry[]>([]);
  const [orders, setOrders] = React.useState<SalesOrder[]>([]);
  const [purchaseOrders, setPurchaseOrders] = React.useState<PurchaseOrder[]>([]);
  const [shipments, setShipments] = React.useState<Shipment[]>([]);
  const [channels, setChannels] = React.useState<ChannelConnection[]>([]);
  const [returns, setReturns] = React.useState<ReturnRequest[]>([]);
  const [dataJobs, setDataJobs] = React.useState<DataOperationJob[]>([]);
  const [auditLogs, setAuditLogs] = React.useState<AuditLog[]>([]);

  const [activeSection, setActiveSection] = React.useState<NavSectionKey>('overview');
  const [selectedWarehouseId, setSelectedWarehouseId] = React.useState<string>('ALL');
  const [globalSearch, setGlobalSearch] = React.useState('');
  const [seeding, setSeeding] = React.useState(false);
  const [toasts, setToasts] = React.useState<ToastItem[]>([]);

  // Workspace Creation Form
  const [newWorkspaceOpen, setNewWorkspaceOpen] = React.useState(false);
  const [orgName, setOrgName] = React.useState('');
  const [planId, setPlanId] = React.useState<PlanId>('growth');
  const [currency, setCurrency] = React.useState('USD');
  const [creatingTenant, setCreatingTenant] = React.useState(false);

  const notify = React.useCallback(
    (variant: ToastItem['variant'], title: string, message: string) => {
      const id = generateId('tst');
      setToasts((prev) => [...prev.slice(-3), { id, variant, title, message }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4500);
    },
    [],
  );

  const loadTenantData = React.useCallback(async (tid: string) => {
    if (!tid) return;
    const bundle = await fetchTenantBundle(tid);
    setTenant(bundle.tenant);
    setMembers(bundle.members);
    setWarehouses(bundle.warehouses);
    setProducts(bundle.products);
    setInventory(bundle.inventory);
    setLedger(bundle.ledger);
    setOrders(bundle.orders);
    setPurchaseOrders(bundle.purchaseOrders);
    setShipments(bundle.shipments);
    setChannels(bundle.channels);
    setReturns(bundle.returns);
    setDataJobs(bundle.dataJobs);
    setAuditLogs(bundle.auditLogs);
  }, []);

  const hydrateUserSession = React.useCallback(
    async (u: AppUser | null) => {
      setUser(u);
      setAuthReady(true);
      if (!u) {
        setWorkspaces([]);
        setActiveTenantId('');
        setTenant(null);
        return;
      }
      setLoadingWorkspaces(true);
      try {
        const list = await listUserWorkspaces(u.uid);
        setWorkspaces(list);
        if (list.length > 0) {
          const targetId = list[0].tenantId;
          setActiveTenantId(targetId);
          await loadTenantData(targetId);
        }
      } catch (err) {
        notify('danger', 'Workspace Load Error', err instanceof Error ? err.message : 'Unable to load workspace');
      } finally {
        setLoadingWorkspaces(false);
      }
    },
    [loadTenantData, notify],
  );

  React.useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const current = await getCurrentUser();
        if (active) await hydrateUserSession(current);
      } catch (err) {
        if (active) {
          setAuthReady(true);
          notify('danger', 'Session Error', err instanceof Error ? err.message : 'Unable to verify session');
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [hydrateUserSession, notify]);

  async function handleAuthSubmit(e: React.FormEvent) {
    e.preventDefault();
    setAuthError('');
    setSigningIn(true);
    try {
      const authedUser =
        authMode === 'register'
          ? await registerWithPassword(authEmail, authPassword, authDisplayName)
          : await loginWithPassword(authEmail, authPassword);
      setAuthPassword('');
      await hydrateUserSession(authedUser);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to sign in';
      setAuthError(msg);
      notify(
        'danger',
        authMode === 'register' ? 'Registration Failed' : 'Sign-In Failed',
        msg,
      );
    } finally {
      setSigningIn(false);
    }
  }

  async function handleSignOut() {
    try {
      await logOut();
    } finally {
      await hydrateUserSession(null);
    }
  }

  async function handleCreateTenant(e: React.FormEvent) {
    e.preventDefault();
    if (!user || !orgName.trim()) return;
    setCreatingTenant(true);
    try {
      const tid = await createTenantWorkspace({
        uid: user.uid,
        email: user.email || '',
        displayName: user.displayName || user.email?.split('@')[0] || 'Owner',
        orgName,
        planId,
        currency,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
      });
      const list = await listUserWorkspaces(user.uid);
      setWorkspaces(list);
      setActiveTenantId(tid);
      setSelectedWarehouseId('ALL');
      await loadTenantData(tid);
      setOrgName('');
      setNewWorkspaceOpen(false);
      notify('success', 'Workspace Provisioned', `${orgName} is ready for operations.`);
    } catch (err) {
      notify('danger', 'Workspace Creation Failed', err instanceof Error ? err.message : 'Error');
    } finally {
      setCreatingTenant(false);
    }
  }

  async function handleSwitchTenant(tid: string) {
    setActiveTenantId(tid);
    setSelectedWarehouseId('ALL');
    await loadTenantData(tid);
  }

  async function handleSeedDemo() {
    if (!user || !tenant) return;
    setSeeding(true);
    try {
      await seedSampleOperationsData({
        tenantId: tenant.id,
        uid: user.uid,
        email: user.email || '',
      });
      await loadTenantData(tenant.id);
      notify('success', 'Sample Dataset Loaded', 'Added 3 warehouses, 5 SKUs, 3 channels, and live orders.');
    } catch (err) {
      notify('danger', 'Seeding Error', err instanceof Error ? err.message : 'Unable to seed sample data');
    } finally {
      setSeeding(false);
    }
  }

  const lowStockAlertsCount = React.useMemo(() => {
    const pMap = new Map(products.map((p) => [p.id, p]));
    return inventory.filter((b) => computeAvailableStock(b) <= (pMap.get(b.productId)?.reorderPoint ?? 15)).length;
  }, [inventory, products]);

  if (!authReady || loadingWorkspaces) {
    return (
      <div className="min-h-screen bg-[#F5F6F8] dark:bg-[#0B0D14] flex items-center justify-center p-6">
        <div className="text-center">
          <div className="font-display text-lg font-semibold text-[#171923] dark:text-[#F1F3F9]">
            Meridian WMS
          </div>
          <p className="text-xs text-[#737784] mt-1">Initializing secure multi-tenant workspace...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-[#F5F6F8] dark:bg-[#0B0D14] flex items-center justify-center p-6">
        <div className="max-w-4xl w-full grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
          <SquircleCard className="flex flex-col justify-between p-8">
            <div>
              <div className="font-display text-xl font-bold tracking-tight text-[#171923] dark:text-[#F1F3F9]">
                Meridian WMS
              </div>
              <h1 className="mt-4 font-display text-2xl font-semibold text-[#171923] dark:text-[#F1F3F9] leading-snug text-balance">
                Multi-Tenant Warehouse, Order &amp; Inventory Platform
              </h1>
              <p className="mt-3 text-sm text-[#737784] dark:text-[#949BAE] leading-relaxed">
                Centralize multi-warehouse stock ledgers, atomic order reservations, hybrid own + 3PL fulfilment, procurement GRNs, and spreadsheet import/export in one unified workspace.
              </p>
            </div>
            <div className="mt-8 pt-6 border-t border-[#E8EAF0] dark:border-[#232838] grid grid-cols-3 gap-4 text-xs">
              <div>
                <Boxes className="w-4 h-4 text-[#303F85] dark:text-[#7E8FE0] mb-1.5" />
                <div className="font-semibold text-[#171923] dark:text-[#F1F3F9]">Atomic Stock</div>
                <div className="text-[#737784] mt-0.5">Zero oversell ledger</div>
              </div>
              <div>
                <Layers className="w-4 h-4 text-[#303F85] dark:text-[#7E8FE0] mb-1.5" />
                <div className="font-semibold text-[#171923] dark:text-[#F1F3F9]">Hybrid 3PL</div>
                <div className="text-[#737784] mt-0.5">Own &amp; external nodes</div>
              </div>
              <div>
                <ShieldCheck className="w-4 h-4 text-[#303F85] dark:text-[#7E8FE0] mb-1.5" />
                <div className="font-semibold text-[#171923] dark:text-[#F1F3F9]">Tenant Isolated</div>
                <div className="text-[#737784] mt-0.5">Role-scoped access</div>
              </div>
            </div>
          </SquircleCard>

          <SquircleCard className="flex flex-col justify-center p-8">
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-display text-lg font-semibold text-[#171923] dark:text-[#F1F3F9]">
                {authMode === 'login' ? 'Sign in to your workspace' : 'Create operator account'}
              </h2>
            </div>
            <p className="mt-1.5 text-xs text-[#737784] dark:text-[#949BAE]">
              {authMode === 'login'
                ? 'Authenticate with your SQL-backed account to access your multi-tenant operations workspace.'
                : 'Register an account to provision an isolated multi-tenant operations workspace.'}
            </p>
            <div className="mt-5">
              <SegmentedControl
                value={authMode}
                onChange={(m) => {
                  setAuthMode(m);
                  setAuthError('');
                }}
                options={[
                  { value: 'login', label: 'Sign In' },
                  { value: 'register', label: 'Create Account' },
                ]}
              />
            </div>
            <form onSubmit={handleAuthSubmit} className="mt-5 space-y-3.5">
              {authMode === 'register' && (
                <AppleInput
                  label="Full Name"
                  required
                  value={authDisplayName}
                  onChange={(e) => setAuthDisplayName(e.target.value)}
                  placeholder="Aarav Mehta"
                />
              )}
              <AppleInput
                label="Email Address"
                type="email"
                required
                value={authEmail}
                onChange={(e) => setAuthEmail(e.target.value)}
                placeholder="operator@company.com"
              />
              <AppleInput
                label="Password"
                type="password"
                required
                minLength={6}
                value={authPassword}
                onChange={(e) => setAuthPassword(e.target.value)}
                placeholder="Minimum 6 characters"
              />
              {authError && (
                <div className="text-xs text-[#B4232A] dark:text-[#F28B90] bg-[#DC5B61]/10 border border-[#DC5B61]/25 squircle-sm px-3 py-2">
                  {authError}
                </div>
              )}
              <div className="pt-1">
                <AppleButton type="submit" className="w-full" disabled={signingIn}>
                  <LogIn className="w-4 h-4" />
                  {signingIn
                    ? authMode === 'register'
                      ? 'Creating Account...'
                      : 'Signing In...'
                    : authMode === 'register'
                      ? 'Create Account & Continue'
                      : 'Sign In'}
                </AppleButton>
              </div>
            </form>
            {authMode === 'login' && (
              <div className="mt-5 pt-4 border-t border-[#E8EAF0] dark:border-[#232838] space-y-2">
                <div className="text-[11px] font-medium text-[#737784] dark:text-[#949BAE]">
                  Demo Accounts (click to fill)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setAuthEmail('superadmin@meridianwms.io');
                      setAuthPassword('Admin@1234');
                      setAuthError('');
                    }}
                    className="text-left p-2.5 bg-[#F9FAFC] dark:bg-[#191D2B] hover:bg-[#F0F2F8] dark:hover:bg-[#202638] border border-[#E8EAF0] dark:border-[#2A3042] squircle-sm transition-colors"
                  >
                    <div className="text-[11px] font-semibold text-[#171923] dark:text-[#F1F3F9]">Super Admin</div>
                    <div className="text-[11px] text-[#737784] truncate">superadmin@meridianwms.io</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAuthEmail('operator@meridianwms.io');
                      setAuthPassword('Operator@1234');
                      setAuthError('');
                    }}
                    className="text-left p-2.5 bg-[#F9FAFC] dark:bg-[#191D2B] hover:bg-[#F0F2F8] dark:hover:bg-[#202638] border border-[#E8EAF0] dark:border-[#2A3042] squircle-sm transition-colors"
                  >
                    <div className="text-[11px] font-semibold text-[#171923] dark:text-[#F1F3F9]">Ops Manager</div>
                    <div className="text-[11px] text-[#737784] truncate">operator@meridianwms.io</div>
                  </button>
                </div>
              </div>
            )}
          </SquircleCard>
        </div>
        <ToastBannerHost toasts={toasts} onDismiss={(id) => setToasts((p) => p.filter((t) => t.id !== id))} />
      </div>
    );
  }

  // First-Run Workspace Provisioning if user has no workspaces
  if (!tenant || workspaces.length === 0) {
    return (
      <div className="min-h-screen bg-[#F5F6F8] dark:bg-[#0B0D14] flex items-center justify-center p-6">
        <SquircleCard className="max-w-lg w-full p-8">
          <div className="flex items-center justify-between gap-3 mb-4">
            <div className="flex items-center gap-2.5">
              <Building2 className="w-5 h-5 text-[#303F85]" />
              <h2 className="font-display text-lg font-semibold text-[#171923] dark:text-[#F1F3F9]">
                Create Organization Workspace
              </h2>
            </div>
            <AppleButton variant="ghost" size="sm" onClick={() => void handleSignOut()}>
              Sign out
            </AppleButton>
          </div>
          <p className="text-xs text-[#737784] mb-5">
            Each tenant workspace maintains isolated warehouses, SKUs, orders, and RBAC team permissions.
          </p>
          <form onSubmit={handleCreateTenant} className="space-y-4">
            <AppleInput
              label="Organization / Business Name"
              required
              value={orgName}
              onChange={(e) => setOrgName(e.target.value)}
              placeholder="Acme Logistics & Retail Pvt Ltd"
            />
            <div className="grid grid-cols-2 gap-4">
              <AppleSelect
                label="Subscription Tier"
                value={planId}
                onChange={(e) => setPlanId(e.target.value as PlanId)}
                options={[
                  { value: 'starter', label: 'Starter (2 WH, 3 Channels)' },
                  { value: 'growth', label: 'Growth (8 WH, 10 Channels)' },
                  { value: 'enterprise', label: 'Enterprise (50 WH, 50 Channels)' },
                ]}
              />
              <AppleSelect
                label="Base Currency"
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
                options={[
                  { value: 'USD', label: 'USD ($)' },
                  { value: 'INR', label: 'INR (₹)' },
                  { value: 'EUR', label: 'EUR (€)' },
                  { value: 'GBP', label: 'GBP (£)' },
                ]}
              />
            </div>
            <AppleButton type="submit" className="w-full" disabled={creatingTenant}>
              {creatingTenant ? 'Provisioning Workspace...' : 'Provision Tenant Workspace'}
            </AppleButton>
          </form>
        </SquircleCard>
        <ToastBannerHost toasts={toasts} onDismiss={(id) => setToasts((p) => p.filter((t) => t.id !== id))} />
      </div>
    );
  }

  return (
    <>
      <AppShell
        activeSection={activeSection}
        onSelectSection={setActiveSection}
        tenant={tenant}
        workspaces={workspaces}
        onSwitchTenant={(tid) => void handleSwitchTenant(tid)}
        onOpenNewTenant={() => setNewWorkspaceOpen(true)}
        warehouses={warehouses}
        selectedWarehouseId={selectedWarehouseId}
        onSelectWarehouse={setSelectedWarehouseId}
        globalSearch={globalSearch}
        onGlobalSearchChange={setGlobalSearch}
        darkMode={darkMode}
        onToggleDarkMode={() => setDarkMode((d) => !d)}
        userEmail={user.email || ''}
        userName={user.displayName || user.email || 'Operator'}
        alertCount={lowStockAlertsCount}
        onSignOut={() => void handleSignOut()}
      >
        {activeSection === 'overview' && (
          <DashboardOverview
            currency={tenant.currency}
            warehouses={warehouses}
            products={products}
            inventory={inventory}
            orders={orders}
            shipments={shipments}
            channels={channels}
            returns={returns}
            ledger={ledger}
            selectedWarehouseId={selectedWarehouseId}
            onNavigate={setActiveSection}
            onSeedDemo={handleSeedDemo}
            seeding={seeding}
          />
        )}

        {activeSection === 'inventory' && (
          <InventoryPage
            tenantId={tenant.id}
            uid={user.uid}
            email={user.email || ''}
            currency={tenant.currency}
            products={products}
            warehouses={warehouses}
            inventory={inventory}
            ledger={ledger}
            selectedWarehouseId={selectedWarehouseId}
            searchQuery={globalSearch}
            onRefresh={() => loadTenantData(tenant.id)}
            onNotify={notify}
          />
        )}

        {activeSection === 'warehouses' && (
          <WarehousePage
            tenant={tenant}
            uid={user.uid}
            email={user.email || ''}
            warehouses={warehouses}
            inventory={inventory}
            orders={orders}
            selectedWarehouseId={selectedWarehouseId}
            onSelectWarehouse={setSelectedWarehouseId}
            onRefresh={() => loadTenantData(tenant.id)}
            onNotify={notify}
          />
        )}

        {activeSection === 'orders' && (
          <OrdersPage
            tenantId={tenant.id}
            uid={user.uid}
            email={user.email || ''}
            currency={tenant.currency}
            orders={orders}
            products={products}
            warehouses={warehouses}
            selectedWarehouseId={selectedWarehouseId}
            searchQuery={globalSearch}
            onRefresh={() => loadTenantData(tenant.id)}
            onNotify={notify}
          />
        )}

        {activeSection === 'procurement' && (
          <ProcurementPage
            tenantId={tenant.id}
            uid={user.uid}
            email={user.email || ''}
            currency={tenant.currency}
            purchaseOrders={purchaseOrders}
            products={products}
            warehouses={warehouses}
            onRefresh={() => loadTenantData(tenant.id)}
            onNotify={notify}
          />
        )}

        {activeSection === 'logistics' && (
          <LogisticsPage
            tenantId={tenant.id}
            uid={user.uid}
            email={user.email || ''}
            currency={tenant.currency}
            shipments={shipments}
            warehouses={warehouses}
            inventory={inventory}
            onRefresh={() => loadTenantData(tenant.id)}
            onNotify={notify}
          />
        )}

        {activeSection === 'channels' && (
          <ChannelsPage
            tenant={tenant}
            uid={user.uid}
            email={user.email || ''}
            channels={channels}
            products={products}
            onRefresh={() => loadTenantData(tenant.id)}
            onNotify={notify}
            onNavigateDataImport={() => setActiveSection('data-management')}
          />
        )}

        {activeSection === 'returns' && (
          <ReturnsFinancePage
            tenantId={tenant.id}
            uid={user.uid}
            email={user.email || ''}
            currency={tenant.currency}
            returns={returns}
            orders={orders}
            products={products}
            shipments={shipments}
            warehouses={warehouses}
            onRefresh={() => loadTenantData(tenant.id)}
            onNotify={notify}
          />
        )}

        {activeSection === 'data-management' && (
          <DataManagementPage
            tenantId={tenant.id}
            uid={user.uid}
            email={user.email || ''}
            products={products}
            warehouses={warehouses}
            inventory={inventory}
            orders={orders}
            ledger={ledger}
            dataJobs={dataJobs}
            onRefresh={() => loadTenantData(tenant.id)}
            onNotify={notify}
          />
        )}

        {activeSection === 'analytics' && (
          <AnalyticsPage
            currency={tenant.currency}
            products={products}
            warehouses={warehouses}
            inventory={inventory}
            orders={orders}
            shipments={shipments}
            returns={returns}
          />
        )}

        {activeSection === 'handheld' && (
          <HandheldPage
            tenantId={tenant.id}
            uid={user.uid}
            email={user.email || ''}
            products={products}
            warehouses={warehouses}
            inventory={inventory}
            orders={orders}
            onRefresh={() => loadTenantData(tenant.id)}
            onNotify={notify}
          />
        )}

        {activeSection === 'administration' && (
          <AdministrationPage
            tenant={tenant}
            uid={user.uid}
            email={user.email || ''}
            members={members}
            auditLogs={auditLogs}
            warehousesCount={warehouses.length}
            channelsCount={channels.length}
            onRefresh={() => loadTenantData(tenant.id)}
            onNotify={notify}
          />
        )}
      </AppShell>

      <AppleModal
        open={newWorkspaceOpen}
        onClose={() => setNewWorkspaceOpen(false)}
        title="Create Additional Tenant Workspace"
        subtitle="Completely isolated business workspace with independent warehouses, SKUs, and orders"
      >
        <form onSubmit={handleCreateTenant} className="space-y-4">
          <AppleInput label="Business Name" required value={orgName} onChange={(e) => setOrgName(e.target.value)} placeholder="Nordic Electronics EU" />
          <div className="grid grid-cols-2 gap-4">
            <AppleSelect
              label="Plan"
              value={planId}
              onChange={(e) => setPlanId(e.target.value as PlanId)}
              options={[
                { value: 'starter', label: 'Starter' },
                { value: 'growth', label: 'Growth' },
                { value: 'enterprise', label: 'Enterprise' },
              ]}
            />
            <AppleSelect
              label="Currency"
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
              options={[
                { value: 'USD', label: 'USD' },
                { value: 'INR', label: 'INR' },
                { value: 'EUR', label: 'EUR' },
              ]}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <AppleButton variant="secondary" onClick={() => setNewWorkspaceOpen(false)}>Cancel</AppleButton>
            <AppleButton type="submit" disabled={creatingTenant}>{creatingTenant ? 'Creating...' : 'Create Workspace'}</AppleButton>
          </div>
        </form>
      </AppleModal>

      <ToastBannerHost toasts={toasts} onDismiss={(id) => setToasts((p) => p.filter((t) => t.id !== id))} />
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <WorkspaceApp />
    </ErrorBoundary>
  );
}
