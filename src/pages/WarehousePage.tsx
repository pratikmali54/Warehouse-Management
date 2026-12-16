import React from 'react';
import { Plus, Layers, PackageCheck } from 'lucide-react';
import {
  AppleButton,
  AppleInput,
  AppleModal,
  AppleSelect,
  DataTable,
  SquircleCard,
  StatusText,
} from '../components/ui/AppleKit.tsx';
import { formatNumber } from '../lib/format.ts';
import { createWarehouseRecord } from '../services/wmsService.ts';
import {
  computeAvailableStock,
  type InventoryBalance,
  type PickingStrategy,
  type SalesOrder,
  type Tenant,
  type Warehouse,
  type WarehouseType,
} from '../types/domain.ts';

const ZONES_LAYOUT = [
  { code: 'ZONE-A', label: 'Receiving & Staging Dock', racks: 4, bins: 48, type: 'Inbound' },
  { code: 'ZONE-B', label: 'High-Velocity Pick Racks', racks: 8, bins: 128, type: 'Fast Pick' },
  { code: 'ZONE-C', label: 'Reserve Pallet Storage', racks: 6, bins: 96, type: 'Bulk Storage' },
  { code: 'ZONE-D', label: 'Pack Stations & Dispatch', racks: 3, bins: 36, type: 'Outbound' },
];

export function WarehousePage({
  tenant,
  uid,
  email,
  warehouses,
  inventory,
  orders,
  selectedWarehouseId,
  onSelectWarehouse,
  onRefresh,
  onNotify,
}: {
  tenant: Tenant;
  uid: string;
  email: string;
  warehouses: Warehouse[];
  inventory: InventoryBalance[];
  orders: SalesOrder[];
  selectedWarehouseId: string;
  onSelectWarehouse: (id: string) => void;
  onRefresh: () => Promise<void>;
  onNotify: (variant: 'success' | 'danger' | 'info' | 'warning', title: string, message: string) => void;
}) {
  const [modalOpen, setModalOpen] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [code, setCode] = React.useState('');
  const [name, setName] = React.useState('');
  const [type, setType] = React.useState<WarehouseType>('own');
  const [branch, setBranch] = React.useState('Regional Operations');
  const [city, setCity] = React.useState('');
  const [country, setCountry] = React.useState('India');
  const [capacity, setCapacity] = React.useState('25000');
  const [strategy, setStrategy] = React.useState<PickingStrategy>('FIFO');

  const focusedWarehouse =
    warehouses.find((w) => w.id === selectedWarehouseId) || warehouses[0] || null;

  const pickingQueue = orders.filter((o) =>
    ['RESERVED', 'PICKING', 'PACKED'].includes(o.internalStatus) &&
    (selectedWarehouseId === 'ALL' || o.warehouseId === selectedWarehouseId),
  );

  async function handleCreateWarehouse(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await createWarehouseRecord({
        tenant,
        currentCount: warehouses.length,
        uid,
        email,
        code,
        name,
        type,
        branch,
        city,
        country,
        capacityUnits: Number(capacity),
        pickingStrategy: strategy,
      });
      onNotify('success', 'Warehouse Created', `${name} (${code.toUpperCase()}) is now active.`);
      setModalOpen(false);
      setCode('');
      setName('');
      setCity('');
      await onRefresh();
    } catch (err) {
      onNotify('danger', 'Cannot Create Warehouse', err instanceof Error ? err.message : 'Error creating warehouse');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs text-[#737784] dark:text-[#949BAE]">
          Plan allowance: <span className="font-mono-tabular font-semibold text-[#171923] dark:text-[#F1F3F9]">{warehouses.length} / {tenant.maxWarehouses}</span> warehouses
        </div>
        <AppleButton size="sm" onClick={() => setModalOpen(true)}>
          <Plus className="w-3.5 h-3.5" />
          Add Warehouse
        </AppleButton>
      </div>

      {/* Multi-Warehouse Directory */}
      <SquircleCard>
        <DataTable
          rows={warehouses}
          keyExtractor={(w) => w.id}
          emptyTitle="No warehouses created"
          emptyDescription="Create an own fulfilment warehouse, 3PL node, or marketplace-managed facility."
          columns={[
            {
              key: 'code',
              header: 'Code & Name',
              render: (w) => (
                <button
                  type="button"
                  onClick={() => onSelectWarehouse(w.id)}
                  className="text-left hover:underline"
                >
                  <div className="font-mono-tabular text-xs font-semibold text-[#303F85] dark:text-[#7E8FE0]">
                    {w.code}
                  </div>
                  <div className="text-xs font-medium text-[#171923] dark:text-[#F1F3F9]">{w.name}</div>
                </button>
              ),
            },
            {
              key: 'type',
              header: 'Fulfilment Model',
              render: (w) => <span className="text-xs uppercase font-medium">{w.type}</span>,
            },
            {
              key: 'location',
              header: 'City · Branch',
              render: (w) => <span className="text-xs text-[#737784]">{w.city}, {w.country} · {w.branch || 'HQ'}</span>,
            },
            {
              key: 'strategy',
              header: 'Picking',
              render: (w) => <span className="font-mono-tabular text-xs">{w.pickingStrategy}</span>,
            },
            {
              key: 'stock',
              header: 'Stored / Capacity',
              align: 'right',
              render: (w) => {
                const stored = inventory
                  .filter((b) => b.warehouseId === w.id)
                  .reduce((s, b) => s + b.onHand, 0);
                return (
                  <span className="font-mono-tabular text-xs">
                    {formatNumber(stored)} / {formatNumber(w.capacityUnits)}
                  </span>
                );
              },
            },
            {
              key: 'status',
              header: 'Status',
              render: (w) => <StatusText tone={w.status === 'active' ? 'success' : 'warning'} label={w.status.toUpperCase()} />,
            },
          ]}
        />
      </SquircleCard>

      {/* Interactive Zone / Rack / Bin Floor Map + Picking Queue */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <SquircleCard>
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h3 className="font-display text-sm font-semibold text-[#171923] dark:text-[#F1F3F9]">
                Zone, Rack & Bin Topology
              </h3>
              <p className="text-xs text-[#737784] dark:text-[#949BAE] mt-0.5">
                {focusedWarehouse ? `${focusedWarehouse.code} · ${focusedWarehouse.name}` : 'Select a warehouse'}
              </p>
            </div>
            <Layers className="w-4 h-4 text-[#737784]" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {ZONES_LAYOUT.map((zone, idx) => {
              const zoneSkus = focusedWarehouse
                ? inventory.filter((b) => b.warehouseId === focusedWarehouse.id).filter((_, i) => i % 4 === idx)
                : [];
              const units = zoneSkus.reduce((s, b) => s + computeAvailableStock(b), 0);
              return (
                <div
                  key={zone.code}
                  className="p-3.5 bg-[#F9FAFC] dark:bg-[#191D2B] border border-[#E8EAF0] dark:border-[#232838] squircle-md"
                >
                  <div className="flex items-center justify-between text-xs font-semibold text-[#171923] dark:text-[#F1F3F9]">
                    <span className="font-mono-tabular">{zone.code}</span>
                    <span className="text-[11px] font-normal text-[#737784]">{zone.type}</span>
                  </div>
                  <div className="text-xs text-[#737784] dark:text-[#949BAE] mt-1">{zone.label}</div>
                  <div className="mt-3 pt-2 border-t border-[#E8EAF0] dark:border-[#232838] flex items-center justify-between text-[11px] font-mono-tabular text-[#737784]">
                    <span>{zone.racks} racks · {zone.bins} bins</span>
                    <span className="text-[#171923] dark:text-[#F1F3F9] font-semibold">{formatNumber(units)} avail</span>
                  </div>
                </div>
              );
            })}
          </div>
        </SquircleCard>

        <SquircleCard>
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h3 className="font-display text-sm font-semibold text-[#171923] dark:text-[#F1F3F9]">
                Active Floor Pick & Pack Queue
              </h3>
              <p className="text-xs text-[#737784] dark:text-[#949BAE] mt-0.5">
                Orders reserved, picking, or packed for dispatch
              </p>
            </div>
            <PackageCheck className="w-4 h-4 text-[#737784]" />
          </div>
          {pickingQueue.length === 0 ? (
            <p className="text-xs text-[#737784] py-8 text-center">
              No active pick waves. Allocate and reserve orders from the OMS tab.
            </p>
          ) : (
            <div className="divide-y divide-[#F0F2F6] dark:divide-[#1D2232]">
              {pickingQueue.slice(0, 6).map((o) => (
                <div key={o.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div>
                    <div className="font-mono-tabular text-xs font-semibold text-[#171923] dark:text-[#F1F3F9]">
                      {o.orderNumber} · {o.customerName}
                    </div>
                    <div className="text-[11px] text-[#737784]">
                      {o.totalUnits} units · {o.fulfilmentMode} fulfilment
                    </div>
                  </div>
                  <StatusText tone="info" label={o.internalStatus} />
                </div>
              ))}
            </div>
          )}
        </SquircleCard>
      </div>

      {/* Add Warehouse Modal */}
      <AppleModal open={modalOpen} onClose={() => setModalOpen(false)} title="Provision Warehouse Facility" subtitle="Own fulfilment hub, 3PL external node, or marketplace warehouse">
        <form onSubmit={handleCreateWarehouse} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <AppleInput label="Warehouse Code" required value={code} onChange={(e) => setCode(e.target.value)} placeholder="HYD-04" />
            <AppleSelect
              label="Facility Type"
              value={type}
              onChange={(e) => setType(e.target.value as WarehouseType)}
              options={[
                { value: 'own', label: 'Own Warehouse' },
                { value: '3pl', label: 'Third-Party Logistics (3PL)' },
                { value: 'marketplace', label: 'Marketplace Managed (FBA/FBF)' },
              ]}
            />
          </div>
          <AppleInput label="Facility Name" required value={name} onChange={(e) => setName(e.target.value)} placeholder="Hyderabad West Fulfilment Hub" />
          <div className="grid grid-cols-2 gap-4">
            <AppleInput label="City" required value={city} onChange={(e) => setCity(e.target.value)} placeholder="Hyderabad" />
            <AppleInput label="Country" required value={country} onChange={(e) => setCountry(e.target.value)} />
          </div>
          <div className="grid grid-cols-3 gap-4">
            <AppleInput label="Branch" value={branch} onChange={(e) => setBranch(e.target.value)} />
            <AppleInput label="Capacity (Units)" type="number" min={100} required value={capacity} onChange={(e) => setCapacity(e.target.value)} />
            <AppleSelect
              label="Pick Strategy"
              value={strategy}
              onChange={(e) => setStrategy(e.target.value as PickingStrategy)}
              options={[
                { value: 'FIFO', label: 'FIFO' },
                { value: 'FEFO', label: 'FEFO' },
                { value: 'WAVE', label: 'WAVE' },
                { value: 'ZONE', label: 'ZONE' },
              ]}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <AppleButton variant="secondary" onClick={() => setModalOpen(false)}>Cancel</AppleButton>
            <AppleButton type="submit" disabled={busy}>{busy ? 'Creating...' : 'Create Warehouse'}</AppleButton>
          </div>
        </form>
      </AppleModal>
    </div>
  );
}
