import React from 'react';
import { Check, ShieldCheck } from 'lucide-react';
import {
  AppleButton,
  AppleSelect,
  DataTable,
  SegmentedControl,
  SquircleCard,
  StatusText,
} from '../components/ui/AppleKit.tsx';
import { formatDateTime } from '../lib/format.ts';
import {
  listAllTenantsSuperAdmin,
  updateMemberRoleRecord,
  updateTenantPlan,
} from '../services/wmsService.ts';
import {
  PLAN_CATALOG,
  type AuditLog,
  type MemberRole,
  type PlanId,
  type Tenant,
  type TenantMember,
} from '../types/domain.ts';

export function AdministrationPage({
  tenant,
  uid,
  email,
  members,
  auditLogs,
  warehousesCount,
  channelsCount,
  onRefresh,
  onNotify,
}: {
  tenant: Tenant;
  uid: string;
  email: string;
  members: TenantMember[];
  auditLogs: AuditLog[];
  warehousesCount: number;
  channelsCount: number;
  onRefresh: () => Promise<void>;
  onNotify: (variant: 'success' | 'danger' | 'info' | 'warning', title: string, message: string) => void;
}) {
  const isSuperAdmin = email === 'malipratik533@gmail.com' || email === 'superadmin@meridianwms.io';
  const [tab, setTab] = React.useState<'team' | 'plans' | 'audit' | 'superadmin'>('team');
  const [allTenants, setAllTenants] = React.useState<Tenant[]>([]);
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    if (isSuperAdmin && tab === 'superadmin') {
      void listAllTenantsSuperAdmin().then(setAllTenants).catch(() => {});
    }
  }, [isSuperAdmin, tab]);

  return (
    <div className="space-y-6">
      <SegmentedControl
        value={tab}
        onChange={setTab}
        options={[
          { value: 'team', label: 'Users & RBAC', count: members.length },
          { value: 'plans', label: 'Subscription & Limits' },
          { value: 'audit', label: 'Audit Logs', count: auditLogs.length },
          ...(isSuperAdmin ? [{ value: 'superadmin' as const, label: 'SaaS Super Admin' }] : []),
        ]}
      />

      {tab === 'team' && (
        <SquircleCard>
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h3 className="font-display text-sm font-semibold">Workspace Members & RBAC Roles</h3>
              <p className="text-xs text-[#737784]">
                Enforced server-side via MySQL RBAC &amp; session rules ({members.length} / {tenant.maxUsers} seats)
              </p>
            </div>
            <ShieldCheck className="w-4 h-4 text-[#303F85]" />
          </div>
          <DataTable
            rows={members}
            keyExtractor={(m) => m.id}
            emptyTitle="No members"
            emptyDescription="Workspace members appear here."
            columns={[
              { key: 'user', header: 'Member', render: (m) => <div><div className="text-xs font-semibold">{m.displayName}</div><div className="text-[11px] text-[#737784]">{m.email}</div></div> },
              {
                key: 'role',
                header: 'Role',
                render: (m) =>
                  m.uid === tenant.ownerUid ? (
                    <span className="text-xs font-semibold uppercase text-[#303F85] dark:text-[#7E8FE0]">OWNER</span>
                  ) : (
                    <AppleSelect
                      value={m.role}
                      onChange={async (e) => {
                        await updateMemberRoleRecord({
                          tenantId: tenant.id,
                          actorUid: uid,
                          actorEmail: email,
                          member: m,
                          role: e.target.value as MemberRole,
                        });
                        onNotify('success', 'Role Updated', `${m.email} assigned ${e.target.value}.`);
                        await onRefresh();
                      }}
                      options={[
                        { value: 'admin', label: 'Admin' },
                        { value: 'manager', label: 'Warehouse Manager' },
                        { value: 'operator', label: 'Floor Operator' },
                        { value: 'viewer', label: 'Read-Only Viewer' },
                      ]}
                    />
                  ),
              },
              { key: 'status', header: 'Status', render: (m) => <StatusText tone={m.status === 'active' ? 'success' : 'warning'} label={m.status.toUpperCase()} /> },
            ]}
          />
        </SquircleCard>
      )}

      {tab === 'plans' && (
        <div className="space-y-5">
          <SquircleCard>
            <div className="text-xs font-medium text-[#737784] mb-3">Active Workspace Quota Usage</div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
              <div className="p-3.5 bg-[#F9FAFC] dark:bg-[#191D2B] squircle-sm border border-[#E8EAF0] dark:border-[#232838]">
                <div className="text-[#737784]">Team Seats</div>
                <div className="font-mono-tabular text-base font-semibold mt-1">{members.length} / {tenant.maxUsers}</div>
              </div>
              <div className="p-3.5 bg-[#F9FAFC] dark:bg-[#191D2B] squircle-sm border border-[#E8EAF0] dark:border-[#232838]">
                <div className="text-[#737784]">Warehouses</div>
                <div className="font-mono-tabular text-base font-semibold mt-1">{warehousesCount} / {tenant.maxWarehouses}</div>
              </div>
              <div className="p-3.5 bg-[#F9FAFC] dark:bg-[#191D2B] squircle-sm border border-[#E8EAF0] dark:border-[#232838]">
                <div className="text-[#737784]">Sales Channels</div>
                <div className="font-mono-tabular text-base font-semibold mt-1">{channelsCount} / {tenant.maxChannels}</div>
              </div>
            </div>
          </SquircleCard>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {(Object.keys(PLAN_CATALOG) as PlanId[]).map((pid) => {
              const plan = PLAN_CATALOG[pid];
              const isCurrent = tenant.planId === pid;
              return (
                <SquircleCard key={pid} className="flex flex-col justify-between gap-5">
                  <div>
                    <div className="text-xs font-medium text-[#737784]">{plan.audience}</div>
                    <div className="mt-1 flex items-baseline justify-between">
                      <h4 className="font-display text-lg font-semibold">{plan.label}</h4>
                      <span className="font-mono-tabular text-base font-semibold">${plan.monthlyPriceUsd}/mo</span>
                    </div>
                    <ul className="mt-4 space-y-2 text-xs text-[#4B505E] dark:text-[#B4BAC9]">
                      <li className="flex items-center gap-2"><Check className="w-3.5 h-3.5 text-[#22A06B]" /> Up to {plan.maxUsers} users</li>
                      <li className="flex items-center gap-2"><Check className="w-3.5 h-3.5 text-[#22A06B]" /> Up to {plan.maxWarehouses} warehouses</li>
                      <li className="flex items-center gap-2"><Check className="w-3.5 h-3.5 text-[#22A06B]" /> Up to {plan.maxChannels} marketplaces</li>
                      <li className="flex items-center gap-2"><Check className="w-3.5 h-3.5 text-[#22A06B]" /> {plan.maxMonthlyOrders.toLocaleString()} monthly orders</li>
                    </ul>
                  </div>
                  <AppleButton
                    variant={isCurrent ? 'secondary' : 'primary'}
                    disabled={isCurrent || busy}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        await updateTenantPlan({ tenantId: tenant.id, uid, email, planId: pid });
                        onNotify('success', 'Plan Updated', `Workspace switched to ${plan.label}.`);
                        await onRefresh();
                      } finally {
                        setBusy(false);
                      }
                    }}
                  >
                    {isCurrent ? 'Current Active Plan' : `Switch to ${plan.label}`}
                  </AppleButton>
                </SquircleCard>
              );
            })}
          </div>
        </div>
      )}

      {tab === 'audit' && (
        <SquircleCard>
          <DataTable
            rows={auditLogs}
            keyExtractor={(a) => a.id}
            emptyTitle="No audit events"
            emptyDescription="Every workspace mutation logs an immutable security and operational audit event."
            columns={[
              { key: 'time', header: 'Timestamp', render: (a) => <span className="font-mono-tabular text-xs text-[#737784]">{formatDateTime(a.createdAt)}</span> },
              { key: 'act', header: 'Action', render: (a) => <span className="font-mono-tabular text-xs font-semibold text-[#303F85] dark:text-[#7E8FE0]">{a.action}</span> },
              { key: 'sum', header: 'Summary', render: (a) => <span className="text-xs">{a.summary}</span> },
              { key: 'actor', header: 'Actor', render: (a) => <span className="text-xs text-[#737784]">{a.actorEmail}</span> },
            ]}
          />
        </SquircleCard>
      )}

      {tab === 'superadmin' && isSuperAdmin && (
        <SquircleCard>
          <div className="mb-4">
            <h3 className="font-display text-sm font-semibold">Platform Super Admin — Tenant Directory</h3>
            <p className="text-xs text-[#737784]">
              Manage registered SaaS workspaces, plan limits, and subscription states without exposing private operational payloads.
            </p>
          </div>
          <DataTable
            rows={allTenants}
            keyExtractor={(t) => t.id}
            emptyTitle="No tenants found"
            emptyDescription="Platform tenants appear here."
            columns={[
              { key: 'name', header: 'Workspace', render: (t) => <div><div className="text-xs font-semibold">{t.name}</div><div className="font-mono-tabular text-[11px] text-[#737784]">{t.id}</div></div> },
              { key: 'plan', header: 'Plan', render: (t) => <span className="text-xs uppercase font-medium">{t.planId}</span> },
              { key: 'limits', header: 'Quotas', render: (t) => <span className="font-mono-tabular text-xs">{t.maxWarehouses} WH · {t.maxChannels} CH · {t.maxUsers} Users</span> },
              { key: 'status', header: 'Status', render: (t) => <StatusText tone={t.status === 'active' ? 'success' : 'warning'} label={t.status.toUpperCase()} /> },
            ]}
          />
        </SquircleCard>
      )}
    </div>
  );
}
