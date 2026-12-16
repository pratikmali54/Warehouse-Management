import React from 'react';
import { ClipboardCheck, Plus } from 'lucide-react';
import {
  AppleButton,
  AppleInput,
  AppleModal,
  AppleSelect,
  DataTable,
  SquircleCard,
  StatusText,
} from '../components/ui/AppleKit.tsx';
import { formatCurrency, formatDateTime } from '../lib/format.ts';
import { createPurchaseOrderRecord, receivePurchaseOrderAtomic } from '../services/wmsService.ts';
import type { Product, PurchaseOrder, Warehouse } from '../types/domain.ts';

export function ProcurementPage({
  tenantId,
  uid,
  email,
  currency,
  purchaseOrders,
  products,
  warehouses,
  onRefresh,
  onNotify,
}: {
  tenantId: string;
  uid: string;
  email: string;
  currency: string;
  purchaseOrders: PurchaseOrder[];
  products: Product[];
  warehouses: Warehouse[];
  onRefresh: () => Promise<void>;
  onNotify: (variant: 'success' | 'danger' | 'info' | 'warning', title: string, message: string) => void;
}) {
  const [poModalOpen, setPoModalOpen] = React.useState(false);
  const [grnPo, setGrnPo] = React.useState<PurchaseOrder | null>(null);
  const [busy, setBusy] = React.useState(false);

  const [supplierName, setSupplierName] = React.useState('');
  const [whId, setWhId] = React.useState(warehouses[0]?.id || '');
  const [prodId, setProdId] = React.useState(products[0]?.id || '');
  const [orderedQty, setOrderedQty] = React.useState('40');
  const [grnQty, setGrnQty] = React.useState('20');

  React.useEffect(() => {
    if (!whId && warehouses[0]) setWhId(warehouses[0].id);
    if (!prodId && products[0]) setProdId(products[0].id);
  }, [warehouses, products, whId, prodId]);

  async function handleCreatePo(e: React.FormEvent) {
    e.preventDefault();
    const prod = products.find((p) => p.id === prodId);
    if (!prod || !whId) return;
    setBusy(true);
    try {
      await createPurchaseOrderRecord({
        tenantId,
        uid,
        email,
        supplierName,
        warehouseId: whId,
        lineItems: [
          {
            productId: prod.id,
            sku: prod.sku,
            productName: prod.name,
            orderedQty: Math.max(1, Number(orderedQty)),
            receivedQty: 0,
            unitCost: prod.costPrice,
          },
        ],
      });
      onNotify('success', 'Purchase Order Issued', `PO issued to ${supplierName}.`);
      setPoModalOpen(false);
      setSupplierName('');
      await onRefresh();
    } catch (err) {
      onNotify('danger', 'Failed to Create PO', err instanceof Error ? err.message : 'Error');
    } finally {
      setBusy(false);
    }
  }

  async function handlePostGrn(e: React.FormEvent) {
    e.preventDefault();
    if (!grnPo) return;
    const wh = warehouses.find((w) => w.id === grnPo.warehouseId) || warehouses[0];
    if (!wh) return;
    setBusy(true);
    try {
      await receivePurchaseOrderAtomic({
        tenantId,
        uid,
        email,
        po: grnPo,
        warehouse: wh,
        receiveQtyNow: Number(grnQty),
      });
      onNotify('success', 'Goods Receipt Posted', `Received ${grnQty} units into ${wh.code} and wrote RECEIPT ledger.`);
      setGrnPo(null);
      await onRefresh();
    } catch (err) {
      onNotify('danger', 'GRN Failed', err instanceof Error ? err.message : 'GRN error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs text-[#737784] dark:text-[#949BAE]">
          Inventory increases strictly through verified Goods Receipt Notes (GRN) supporting partial and full receiving.
        </div>
        <AppleButton size="sm" disabled={products.length === 0 || warehouses.length === 0} onClick={() => setPoModalOpen(true)}>
          <Plus className="w-3.5 h-3.5" />
          New Purchase Order
        </AppleButton>
      </div>

      <SquircleCard>
        <DataTable
          rows={purchaseOrders}
          keyExtractor={(p) => p.id}
          emptyTitle="No purchase orders"
          emptyDescription="Issue supplier purchase orders to replenish multi-warehouse inventory via Goods Receipt Notes."
          columns={[
            {
              key: 'po',
              header: 'PO Number & Supplier',
              render: (p) => (
                <div>
                  <div className="font-mono-tabular text-xs font-semibold">{p.poNumber}</div>
                  <div className="text-xs text-[#737784]">{p.supplierName}</div>
                </div>
              ),
            },
            {
              key: 'wh',
              header: 'Receiving Facility',
              render: (p) => {
                const wh = warehouses.find((w) => w.id === p.warehouseId);
                return <span className="text-xs">{wh ? `${wh.code} · ${wh.name}` : p.warehouseId}</span>;
              },
            },
            {
              key: 'progress',
              header: 'Received / Ordered',
              align: 'right',
              render: (p) => <span className="font-mono-tabular text-xs">{p.receivedUnits} / {p.orderedUnits}</span>,
            },
            {
              key: 'total',
              header: 'Value',
              align: 'right',
              render: (p) => <span className="font-mono-tabular text-xs font-semibold">{formatCurrency(p.totalAmount, currency)}</span>,
            },
            {
              key: 'status',
              header: 'Status',
              render: (p) => (
                <div>
                  <StatusText
                    tone={
                      p.status === 'FULLY_RECEIVED'
                        ? 'success'
                        : p.status === 'PARTIALLY_RECEIVED'
                          ? 'warning'
                          : p.status === 'CANCELLED'
                            ? 'danger'
                            : 'info'
                    }
                    label={p.status}
                  />
                  <div className="text-[11px] text-[#737784]">{formatDateTime(p.createdAt)}</div>
                </div>
              ),
            },
            {
              key: 'actions',
              header: 'GRN Workflow',
              align: 'right',
              render: (p) =>
                p.receivedUnits < p.orderedUnits && p.status !== 'CANCELLED' ? (
                  <AppleButton
                    size="sm"
                    onClick={() => {
                      setGrnPo(p);
                      setGrnQty(String(p.orderedUnits - p.receivedUnits));
                    }}
                  >
                    <ClipboardCheck className="w-3.5 h-3.5" />
                    Receive GRN
                  </AppleButton>
                ) : (
                  <span className="text-xs text-[#737784]">Closed</span>
                ),
            },
          ]}
        />
      </SquircleCard>

      <AppleModal open={poModalOpen} onClose={() => setPoModalOpen(false)} title="Create Purchase Order" subtitle="Approved PO ready for warehouse Goods Receipt">
        <form onSubmit={handleCreatePo} className="space-y-4">
          <AppleInput label="Supplier Name" required value={supplierName} onChange={(e) => setSupplierName(e.target.value)} placeholder="Apex Precision Components Ltd" />
          <AppleSelect
            label="Destination Warehouse"
            value={whId}
            onChange={(e) => setWhId(e.target.value)}
            options={warehouses.map((w) => ({ value: w.id, label: `${w.code} · ${w.name}` }))}
          />
          <div className="grid grid-cols-3 gap-4">
            <AppleSelect
              label="Product SKU"
              className="col-span-2"
              value={prodId}
              onChange={(e) => setProdId(e.target.value)}
              options={products.map((p) => ({ value: p.id, label: `${p.sku} · ${p.name}` }))}
            />
            <AppleInput label="Order Qty" type="number" min={1} required value={orderedQty} onChange={(e) => setOrderedQty(e.target.value)} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <AppleButton variant="secondary" onClick={() => setPoModalOpen(false)}>Cancel</AppleButton>
            <AppleButton type="submit" disabled={busy}>{busy ? 'Issuing...' : 'Approve & Issue PO'}</AppleButton>
          </div>
        </form>
      </AppleModal>

      <AppleModal
        open={Boolean(grnPo)}
        onClose={() => setGrnPo(null)}
        title={`Post Goods Receipt · ${grnPo?.poNumber || ''}`}
        subtitle="Supports partial receiving; updates On Hand and writes immutable RECEIPT ledger entry"
      >
        <form onSubmit={handlePostGrn} className="space-y-4">
          <AppleInput
            label="Quantity Received Now"
            type="number"
            min={1}
            max={grnPo ? Math.max(1, grnPo.orderedUnits - grnPo.receivedUnits) : 1}
            required
            value={grnQty}
            onChange={(e) => setGrnQty(e.target.value)}
            hint={`Remaining on PO: ${grnPo ? grnPo.orderedUnits - grnPo.receivedUnits : 0}`}
          />
          <div className="flex justify-end gap-2 pt-2">
            <AppleButton variant="secondary" onClick={() => setGrnPo(null)}>Cancel</AppleButton>
            <AppleButton type="submit" disabled={busy}>{busy ? 'Posting GRN...' : 'Confirm Receipt'}</AppleButton>
          </div>
        </form>
      </AppleModal>
    </div>
  );
}
