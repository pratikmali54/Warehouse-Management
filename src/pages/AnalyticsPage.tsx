import React from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { KpiCard, SquircleCard } from '../components/ui/AppleKit.tsx';
import { formatCurrency, formatNumber } from '../lib/format.ts';
import {
  computeAvailableStock,
  type InventoryBalance,
  type Product,
  type ReturnRequest,
  type SalesOrder,
  type Shipment,
  type Warehouse,
} from '../types/domain.ts';

const PALETTE = ['#303F85', '#22A06B', '#E6A23C', '#5085D8', '#6475B9', '#DC5B61'];

export function AnalyticsPage({
  currency,
  products,
  warehouses,
  inventory,
  orders,
  shipments,
  returns,
}: {
  currency: string;
  products: Product[];
  warehouses: Warehouse[];
  inventory: InventoryBalance[];
  orders: SalesOrder[];
  shipments: Shipment[];
  returns: ReturnRequest[];
}) {
  const productMap = new Map(products.map((p) => [p.id, p]));

  const inventoryCostValue = inventory.reduce((sum, b) => {
    const p = productMap.get(b.productId);
    return sum + b.onHand * (p?.costPrice || 0);
  }, 0);

  const inventoryRetailValue = inventory.reduce((sum, b) => {
    const p = productMap.get(b.productId);
    return sum + computeAvailableStock(b) * (p?.sellingPrice || 0);
  }, 0);

  const categoryStockData = React.useMemo(() => {
    const map = new Map<string, number>();
    inventory.forEach((b) => {
      const cat = productMap.get(b.productId)?.category || 'General';
      map.set(cat, (map.get(cat) || 0) + b.onHand);
    });
    return Array.from(map.entries()).map(([name, value]) => ({ name, value }));
  }, [inventory, productMap]);

  const warehousePerfData = React.useMemo(() => {
    return warehouses.map((w) => {
      const whOrders = orders.filter((o) => o.warehouseId === w.id);
      const whOnHand = inventory
        .filter((b) => b.warehouseId === w.id)
        .reduce((s, b) => s + b.onHand, 0);
      return {
        name: w.code,
        orders: whOrders.length,
        stock: whOnHand,
      };
    });
  }, [warehouses, orders, inventory]);

  const returnRate = orders.length > 0 ? ((returns.length / orders.length) * 100).toFixed(1) : '0.0';
  const avgShippingCost =
    shipments.length > 0
      ? shipments.reduce((s, sh) => s + sh.shippingCost, 0) / shipments.length
      : 0;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard label="Inventory Cost Valuation" value={formatCurrency(inventoryCostValue, currency)} subtext="Physical on-hand at cost" tone="neutral" />
        <KpiCard label="Sellable Retail Valuation" value={formatCurrency(inventoryRetailValue, currency)} subtext="Available units at MSRP" tone="success" />
        <KpiCard label="Return Rate" value={`${returnRate}%`} subtext={`${formatNumber(returns.length)} RMAs across ${formatNumber(orders.length)} orders`} tone="warning" />
        <KpiCard label="Avg. Freight per Shipment" value={formatCurrency(avgShippingCost, currency)} subtext={`${formatNumber(shipments.length)} dispatched packages`} tone="info" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <SquircleCard>
          <h3 className="font-display text-sm font-semibold text-[#171923] dark:text-[#F1F3F9] mb-1">
            Inventory Distribution by Category
          </h3>
          <p className="text-xs text-[#737784] mb-4">On-hand physical stock share</p>
          {categoryStockData.length === 0 ? (
            <div className="h-[260px] flex items-center justify-center text-xs text-[#737784]">No stock data</div>
          ) : (
            <div className="h-[260px]">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={categoryStockData} dataKey="value" nameKey="name" innerRadius={58} outerRadius={92} paddingAngle={3}>
                    {categoryStockData.map((_, i) => (
                      <Cell key={i} fill={PALETTE[i % PALETTE.length]} />
                    ))}
                  </Pie>
                  <Tooltip contentStyle={{ borderRadius: '12px', border: '1px solid #E8EAF0', fontSize: '12px' }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </SquircleCard>

        <SquircleCard>
          <h3 className="font-display text-sm font-semibold text-[#171923] dark:text-[#F1F3F9] mb-1">
            Warehouse Fulfilment & Stock Volume
          </h3>
          <p className="text-xs text-[#737784] mb-4">Stock units stored per facility</p>
          {warehousePerfData.length === 0 ? (
            <div className="h-[260px] flex items-center justify-center text-xs text-[#737784]">No warehouse data</div>
          ) : (
            <div className="h-[260px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={warehousePerfData} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E8EAF0" vertical={false} />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#737784' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: '#737784' }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={{ borderRadius: '12px', border: '1px solid #E8EAF0', fontSize: '12px' }} />
                  <Bar dataKey="stock" name="On-Hand Units" fill="#22A06B" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </SquircleCard>
      </div>
    </div>
  );
}
