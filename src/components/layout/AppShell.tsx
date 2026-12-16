import React from 'react';
import {
  LayoutDashboard,
  Boxes,
  Warehouse as WarehouseIcon,
  ShoppingBag,
  ClipboardList,
  Truck,
  Store,
  RotateCcw,
  Database,
  BarChart3,
  ShieldCheck,
  ScanBarcode,
  Search,
  Sun,
  Moon,
  LogOut,
  Building2,
  Menu,
  X,
  Plus,
  Bell,
} from 'lucide-react';
import type { NavSectionKey, Tenant, UserWorkspaceRef, Warehouse } from '../../types/domain.ts';

interface NavGroup {
  group: string;
  items: { key: NavSectionKey; label: string; icon: React.ReactNode }[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    group: 'Dashboard',
    items: [{ key: 'overview', label: 'Overview', icon: <LayoutDashboard className="w-4 h-4" /> }],
  },
  {
    group: 'Operations',
    items: [
      { key: 'inventory', label: 'Inventory & Products', icon: <Boxes className="w-4 h-4" /> },
      { key: 'warehouses', label: 'Warehouses & Bins', icon: <WarehouseIcon className="w-4 h-4" /> },
      { key: 'orders', label: 'Orders (OMS)', icon: <ShoppingBag className="w-4 h-4" /> },
      { key: 'procurement', label: 'Procurement & GRN', icon: <ClipboardList className="w-4 h-4" /> },
      { key: 'logistics', label: 'Fulfilment & 3PL', icon: <Truck className="w-4 h-4" /> },
    ],
  },
  {
    group: 'Channels & Finance',
    items: [
      { key: 'channels', label: 'Sales Channels', icon: <Store className="w-4 h-4" /> },
      { key: 'returns', label: 'Returns & Finance', icon: <RotateCcw className="w-4 h-4" /> },
    ],
  },
  {
    group: 'Platform',
    items: [
      { key: 'data-management', label: 'Import & Export', icon: <Database className="w-4 h-4" /> },
      { key: 'analytics', label: 'Analytics', icon: <BarChart3 className="w-4 h-4" /> },
      { key: 'handheld', label: 'Handheld Scanner', icon: <ScanBarcode className="w-4 h-4" /> },
      { key: 'administration', label: 'Administration', icon: <ShieldCheck className="w-4 h-4" /> },
    ],
  },
];

const SECTION_LABELS: Record<NavSectionKey, string> = {
  overview: 'Executive Overview',
  inventory: 'Inventory & Product Catalog',
  warehouses: 'Warehouses & Fulfilment Floor',
  orders: 'Unified Order Management',
  procurement: 'Procurement & Goods Receipts',
  logistics: 'Shipments, Couriers & 3PL',
  channels: 'Marketplace Integrations',
  returns: 'Returns, RMA & Finance',
  'data-management': 'Data Import & Export Center',
  analytics: 'Business Analytics & Reports',
  handheld: 'Warehouse Handheld Mode',
  administration: 'SaaS Administration & RBAC',
};

export function AppShell({
  activeSection,
  onSelectSection,
  tenant,
  workspaces,
  onSwitchTenant,
  onOpenNewTenant,
  warehouses,
  selectedWarehouseId,
  onSelectWarehouse,
  globalSearch,
  onGlobalSearchChange,
  darkMode,
  onToggleDarkMode,
  userEmail,
  userName,
  alertCount,
  onSignOut,
  children,
}: {
  activeSection: NavSectionKey;
  onSelectSection: (s: NavSectionKey) => void;
  tenant: Tenant;
  workspaces: UserWorkspaceRef[];
  onSwitchTenant: (tenantId: string) => void;
  onOpenNewTenant: () => void;
  warehouses: Warehouse[];
  selectedWarehouseId: string;
  onSelectWarehouse: (id: string) => void;
  globalSearch: string;
  onGlobalSearchChange: (q: string) => void;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  userEmail: string;
  userName: string;
  alertCount: number;
  onSignOut: () => void;
  children: React.ReactNode;
}) {
  const [mobileNavOpen, setMobileNavOpen] = React.useState(false);

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white dark:bg-[#131620] border-r border-[#E8EAF0] dark:border-[#232838]">
      <div className="px-5 h-16 flex items-center justify-between border-b border-[#E8EAF0] dark:border-[#232838] shrink-0">
        <span className="font-display text-base font-bold tracking-tight text-[#171923] dark:text-[#F1F3F9] whitespace-nowrap">
          Meridian WMS
        </span>
        <button
          type="button"
          onClick={() => setMobileNavOpen(false)}
          className="lg:hidden p-1.5 rounded-lg text-[#737784] hover:text-[#171923]"
          aria-label="Close navigation"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Workspace Switcher */}
      <div className="px-4 py-3 border-b border-[#E8EAF0] dark:border-[#232838]">
        <div className="flex items-center justify-between gap-2 mb-1.5">
          <span className="text-[11px] font-medium text-[#737784] dark:text-[#949BAE]">
            Workspace
          </span>
          <button
            type="button"
            onClick={onOpenNewTenant}
            className="inline-flex items-center gap-1 text-[11px] font-medium text-[#303F85] dark:text-[#7E8FE0] hover:underline"
          >
            <Plus className="w-3 h-3" />
            New
          </button>
        </div>
        <div className="relative flex items-center gap-2 bg-[#F5F6F8] dark:bg-[#191D2B] border border-[#E8EAF0] dark:border-[#2A3042] squircle-sm px-2.5 py-1.5">
          <Building2 className="w-3.5 h-3.5 text-[#303F85] dark:text-[#7E8FE0] shrink-0" />
          <select
            aria-label="Switch tenant workspace"
            value={tenant.id}
            onChange={(e) => onSwitchTenant(e.target.value)}
            className="w-full bg-transparent text-xs font-semibold text-[#171923] dark:text-[#F1F3F9] focus:outline-none truncate"
          >
            {workspaces.map((ws) => (
              <option key={ws.tenantId} value={ws.tenantId} className="bg-white dark:bg-[#131620]">
                {ws.tenantName}
              </option>
            ))}
          </select>
        </div>
        <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-[#737784] dark:text-[#949BAE]">
          <span className="capitalize">{tenant.planId} plan</span>
          <span aria-hidden="true">·</span>
          <span className="capitalize">{tenant.status}</span>
        </div>
      </div>

      {/* Navigation Links */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        {NAV_GROUPS.map((grp) => (
          <div key={grp.group}>
            <div className="px-2.5 mb-1.5 text-[11px] font-medium text-[#737784] dark:text-[#949BAE]">
              {grp.group}
            </div>
            <div className="space-y-0.5">
              {grp.items.map((item) => {
                const active = activeSection === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => {
                      onSelectSection(item.key);
                      setMobileNavOpen(false);
                    }}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium squircle-sm transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[#303F85] text-white dark:bg-[#4E61C2]'
                        : 'text-[#4B505E] dark:text-[#B4BAC9] hover:bg-[#F5F6F8] dark:hover:bg-[#191D2B] hover:text-[#171923] dark:hover:text-[#F1F3F9]'
                    }`}
                  >
                    <span className="shrink-0">{item.icon}</span>
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Account Footer */}
      <div className="p-4 border-t border-[#E8EAF0] dark:border-[#232838] flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-xs font-semibold text-[#171923] dark:text-[#F1F3F9] truncate">
            {userName}
          </div>
          <div className="text-[11px] text-[#737784] dark:text-[#949BAE] truncate">{userEmail}</div>
        </div>
        <button
          type="button"
          onClick={onSignOut}
          title="Sign out"
          aria-label="Sign out"
          className="p-2 rounded-lg text-[#737784] hover:text-[#DC5B61] hover:bg-[#F5F6F8] dark:hover:bg-[#191D2B] transition-colors shrink-0"
        >
          <LogOut className="w-4 h-4" />
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F5F6F8] dark:bg-[#0B0D14] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-[260px] shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/40"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative w-[272px] max-w-[85vw] h-full z-10">{sidebarContent}</aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Navigation Bar */}
        <header className="sticky top-0 z-30 h-16 bg-white/95 dark:bg-[#131620]/95 backdrop-blur-sm border-b border-[#E8EAF0] dark:border-[#232838] px-4 lg:px-7 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-2 rounded-lg border border-[#E8EAF0] dark:border-[#2A3042] text-[#171923] dark:text-[#F1F3F9]"
              aria-label="Open navigation"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 text-xs text-[#737784] dark:text-[#949BAE] min-w-0">
              <span className="hidden sm:inline truncate max-w-[140px]">{tenant.name}</span>
              <span className="hidden sm:inline" aria-hidden="true">
                /
              </span>
              <span className="font-display font-semibold text-sm text-[#171923] dark:text-[#F1F3F9] truncate">
                {SECTION_LABELS[activeSection]}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {/* Global Search */}
            <div className="hidden md:flex items-center gap-2 px-3 py-1.5 bg-[#F5F6F8] dark:bg-[#191D2B] border border-[#E8EAF0] dark:border-[#2A3042] squircle-sm w-56">
              <Search className="w-3.5 h-3.5 text-[#737784] shrink-0" />
              <input
                type="search"
                value={globalSearch}
                onChange={(e) => onGlobalSearchChange(e.target.value)}
                placeholder="Search SKU, order, tracking..."
                className="w-full bg-transparent text-xs text-[#171923] dark:text-[#F1F3F9] placeholder-[#9AA0AE] focus:outline-none"
              />
            </div>

            {/* DB-backed Warehouse Selector */}
            <select
              aria-label="Filter by warehouse"
              value={selectedWarehouseId}
              onChange={(e) => onSelectWarehouse(e.target.value)}
              className="h-9 px-3 text-xs font-medium bg-[#F5F6F8] dark:bg-[#191D2B] text-[#171923] dark:text-[#F1F3F9] border border-[#E8EAF0] dark:border-[#2A3042] squircle-sm focus:outline-none max-w-[190px]"
            >
              <option value="ALL">All Warehouses ({warehouses.length})</option>
              {warehouses.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.code} · {w.name}
                </option>
              ))}
            </select>

            {/* Alerts jump button */}
            <button
              type="button"
              onClick={() => onSelectSection('inventory')}
              title="Low stock & inventory alerts"
              className="relative h-9 px-2.5 flex items-center gap-1.5 rounded-lg border border-[#E8EAF0] dark:border-[#2A3042] text-xs font-medium text-[#171923] dark:text-[#F1F3F9] hover:bg-[#F5F6F8] dark:hover:bg-[#191D2B]"
            >
              <Bell className="w-3.5 h-3.5 text-[#737784]" />
              {alertCount > 0 && (
                <span className="font-mono-tabular text-[11px] font-semibold text-[#DC5B61]">
                  {alertCount}
                </span>
              )}
            </button>

            {/* Theme Switcher */}
            <button
              type="button"
              onClick={onToggleDarkMode}
              aria-label="Toggle dark mode"
              className="h-9 w-9 flex items-center justify-center rounded-lg border border-[#E8EAF0] dark:border-[#2A3042] text-[#737784] hover:text-[#171923] dark:hover:text-[#F1F3F9] hover:bg-[#F5F6F8] dark:hover:bg-[#191D2B]"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </header>

        <main className="flex-1 p-5 lg:p-7 max-w-[1440px] w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}
