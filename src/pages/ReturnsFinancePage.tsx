import React from 'react';
import { Check, ShieldAlert } from 'lucide-react';
import {
  AppleButton,
  DataTable,
  KpiCard,
  SquircleCard,
  StatusText,
} from '../components/ui/AppleKit.tsx';
import { formatCurrency, formatNumber } from '../lib/format.ts';
import { processReturnDispositionAtomic } from '../services/wmsService.ts';
import type {
  Product,
  ReturnRequest,
  SalesOrder,
  Shipment,
  Warehouse,
} from '../types/domain.ts';

export function ReturnsFinancePage({
  tenantId,
  uid,
  email,
  currency,
  returns,
  orders,
  products,
  shipments,
  warehouses,
  onRefresh,
  onNotify,
}: {
  tenantId: string;
  uid: string;
  email: string;
  currency: string;
  returns: ReturnRequest[];
  orders: SalesOrder[];
  products: Product[];
  shipments: Shipment[];
  warehouses: Warehouse[];
  onRefresh: () => Promise<void>;
  onNotify: (variant: 'success' | 'danger' | 'info' | 'warning', title: string, message: string) => void;
}) {
  const grossSales = orders
    .filter((o) => o.internalStatus !== 'CANCELLED')
    .reduce((s, o) => s + o.totalAmount, 0);
  const totalShippingCost = shipments.reduce((s, sh) => s + sh.shippingCost, 0);
  const totalRefunds = returns.reduce((s, r) => s + r.refundAmount, 0);

  const productCostMap = new Map(products.map((p) => [p.id, p.costPrice]));
  const cogs = orders
    .filter((o) => o.internalStatus !== 'CANCELLED')
    .reduce(
      (sum, o) =>
        sum +
        o.lineItems.reduce((ls, li) => ls + (productCostMap.get(li.productId) || 0) * li.quantity, 0),
      0,
    );
  const estimatedMargin = grossSales - cogs - totalShippingCost - totalRefunds;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard label="Gross Order Value" value={formatCurrency(grossSales, currency)} subtext="Active channel orders" tone="info" />
        <KpiCard label="Product COGS" value={formatCurrency(cogs, currency)} subtext="Weighted catalog cost" tone="neutral" />
        <KpiCard label="Logistics & Refunds" value={formatCurrency(totalShippingCost + totalRefunds, currency)} subtext={`${formatNumber(returns.length)} RMA returns`} tone="warning" />
        <KpiCard label="Net Contribution" value={formatCurrency(estimatedMargin, currency)} subtext="Pending bank settlement check" tone={estimatedMargin >= 0 ? 'success' : 'danger'} />
      </div>

      <SquircleCard>
        <div className="mb-4">
          <h3 className="font-display text-sm font-semibold text-[#171923] dark:text-[#F1F3F9]">
            Customer Returns (RMA) & Inspection Disposition
          </h3>
          <p className="text-xs text-[#737784] dark:text-[#949BAE]">
            Inspect returned goods as Sellable (restocks warehouse On Hand) or Damaged (routes to Damaged ledger).
          </p>
        </div>

        <DataTable
          rows={returns}
          keyExtractor={(r) => r.id}
          emptyTitle="No return requests"
          emptyDescription="Customer RMAs and marketplace RTO returns appear here for warehouse quality inspection."
          columns={[
            {
              key: 'rma',
              header: 'RMA & Order',
              render: (r) => (
                <div>
                  <div className="font-mono-tabular text-xs font-semibold">{r.rmaNumber}</div>
                  <div className="text-[11px] text-[#737784]">{r.orderNumber} · {r.sku}</div>
                </div>
              ),
            },
            { key: 'reason', header: 'Reason', render: (r) => <span className="text-xs">{r.reason}</span> },
            { key: 'qty', header: 'Qty', align: 'right', render: (r) => <span className="font-mono-tabular text-xs">{r.quantity}</span> },
            { key: 'refund', header: 'Refund', align: 'right', render: (r) => <span className="font-mono-tabular text-xs">{formatCurrency(r.refundAmount, currency)}</span> },
            {
              key: 'status',
              header: 'Condition · Status',
              render: (r) => (
                <StatusText
                  tone={r.condition === 'SELLABLE' ? 'success' : r.condition === 'DAMAGED' ? 'danger' : 'warning'}
                  label={`${r.condition} · ${r.status}`}
                />
              ),
            },
            {
              key: 'actions',
              header: 'Inspection',
              align: 'right',
              render: (r) =>
                r.condition === 'PENDING' ? (
                  <div className="flex items-center justify-end gap-1.5">
                    <AppleButton
                      size="sm"
                      variant="secondary"
                      onClick={async () => {
                        const wh = warehouses.find((w) => w.id === r.warehouseId);
                        await processReturnDispositionAtomic({
                          tenantId,
                          uid,
                          email,
                          rma: r,
                          condition: 'SELLABLE',
                          warehouseName: wh?.name || r.warehouseId,
                        });
                        onNotify('success', 'Restocked', `${r.quantity} x ${r.sku} returned to sellable On Hand.`);
                        await onRefresh();
                      }}
                    >
                      <Check className="w-3.5 h-3.5" />
                      Restock
                    </AppleButton>
                    <AppleButton
                      size="sm"
                      variant="danger"
                      onClick={async () => {
                        const wh = warehouses.find((w) => w.id === r.warehouseId);
                        await processReturnDispositionAtomic({
                          tenantId,
                          uid,
                          email,
                          rma: r,
                          condition: 'DAMAGED',
                          warehouseName: wh?.name || r.warehouseId,
                        });
                        onNotify('warning', 'Marked Damaged', `${r.quantity} x ${r.sku} routed to Damaged.`);
                        await onRefresh();
                      }}
                    >
                      <ShieldAlert className="w-3.5 h-3.5" />
                      Damaged
                    </AppleButton>
                  </div>
                ) : (
                  <span className="text-xs text-[#737784]">Dispositioned</span>
                ),
            },
          ]}
        />
      </SquircleCard>
    </div>
  );
}
