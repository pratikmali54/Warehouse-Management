import React from 'react';
import { Truck, CheckCircle2, AlertTriangle } from 'lucide-react';
import {
  AppleButton,
  DataTable,
  KpiCard,
  SquircleCard,
  StatusText,
} from '../components/ui/AppleKit.tsx';
import { formatCurrency, formatDateTime, formatNumber } from '../lib/format.ts';
import { updateShipmentStatusRecord } from '../services/wmsService.ts';
import {
  computeAvailableStock,
  type InventoryBalance,
  type Shipment,
  type Warehouse,
} from '../types/domain.ts';

export function LogisticsPage({
  tenantId,
  uid,
  email,
  currency,
  shipments,
  warehouses,
  inventory,
  onRefresh,
  onNotify,
}: {
  tenantId: string;
  uid: string;
  email: string;
  currency: string;
  shipments: Shipment[];
  warehouses: Warehouse[];
  inventory: InventoryBalance[];
  onRefresh: () => Promise<void>;
  onNotify: (variant: 'success' | 'danger' | 'info' | 'warning', title: string, message: string) => void;
}) {
  const threePlWarehouses = warehouses.filter((w) => w.type === '3pl');
  const threePlInventory = inventory.filter((b) =>
    threePlWarehouses.some((w) => w.id === b.warehouseId),
  );
  const threePlUnits = threePlInventory.reduce((s, b) => s + computeAvailableStock(b), 0);
  const ndrCount = shipments.filter((s) => s.status === 'NDR' || s.status === 'RTO').length;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard label="Active Shipments" value={formatNumber(shipments.length)} subtext="Own + 3PL + Marketplace" tone="info" />
        <KpiCard label="3PL Partner Nodes" value={formatNumber(threePlWarehouses.length)} subtext="External warehouse mappings" tone="neutral" />
        <KpiCard label="3PL Available Stock" value={formatNumber(threePlUnits)} subtext="Segregated from own facilities" tone="success" />
        <KpiCard label="Delivery Exceptions / RTO" value={formatNumber(ndrCount)} subtext={ndrCount > 0 ? 'Requires courier action' : 'Zero active NDRs'} tone={ndrCount > 0 ? 'danger' : 'success'} />
      </div>

      {/* Shipments & Courier Tracking */}
      <SquircleCard>
        <div className="flex items-center justify-between gap-2 mb-4">
          <div>
            <h3 className="font-display text-sm font-semibold text-[#171923] dark:text-[#F1F3F9]">
              Courier Shipments & AWB Tracking
            </h3>
            <p className="text-xs text-[#737784] dark:text-[#949BAE]">
              Delhivery, Shiprocket, Blue Dart, DTDC, India Post & 3PL fulfilment tracking
            </p>
          </div>
          <Truck className="w-4 h-4 text-[#737784]" />
        </div>
        <DataTable
          rows={shipments}
          keyExtractor={(s) => s.id}
          emptyTitle="No shipments dispatched"
          emptyDescription="Dispatch allocated orders in the OMS tab to generate tracking numbers and courier manifests."
          columns={[
            {
              key: 'tracking',
              header: 'Tracking & Order',
              render: (s) => (
                <div>
                  <div className="font-mono-tabular text-xs font-semibold">{s.trackingNumber}</div>
                  <div className="text-[11px] text-[#737784]">{s.orderNumber} · {s.fulfilmentType}</div>
                </div>
              ),
            },
            { key: 'courier', header: 'Courier', render: (s) => <span className="text-xs font-medium">{s.courier}</span> },
            { key: 'cost', header: 'Freight Cost', align: 'right', render: (s) => <span className="font-mono-tabular text-xs">{formatCurrency(s.shippingCost, currency)}</span> },
            {
              key: 'status',
              header: 'Transit Status',
              render: (s) => (
                <div>
                  <StatusText
                    tone={
                      s.status === 'DELIVERED'
                        ? 'success'
                        : s.status === 'NDR' || s.status === 'RTO'
                          ? 'danger'
                          : 'info'
                    }
                    label={s.status}
                  />
                  <div className="text-[11px] text-[#737784]">{formatDateTime(s.updatedAt)}</div>
                </div>
              ),
            },
            {
              key: 'actions',
              header: 'Tracking Actions',
              align: 'right',
              render: (s) => (
                <div className="flex items-center justify-end gap-1.5">
                  {s.status !== 'DELIVERED' && (
                    <AppleButton
                      size="sm"
                      variant="secondary"
                      onClick={async () => {
                        await updateShipmentStatusRecord({ tenantId, uid, email, shipment: s, status: 'DELIVERED' });
                        onNotify('success', 'Shipment Delivered', `${s.trackingNumber} marked DELIVERED.`);
                        await onRefresh();
                      }}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Mark Delivered
                    </AppleButton>
                  )}
                  {s.status !== 'RTO' && s.status !== 'DELIVERED' && (
                    <AppleButton
                      size="sm"
                      variant="danger"
                      onClick={async () => {
                        await updateShipmentStatusRecord({ tenantId, uid, email, shipment: s, status: 'RTO' });
                        onNotify('warning', 'RTO Triggered', `${s.trackingNumber} flagged for Return-to-Origin.`);
                        await onRefresh();
                      }}
                    >
                      <AlertTriangle className="w-3.5 h-3.5" />
                      Flag RTO
                    </AppleButton>
                  )}
                </div>
              ),
            },
          ]}
        />
      </SquircleCard>

      {/* 3PL Partner Stock Reconciliation */}
      <SquircleCard>
        <div className="mb-4">
          <h3 className="font-display text-sm font-semibold text-[#171923] dark:text-[#F1F3F9]">
            3PL External Warehouse Stock Reconciliation
          </h3>
          <p className="text-xs text-[#737784] dark:text-[#949BAE]">
            Segregated stock held at third-party logistics partner nodes
          </p>
        </div>
        <DataTable
          rows={threePlInventory}
          keyExtractor={(b) => b.id}
          emptyTitle="No 3PL stock mapped"
          emptyDescription="Add a warehouse with type 'Third-Party Logistics (3PL)' and transfer stock to monitor partner stock reconciliation."
          columns={[
            { key: 'wh', header: '3PL Partner Node', render: (b) => <span className="text-xs font-medium">{b.warehouseName}</span> },
            { key: 'sku', header: 'SKU', render: (b) => <span className="font-mono-tabular text-xs font-semibold">{b.sku}</span> },
            { key: 'onHand', header: 'Partner On-Hand', align: 'right', render: (b) => <span className="font-mono-tabular text-xs">{formatNumber(b.onHand)}</span> },
            { key: 'avail', header: 'Allocatable', align: 'right', render: (b) => <span className="font-mono-tabular text-xs font-semibold text-[#18794E] dark:text-[#4ADE80]">{formatNumber(computeAvailableStock(b))}</span> },
          ]}
        />
      </SquircleCard>
    </div>
  );
}
