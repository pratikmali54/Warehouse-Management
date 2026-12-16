import React from 'react';
import { PackageCheck, Plus, Send, ShieldAlert, XCircle } from 'lucide-react';
import {
  AppleButton,
  AppleInput,
  AppleModal,
  AppleSelect,
  DataTable,
  SegmentedControl,
  SquircleCard,
  StatusText,
} from '../components/ui/AppleKit.tsx';
import { formatCurrency, formatDateTime } from '../lib/format.ts';
import {
  advanceOrderFulfilmentStage,
  allocateAndReserveOrderAtomic,
  cancelOrderAtomic,
  createOrImportOrderAtomic,
  dispatchOrderAtomic,
} from '../services/wmsService.ts';
import type {
  ChannelCode,
  PaymentStatus,
  Product,
  SalesOrder,
  Warehouse,
} from '../types/domain.ts';

export function OrdersPage({
  tenantId,
  uid,
  email,
  currency,
  orders,
  products,
  warehouses,
  selectedWarehouseId,
  searchQuery,
  onRefresh,
  onNotify,
}: {
  tenantId: string;
  uid: string;
  email: string;
  currency: string;
  orders: SalesOrder[];
  products: Product[];
  warehouses: Warehouse[];
  selectedWarehouseId: string;
  searchQuery: string;
  onRefresh: () => Promise<void>;
  onNotify: (variant: 'success' | 'danger' | 'info' | 'warning', title: string, message: string) => void;
}) {
  const [filter, setFilter] = React.useState<'ALL' | 'PENDING' | 'FULFILLING' | 'DISPATCHED' | 'CANCELLED'>('ALL');
  const [newOrderOpen, setNewOrderOpen] = React.useState(false);
  const [allocateOrder, setAllocateOrder] = React.useState<SalesOrder | null>(null);
  const [dispatchOrder, setDispatchOrder] = React.useState<SalesOrder | null>(null);
  const [busy, setBusy] = React.useState(false);

  // Create Order Form
  const [channelCode, setChannelCode] = React.useState<ChannelCode>('shopify');
  const [externalOrderId, setExternalOrderId] = React.useState(`SHP-${Math.floor(100000 + Math.random() * 899999)}`);
  const [customerName, setCustomerName] = React.useState('');
  const [destinationCity, setDestinationCity] = React.useState('');
  const [paymentStatus, setPaymentStatus] = React.useState<PaymentStatus>('PAID');
  const [lineProductId, setLineProductId] = React.useState(products[0]?.id || '');
  const [lineQty, setLineQty] = React.useState('1');

  // Allocate Modal
  const [allocWarehouseId, setAllocWarehouseId] = React.useState(warehouses[0]?.id || '');

  // Dispatch Modal (supports Partial Shipments!)
  const [dispQty, setDispQty] = React.useState('1');
  const [dispCourier, setDispCourier] = React.useState('Delhivery Express');
  const [dispTracking, setDispTracking] = React.useState('');
  const [dispCost, setDispCost] = React.useState('8.50');

  React.useEffect(() => {
    if (!lineProductId && products[0]) setLineProductId(products[0].id);
    if (!allocWarehouseId && warehouses[0]) setAllocWarehouseId(warehouses[0].id);
  }, [products, warehouses, lineProductId, allocWarehouseId]);

  const q = searchQuery.trim().toLowerCase();

  const filteredOrders = React.useMemo(() => {
    return orders.filter((o) => {
      if (selectedWarehouseId !== 'ALL' && o.warehouseId && o.warehouseId !== selectedWarehouseId) return false;
      if (filter === 'PENDING' && !['NEW', 'VALIDATED', 'ON_HOLD'].includes(o.internalStatus)) return false;
      if (filter === 'FULFILLING' && !['ALLOCATED', 'RESERVED', 'PICKING', 'PACKED', 'PARTIALLY_FULFILLED'].includes(o.internalStatus)) return false;
      if (filter === 'DISPATCHED' && !['DISPATCHED', 'IN_TRANSIT', 'DELIVERED'].includes(o.internalStatus)) return false;
      if (filter === 'CANCELLED' && o.internalStatus !== 'CANCELLED') return false;
      if (!q) return true;
      return (
        o.orderNumber.toLowerCase().includes(q) ||
        o.externalOrderId.toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q) ||
        o.destinationCity.toLowerCase().includes(q)
      );
    });
  }, [orders, selectedWarehouseId, filter, q]);

  async function handleCreateOrder(e: React.FormEvent) {
    e.preventDefault();
    const prod = products.find((p) => p.id === lineProductId);
    if (!prod) return;
    setBusy(true);
    try {
      const ordNum = await createOrImportOrderAtomic({
        tenantId,
        uid,
        email,
        externalOrderId,
        channelCode,
        customerName,
        destinationCity,
        paymentStatus,
        fulfilmentMode: 'OWN',
        lineItems: [
          {
            productId: prod.id,
            sku: prod.sku,
            productName: prod.name,
            quantity: Math.max(1, Number(lineQty)),
            dispatchedQty: 0,
            unitPrice: prod.sellingPrice,
          },
        ],
        existingOrders: orders,
      });
      onNotify('success', 'Order Normalized', `${ordNum} created in OMS inbox.`);
      setNewOrderOpen(false);
      setCustomerName('');
      setDestinationCity('');
      setExternalOrderId(`SHP-${Math.floor(100000 + Math.random() * 899999)}`);
      await onRefresh();
    } catch (err) {
      onNotify('danger', 'Order Rejected', err instanceof Error ? err.message : 'Duplicate or invalid order');
    } finally {
      setBusy(false);
    }
  }

  async function handleAllocate(e: React.FormEvent) {
    e.preventDefault();
    if (!allocateOrder) return;
    const wh = warehouses.find((w) => w.id === allocWarehouseId);
    if (!wh) return;
    setBusy(true);
    try {
      await allocateAndReserveOrderAtomic({
        tenantId,
        uid,
        email,
        order: allocateOrder,
        warehouse: wh,
      });
      onNotify('success', 'Stock Reserved', `Atomically reserved stock in ${wh.code} for ${allocateOrder.orderNumber}.`);
      setAllocateOrder(null);
      await onRefresh();
    } catch (err) {
      onNotify('danger', 'Allocation Failed', err instanceof Error ? err.message : 'Insufficient available stock');
    } finally {
      setBusy(false);
    }
  }

  async function handleDispatch(e: React.FormEvent) {
    e.preventDefault();
    if (!dispatchOrder) return;
    setBusy(true);
    try {
      await dispatchOrderAtomic({
        tenantId,
        uid,
        email,
        order: dispatchOrder,
        dispatchUnitsNow: Number(dispQty),
        courier: dispCourier,
        trackingNumber: dispTracking || `TRK-${Date.now().toString().slice(-8)}`,
        shippingCost: Number(dispCost),
      });
      onNotify('success', 'Shipment Dispatched', `Dispatched ${dispQty} unit(s) for ${dispatchOrder.orderNumber}.`);
      setDispatchOrder(null);
      await onRefresh();
    } catch (err) {
      onNotify('danger', 'Dispatch Failed', err instanceof Error ? err.message : 'Dispatch error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'ALL', label: 'All Orders', count: orders.length },
            { value: 'PENDING', label: 'New / Hold' },
            { value: 'FULFILLING', label: 'Reserved / Picking' },
            { value: 'DISPATCHED', label: 'Dispatched' },
            { value: 'CANCELLED', label: 'Cancelled' },
          ]}
        />
        <AppleButton
          size="sm"
          disabled={products.length === 0}
          onClick={() => setNewOrderOpen(true)}
        >
          <Plus className="w-3.5 h-3.5" />
          Create / Normalize Order
        </AppleButton>
      </div>

      <SquircleCard>
        <DataTable
          rows={filteredOrders}
          keyExtractor={(o) => o.id}
          emptyTitle="No orders match filter"
          emptyDescription="Create a channel order or import CSV orders in Data Management. Duplicate external order IDs are automatically blocked."
          columns={[
            {
              key: 'order',
              header: 'Order & Channel Ref',
              render: (o) => (
                <div>
                  <div className="font-mono-tabular text-xs font-semibold text-[#171923] dark:text-[#F1F3F9]">
                    {o.orderNumber}
                  </div>
                  <div className="text-[11px] text-[#737784]">
                    {o.channelCode.toUpperCase()} · {o.externalOrderId} ({o.externalStatus})
                  </div>
                </div>
              ),
            },
            {
              key: 'customer',
              header: 'Customer',
              render: (o) => (
                <div>
                  <div className="text-xs font-medium">{o.customerName}</div>
                  <div className="text-[11px] text-[#737784]">{o.destinationCity} · {o.paymentStatus}</div>
                </div>
              ),
            },
            {
              key: 'units',
              header: 'Fulfilment',
              align: 'right',
              render: (o) => (
                <div className="font-mono-tabular text-xs">
                  {o.dispatchedUnits} / {o.totalUnits} units
                  <div className="text-[11px] text-[#737784]">{o.fulfilmentMode}</div>
                </div>
              ),
            },
            {
              key: 'total',
              header: 'Amount',
              align: 'right',
              render: (o) => <span className="font-mono-tabular text-xs font-semibold">{formatCurrency(o.totalAmount, currency)}</span>,
            },
            {
              key: 'status',
              header: 'Internal Lifecycle',
              render: (o) => (
                <div>
                  <StatusText
                    tone={
                      o.internalStatus === 'DELIVERED' || o.internalStatus === 'DISPATCHED'
                        ? 'success'
                        : o.internalStatus === 'CANCELLED'
                          ? 'danger'
                          : o.internalStatus === 'PARTIALLY_FULFILLED'
                            ? 'warning'
                            : 'info'
                    }
                    label={o.internalStatus}
                  />
                  <div className="text-[11px] text-[#737784]">{formatDateTime(o.createdAt)}</div>
                </div>
              ),
            },
            {
              key: 'actions',
              header: 'Workflow Actions',
              align: 'right',
              render: (o) => (
                <div className="flex items-center justify-end gap-1.5 flex-wrap">
                  {['NEW', 'VALIDATED', 'ON_HOLD'].includes(o.internalStatus) && (
                    <AppleButton
                      size="sm"
                      disabled={warehouses.length === 0}
                      onClick={() => setAllocateOrder(o)}
                    >
                      Allocate & Reserve
                    </AppleButton>
                  )}
                  {o.internalStatus === 'RESERVED' && (
                    <AppleButton
                      size="sm"
                      variant="secondary"
                      onClick={async () => {
                        await advanceOrderFulfilmentStage({ tenantId, uid, email, order: o, nextStatus: 'PICKING' });
                        await onRefresh();
                      }}
                    >
                      Start Pick
                    </AppleButton>
                  )}
                  {o.internalStatus === 'PICKING' && (
                    <AppleButton
                      size="sm"
                      variant="secondary"
                      onClick={async () => {
                        await advanceOrderFulfilmentStage({ tenantId, uid, email, order: o, nextStatus: 'PACKED' });
                        await onRefresh();
                      }}
                    >
                      <PackageCheck className="w-3.5 h-3.5" />
                      Mark Packed
                    </AppleButton>
                  )}
                  {['RESERVED', 'PICKING', 'PACKED', 'PARTIALLY_FULFILLED'].includes(o.internalStatus) && (
                    <AppleButton
                      size="sm"
                      onClick={() => {
                        setDispatchOrder(o);
                        setDispQty(String(Math.max(1, o.totalUnits - o.dispatchedUnits)));
                        setDispTracking(`TRK-${Math.floor(10000000 + Math.random() * 89999999)}`);
                      }}
                    >
                      <Send className="w-3.5 h-3.5" />
                      Dispatch
                    </AppleButton>
                  )}
                  {!['DELIVERED', 'CANCELLED', 'RETURNED'].includes(o.internalStatus) && (
                    <AppleButton
                      size="sm"
                      variant="danger"
                      title="Cancel order and release reserved stock"
                      onClick={async () => {
                        await cancelOrderAtomic({ tenantId, uid, email, order: o });
                        onNotify('warning', 'Order Cancelled', `Released reservations for ${o.orderNumber}.`);
                        await onRefresh();
                      }}
                    >
                      <XCircle className="w-3.5 h-3.5" />
                    </AppleButton>
                  )}
                </div>
              ),
            },
          ]}
        />
      </SquircleCard>

      {/* New Order Modal */}
      <AppleModal open={newOrderOpen} onClose={() => setNewOrderOpen(false)} title="Create / Normalize Channel Order" subtitle="External IDs are deduplicated per sales channel">
        <form onSubmit={handleCreateOrder} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <AppleSelect
              label="Sales Channel"
              value={channelCode}
              onChange={(e) => setChannelCode(e.target.value as ChannelCode)}
              options={[
                { value: 'shopify', label: 'Shopify' },
                { value: 'amazon', label: 'Amazon' },
                { value: 'flipkart', label: 'Flipkart' },
                { value: 'woocommerce', label: 'WooCommerce' },
                { value: 'ebay', label: 'eBay' },
                { value: 'meesho', label: 'Meesho' },
                { value: 'custom_api', label: 'Custom API' },
                { value: 'manual', label: 'Manual B2B' },
              ]}
            />
            <AppleInput label="External Order ID" required value={externalOrderId} onChange={(e) => setExternalOrderId(e.target.value)} />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <AppleInput label="Customer Name" required value={customerName} onChange={(e) => setCustomerName(e.target.value)} placeholder="Ananya Sharma" />
            <AppleInput label="Destination City" required value={destinationCity} onChange={(e) => setDestinationCity(e.target.value)} placeholder="Mumbai" />
          </div>
          <div className="grid grid-cols-3 gap-4">
            <AppleSelect
              label="Product SKU"
              className="col-span-2"
              value={lineProductId}
              onChange={(e) => setLineProductId(e.target.value)}
              options={products.map((p) => ({ value: p.id, label: `${p.sku} · ${p.name} (${formatCurrency(p.sellingPrice, currency)})` }))}
            />
            <AppleInput label="Qty" type="number" min={1} required value={lineQty} onChange={(e) => setLineQty(e.target.value)} />
          </div>
          <AppleSelect
            label="Payment Status"
            value={paymentStatus}
            onChange={(e) => setPaymentStatus(e.target.value as PaymentStatus)}
            options={[
              { value: 'PAID', label: 'Prepaid (PAID)' },
              { value: 'COD', label: 'Cash on Delivery (COD)' },
              { value: 'PENDING', label: 'Payment Pending' },
            ]}
          />
          <div className="flex justify-end gap-2 pt-2">
            <AppleButton variant="secondary" onClick={() => setNewOrderOpen(false)}>Cancel</AppleButton>
            <AppleButton type="submit" disabled={busy}>{busy ? 'Normalizing...' : 'Import Order'}</AppleButton>
          </div>
        </form>
      </AppleModal>

      {/* Allocate & Reserve Modal */}
      <AppleModal
        open={Boolean(allocateOrder)}
        onClose={() => setAllocateOrder(null)}
        title={`Allocate & Reserve · ${allocateOrder?.orderNumber || ''}`}
        subtitle="Atomic transaction verifies Available Stock >= Required Qty to prevent overselling"
      >
        <form onSubmit={handleAllocate} className="space-y-4">
          <div className="p-3 bg-[#F9FAFC] dark:bg-[#191D2B] border border-[#E8EAF0] dark:border-[#232838] squircle-sm text-xs flex items-start gap-2.5">
            <ShieldAlert className="w-4 h-4 text-[#303F85] shrink-0 mt-0.5" />
            <span>
              Reserving stock increments <span className="font-mono-tabular">Reserved</span> without deducting physical <span className="font-mono-tabular">On Hand</span> until dispatch.
            </span>
          </div>
          <AppleSelect
            label="Fulfilment Warehouse"
            value={allocWarehouseId}
            onChange={(e) => setAllocWarehouseId(e.target.value)}
            options={warehouses.map((w) => ({ value: w.id, label: `${w.code} · ${w.name} (${w.type.toUpperCase()})` }))}
          />
          <div className="flex justify-end gap-2 pt-2">
            <AppleButton variant="secondary" onClick={() => setAllocateOrder(null)}>Cancel</AppleButton>
            <AppleButton type="submit" disabled={busy}>{busy ? 'Reserving...' : 'Reserve Stock Atomically'}</AppleButton>
          </div>
        </form>
      </AppleModal>

      {/* Partial / Full Dispatch Modal */}
      <AppleModal
        open={Boolean(dispatchOrder)}
        onClose={() => setDispatchOrder(null)}
        title={`Dispatch Shipment · ${dispatchOrder?.orderNumber || ''}`}
        subtitle="Supports partial shipments: deducts only dispatched quantities from On Hand & Reserved"
      >
        <form onSubmit={handleDispatch} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <AppleInput
              label="Units to Dispatch Now"
              type="number"
              min={1}
              max={dispatchOrder ? Math.max(1, dispatchOrder.totalUnits - dispatchOrder.dispatchedUnits) : 1}
              required
              value={dispQty}
              onChange={(e) => setDispQty(e.target.value)}
              hint={`Remaining: ${dispatchOrder ? dispatchOrder.totalUnits - dispatchOrder.dispatchedUnits : 0}`}
            />
            <AppleInput label="Shipping Cost" type="number" step="0.01" min={0} required value={dispCost} onChange={(e) => setDispCost(e.target.value)} />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <AppleSelect
              label="Courier Partner"
              value={dispCourier}
              onChange={(e) => setDispCourier(e.target.value)}
              options={[
                { value: 'Delhivery Express', label: 'Delhivery Express' },
                { value: 'Shiprocket Priority', label: 'Shiprocket Priority' },
                { value: 'Blue Dart Air', label: 'Blue Dart Air' },
                { value: 'DTDC Surface', label: 'DTDC Surface' },
                { value: 'India Post Speed', label: 'India Post Speed' },
              ]}
            />
            <AppleInput label="Tracking / AWB Number" required value={dispTracking} onChange={(e) => setDispTracking(e.target.value)} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <AppleButton variant="secondary" onClick={() => setDispatchOrder(null)}>Cancel</AppleButton>
            <AppleButton type="submit" disabled={busy}>{busy ? 'Dispatching...' : 'Confirm Dispatch'}</AppleButton>
          </div>
        </form>
      </AppleModal>
    </div>
  );
}
