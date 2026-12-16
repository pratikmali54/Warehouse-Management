import React from 'react';
import { ArrowLeftRight, PackagePlus, Plus, SlidersHorizontal, CheckCircle2 } from 'lucide-react';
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
import { formatCurrency, formatDateTime, formatNumber } from '../lib/format.ts';
import {
  adjustInventoryAtomic,
  createProductWithOpeningStock,
  receiveInTransitStockAtomic,
  transferStockAtomic,
} from '../services/wmsService.ts';
import {
  computeAvailableStock,
  type InventoryBalance,
  type LedgerMovementType,
  type Product,
  type StockLedgerEntry,
  type Warehouse,
} from '../types/domain.ts';

export function InventoryPage({
  tenantId,
  uid,
  email,
  currency,
  products,
  warehouses,
  inventory,
  ledger,
  selectedWarehouseId,
  searchQuery,
  onRefresh,
  onNotify,
}: {
  tenantId: string;
  uid: string;
  email: string;
  currency: string;
  products: Product[];
  warehouses: Warehouse[];
  inventory: InventoryBalance[];
  ledger: StockLedgerEntry[];
  selectedWarehouseId: string;
  searchQuery: string;
  onRefresh: () => Promise<void>;
  onNotify: (variant: 'success' | 'danger' | 'info' | 'warning', title: string, message: string) => void;
}) {
  const [tab, setTab] = React.useState<'balances' | 'products' | 'ledger'>('balances');
  const [productModalOpen, setProductModalOpen] = React.useState(false);
  const [adjustModalOpen, setAdjustModalOpen] = React.useState(false);
  const [transferModalOpen, setTransferModalOpen] = React.useState(false);
  const [busy, setBusy] = React.useState(false);

  // Create Product Form
  const [sku, setSku] = React.useState('');
  const [name, setName] = React.useState('');
  const [category, setCategory] = React.useState('Hardware');
  const [brand, setBrand] = React.useState('');
  const [unit, setUnit] = React.useState('PCS');
  const [costPrice, setCostPrice] = React.useState('40');
  const [sellingPrice, setSellingPrice] = React.useState('89');
  const [reorderPoint, setReorderPoint] = React.useState('20');
  const [openingWhId, setOpeningWhId] = React.useState(warehouses[0]?.id || '');
  const [openingQty, setOpeningQty] = React.useState('50');

  // Adjust Stock Form
  const [adjProductId, setAdjProductId] = React.useState(products[0]?.id || '');
  const [adjWarehouseId, setAdjWarehouseId] = React.useState(warehouses[0]?.id || '');
  const [adjType, setAdjType] = React.useState<LedgerMovementType>('ADJUSTMENT');
  const [adjDelta, setAdjDelta] = React.useState('10');
  const [adjNote, setAdjNote] = React.useState('Cycle count reconciliation');

  // Transfer Stock Form
  const [trfProductId, setTrfProductId] = React.useState(products[0]?.id || '');
  const [trfFromWhId, setTrfFromWhId] = React.useState(warehouses[0]?.id || '');
  const [trfToWhId, setTrfToWhId] = React.useState(warehouses[1]?.id || warehouses[0]?.id || '');
  const [trfQty, setTrfQty] = React.useState('10');
  const [trfImmediate, setTrfImmediate] = React.useState(false);

  React.useEffect(() => {
    if (!openingWhId && warehouses[0]) setOpeningWhId(warehouses[0].id);
    if (!adjWarehouseId && warehouses[0]) setAdjWarehouseId(warehouses[0].id);
    if (!trfFromWhId && warehouses[0]) setTrfFromWhId(warehouses[0].id);
    if (!trfToWhId && warehouses[1]) setTrfToWhId(warehouses[1].id);
    if (!adjProductId && products[0]) setAdjProductId(products[0].id);
    if (!trfProductId && products[0]) setTrfProductId(products[0].id);
  }, [warehouses, products, openingWhId, adjWarehouseId, trfFromWhId, trfToWhId, adjProductId, trfProductId]);

  const q = searchQuery.trim().toLowerCase();

  const filteredBalances = React.useMemo(() => {
    return inventory.filter((b) => {
      if (selectedWarehouseId !== 'ALL' && b.warehouseId !== selectedWarehouseId) return false;
      if (!q) return true;
      return (
        b.sku.toLowerCase().includes(q) ||
        b.productName.toLowerCase().includes(q) ||
        b.warehouseName.toLowerCase().includes(q) ||
        (b.binLocation || '').toLowerCase().includes(q)
      );
    });
  }, [inventory, selectedWarehouseId, q]);

  const filteredProducts = React.useMemo(() => {
    return products.filter((p) => {
      if (!q) return true;
      return (
        p.sku.toLowerCase().includes(q) ||
        p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
      );
    });
  }, [products, q]);

  const filteredLedger = React.useMemo(() => {
    return ledger.filter((l) => {
      if (selectedWarehouseId !== 'ALL' && l.warehouseId !== selectedWarehouseId) return false;
      if (!q) return true;
      return (
        l.sku.toLowerCase().includes(q) ||
        l.movementType.toLowerCase().includes(q) ||
        (l.note || '').toLowerCase().includes(q)
      );
    });
  }, [ledger, selectedWarehouseId, q]);

  async function handleCreateProduct(e: React.FormEvent) {
    e.preventDefault();
    if (!sku.trim() || !name.trim()) return;
    setBusy(true);
    try {
      const wh = warehouses.find((w) => w.id === openingWhId);
      await createProductWithOpeningStock({
        tenantId,
        uid,
        email,
        sku,
        name,
        category,
        brand,
        unit,
        costPrice: Number(costPrice),
        sellingPrice: Number(sellingPrice),
        reorderPoint: Number(reorderPoint),
        warehouse: wh,
        openingStock: Number(openingQty),
      });
      onNotify('success', 'SKU Created', `${sku.toUpperCase()} added to product catalog.`);
      setProductModalOpen(false);
      setSku('');
      setName('');
      await onRefresh();
    } catch (err) {
      onNotify('danger', 'Failed to Create SKU', err instanceof Error ? err.message : 'Error creating SKU');
    } finally {
      setBusy(false);
    }
  }

  async function handleAdjustStock(e: React.FormEvent) {
    e.preventDefault();
    const product = products.find((p) => p.id === adjProductId);
    const warehouse = warehouses.find((w) => w.id === adjWarehouseId);
    if (!product || !warehouse) return;
    setBusy(true);
    try {
      await adjustInventoryAtomic({
        tenantId,
        uid,
        email,
        product,
        warehouse,
        movementType: adjType,
        delta: Number(adjDelta),
        note: adjNote,
      });
      onNotify('success', 'Ledger Updated', `Atomic stock adjustment recorded for ${product.sku}.`);
      setAdjustModalOpen(false);
      await onRefresh();
    } catch (err) {
      onNotify('danger', 'Adjustment Blocked', err instanceof Error ? err.message : 'Stock rule violation');
    } finally {
      setBusy(false);
    }
  }

  async function handleTransferStock(e: React.FormEvent) {
    e.preventDefault();
    const product = products.find((p) => p.id === trfProductId);
    const fromWh = warehouses.find((w) => w.id === trfFromWhId);
    const toWh = warehouses.find((w) => w.id === trfToWhId);
    if (!product || !fromWh || !toWh) return;
    setBusy(true);
    try {
      await transferStockAtomic({
        tenantId,
        uid,
        email,
        product,
        fromWarehouse: fromWh,
        toWarehouse: toWh,
        quantity: Number(trfQty),
        immediateReceive: trfImmediate,
      });
      onNotify(
        'success',
        'Stock Transfer Executed',
        `${trfQty} x ${product.sku} moved from ${fromWh.code} to ${toWh.code}.`,
      );
      setTransferModalOpen(false);
      await onRefresh();
    } catch (err) {
      onNotify('danger', 'Transfer Failed', err instanceof Error ? err.message : 'Error transferring stock');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl
          value={tab}
          onChange={setTab}
          options={[
            { value: 'balances', label: 'Warehouse Balances', count: filteredBalances.length },
            { value: 'products', label: 'Product Catalog', count: filteredProducts.length },
            { value: 'ledger', label: 'Immutable Ledger', count: filteredLedger.length },
          ]}
        />
        <div className="flex flex-wrap items-center gap-2">
          <AppleButton
            variant="secondary"
            size="sm"
            disabled={products.length === 0 || warehouses.length < 2}
            onClick={() => setTransferModalOpen(true)}
          >
            <ArrowLeftRight className="w-3.5 h-3.5" />
            Transfer Stock
          </AppleButton>
          <AppleButton
            variant="secondary"
            size="sm"
            disabled={products.length === 0 || warehouses.length === 0}
            onClick={() => setAdjustModalOpen(true)}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            Adjust Stock
          </AppleButton>
          <AppleButton size="sm" onClick={() => setProductModalOpen(true)}>
            <Plus className="w-3.5 h-3.5" />
            New Product SKU
          </AppleButton>
        </div>
      </div>

      {/* Formula Notice */}
      <div className="text-xs text-[#737784] dark:text-[#949BAE] flex flex-wrap items-center gap-2">
        <span className="font-medium text-[#171923] dark:text-[#E2E6F0]">Inventory Engine Law:</span>
        <span className="font-mono-tabular">Available = On Hand - Reserved - Hold - Safety Stock</span>
        <span aria-hidden="true">·</span>
        <span>Every physical delta writes an append-only ledger entry inside a MySQL ACID transaction.</span>
      </div>

      <SquircleCard>
        {tab === 'balances' && (
          <DataTable
            rows={filteredBalances}
            keyExtractor={(r) => r.id}
            emptyTitle="No inventory balances yet"
            emptyDescription="Create a product SKU with opening stock or post a Goods Receipt Note against a Purchase Order."
            emptyAction={
              <AppleButton size="sm" onClick={() => setProductModalOpen(true)}>
                <PackagePlus className="w-4 h-4" />
                Add First SKU
              </AppleButton>
            }
            columns={[
              {
                key: 'sku',
                header: 'SKU & Product',
                render: (b) => (
                  <div>
                    <div className="font-mono-tabular text-xs font-semibold text-[#171923] dark:text-[#F1F3F9]">
                      {b.sku}
                    </div>
                    <div className="text-xs text-[#737784] dark:text-[#949BAE] truncate max-w-[240px]">
                      {b.productName}
                    </div>
                  </div>
                ),
              },
              {
                key: 'warehouse',
                header: 'Warehouse · Bin',
                render: (b) => (
                  <div>
                    <div className="text-xs font-medium">{b.warehouseName}</div>
                    <div className="font-mono-tabular text-[11px] text-[#737784]">
                      {b.binLocation || 'UNASSIGNED'}
                      {b.batchCode ? ` · ${b.batchCode}` : ''}
                    </div>
                  </div>
                ),
              },
              { key: 'onHand', header: 'On Hand', align: 'right', render: (b) => <span className="font-mono-tabular">{formatNumber(b.onHand)}</span> },
              { key: 'reserved', header: 'Reserved', align: 'right', render: (b) => <span className="font-mono-tabular text-[#303F85] dark:text-[#7E8FE0]">{formatNumber(b.reserved)}</span> },
              {
                key: 'available',
                header: 'Available',
                align: 'right',
                render: (b) => {
                  const avail = computeAvailableStock(b);
                  return (
                    <span className={`font-mono-tabular font-semibold ${avail <= 15 ? 'text-[#DC5B61]' : 'text-[#18794E] dark:text-[#4ADE80]'}`}>
                      {formatNumber(avail)}
                    </span>
                  );
                },
              },
              { key: 'incoming', header: 'Incoming / Transit', align: 'right', render: (b) => <span className="font-mono-tabular text-xs text-[#737784]">{b.incoming} in · {b.inTransit} trf</span> },
              {
                key: 'actions',
                header: 'Actions',
                align: 'right',
                render: (b) =>
                  b.inTransit > 0 ? (
                    <AppleButton
                      size="sm"
                      variant="secondary"
                      onClick={async () => {
                        await receiveInTransitStockAtomic({ tenantId, uid, email, balance: b });
                        onNotify('success', 'In-Transit Received', `Moved ${b.inTransit} units into On Hand.`);
                        await onRefresh();
                      }}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Receive ({b.inTransit})
                    </AppleButton>
                  ) : (
                    <span className="text-xs text-[#737784]">Balanced</span>
                  ),
              },
            ]}
          />
        )}

        {tab === 'products' && (
          <DataTable
            rows={filteredProducts}
            keyExtractor={(p) => p.id}
            emptyTitle="No products in catalog"
            emptyDescription="Add SKUs with HSN codes, cost/selling prices, and reorder points."
            columns={[
              {
                key: 'sku',
                header: 'SKU',
                render: (p) => <span className="font-mono-tabular text-xs font-semibold">{p.sku}</span>,
              },
              {
                key: 'name',
                header: 'Product Name',
                render: (p) => (
                  <div>
                    <div className="text-xs font-medium">{p.name}</div>
                    <div className="text-[11px] text-[#737784]">{p.category} · {p.brand || 'House Brand'}</div>
                  </div>
                ),
              },
              { key: 'cost', header: 'Cost', align: 'right', render: (p) => <span className="font-mono-tabular text-xs">{formatCurrency(p.costPrice, currency)}</span> },
              { key: 'price', header: 'Selling', align: 'right', render: (p) => <span className="font-mono-tabular text-xs font-semibold">{formatCurrency(p.sellingPrice, currency)}</span> },
              { key: 'reorder', header: 'Reorder Pt', align: 'right', render: (p) => <span className="font-mono-tabular text-xs">{p.reorderPoint} {p.unit}</span> },
              {
                key: 'status',
                header: 'Status',
                render: (p) => <StatusText tone={p.status === 'active' ? 'success' : 'neutral'} label={p.status.toUpperCase()} />,
              },
            ]}
          />
        )}

        {tab === 'ledger' && (
          <DataTable
            rows={filteredLedger}
            keyExtractor={(l) => l.id}
            emptyTitle="No ledger entries yet"
            emptyDescription="Every physical receipt, adjustment, transfer, reservation, and dispatch generates an immutable audit line."
            columns={[
              { key: 'time', header: 'Timestamp', render: (l) => <span className="font-mono-tabular text-xs text-[#737784]">{formatDateTime(l.createdAt)}</span> },
              { key: 'sku', header: 'SKU', render: (l) => <span className="font-mono-tabular text-xs font-semibold">{l.sku}</span> },
              {
                key: 'type',
                header: 'Movement',
                render: (l) => (
                  <StatusText
                    tone={l.quantityDelta > 0 ? 'success' : l.movementType === 'DAMAGE' ? 'danger' : 'info'}
                    label={l.movementType}
                  />
                ),
              },
              {
                key: 'delta',
                header: 'Qty Delta',
                align: 'right',
                render: (l) => (
                  <span className={`font-mono-tabular text-xs font-semibold ${l.quantityDelta >= 0 ? 'text-[#18794E] dark:text-[#4ADE80]' : 'text-[#DC5B61]'}`}>
                    {l.quantityDelta >= 0 ? `+${l.quantityDelta}` : l.quantityDelta}
                  </span>
                ),
              },
              { key: 'bal', header: 'On-Hand After', align: 'right', render: (l) => <span className="font-mono-tabular text-xs">{formatNumber(l.balanceAfter)}</span> },
              { key: 'ref', header: 'Reference & Note', render: (l) => <span className="text-xs text-[#737784]">{l.referenceType} · {l.note || l.referenceId}</span> },
            ]}
          />
        )}
      </SquircleCard>

      {/* New Product Modal */}
      <AppleModal open={productModalOpen} onClose={() => setProductModalOpen(false)} title="Create Product SKU" subtitle="Define catalog item and optional opening warehouse balance">
        <form onSubmit={handleCreateProduct} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <AppleInput label="SKU Code" required value={sku} onChange={(e) => setSku(e.target.value)} placeholder="AUD-PRO-100" />
            <AppleInput label="Category" required value={category} onChange={(e) => setCategory(e.target.value)} placeholder="Audio Hardware" />
          </div>
          <AppleInput label="Product Name" required value={name} onChange={(e) => setName(e.target.value)} placeholder="Studio Wireless Headset" />
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <AppleInput label="Brand" value={brand} onChange={(e) => setBrand(e.target.value)} placeholder="Kestrel" />
            <AppleInput label="Unit" required value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="PCS" />
            <AppleInput label="Reorder Point" type="number" min={0} required value={reorderPoint} onChange={(e) => setReorderPoint(e.target.value)} />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <AppleInput label="Cost Price" type="number" step="0.01" min={0} required value={costPrice} onChange={(e) => setCostPrice(e.target.value)} />
            <AppleInput label="Selling Price" type="number" step="0.01" min={0} required value={sellingPrice} onChange={(e) => setSellingPrice(e.target.value)} />
          </div>
          {warehouses.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-[#E8EAF0] dark:border-[#232838]">
              <AppleSelect
                label="Opening Warehouse"
                value={openingWhId}
                onChange={(e) => setOpeningWhId(e.target.value)}
                options={warehouses.map((w) => ({ value: w.id, label: `${w.code} · ${w.name}` }))}
              />
              <AppleInput label="Opening Stock Qty" type="number" min={0} value={openingQty} onChange={(e) => setOpeningQty(e.target.value)} />
            </div>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <AppleButton variant="secondary" onClick={() => setProductModalOpen(false)}>Cancel</AppleButton>
            <AppleButton type="submit" disabled={busy}>{busy ? 'Saving...' : 'Create SKU'}</AppleButton>
          </div>
        </form>
      </AppleModal>

      {/* Adjust Stock Modal */}
      <AppleModal open={adjustModalOpen} onClose={() => setAdjustModalOpen(false)} title="Atomic Stock Adjustment" subtitle="Writes a transactional balance update and immutable ledger row">
        <form onSubmit={handleAdjustStock} className="space-y-4">
          <AppleSelect
            label="Product SKU"
            value={adjProductId}
            onChange={(e) => setAdjProductId(e.target.value)}
            options={products.map((p) => ({ value: p.id, label: `${p.sku} · ${p.name}` }))}
          />
          <AppleSelect
            label="Warehouse"
            value={adjWarehouseId}
            onChange={(e) => setAdjWarehouseId(e.target.value)}
            options={warehouses.map((w) => ({ value: w.id, label: `${w.code} · ${w.name}` }))}
          />
          <div className="grid grid-cols-2 gap-4">
            <AppleSelect
              label="Movement Type"
              value={adjType}
              onChange={(e) => setAdjType(e.target.value as LedgerMovementType)}
              options={[
                { value: 'ADJUSTMENT', label: 'Stock Adjustment (+/-)' },
                { value: 'CYCLE_COUNT', label: 'Cycle Count Variance' },
                { value: 'RECEIPT', label: 'Manual Receipt (+)' },
                { value: 'DAMAGE', label: 'Mark Damaged (-)' },
              ]}
            />
            <AppleInput label="Quantity Delta" type="number" required value={adjDelta} onChange={(e) => setAdjDelta(e.target.value)} hint="Use negative to deduct" />
          </div>
          <AppleInput label="Audit Reason" required value={adjNote} onChange={(e) => setAdjNote(e.target.value)} />
          <div className="flex justify-end gap-2 pt-2">
            <AppleButton variant="secondary" onClick={() => setAdjustModalOpen(false)}>Cancel</AppleButton>
            <AppleButton type="submit" disabled={busy}>{busy ? 'Posting...' : 'Post Ledger Entry'}</AppleButton>
          </div>
        </form>
      </AppleModal>

      {/* Transfer Stock Modal */}
      <AppleModal open={transferModalOpen} onClose={() => setTransferModalOpen(false)} title="Inter-Warehouse Stock Transfer" subtitle="Maintains separate in-transit balances until received at destination">
        <form onSubmit={handleTransferStock} className="space-y-4">
          <AppleSelect
            label="Product SKU"
            value={trfProductId}
            onChange={(e) => setTrfProductId(e.target.value)}
            options={products.map((p) => ({ value: p.id, label: `${p.sku} · ${p.name}` }))}
          />
          <div className="grid grid-cols-2 gap-4">
            <AppleSelect
              label="Source Warehouse"
              value={trfFromWhId}
              onChange={(e) => setTrfFromWhId(e.target.value)}
              options={warehouses.map((w) => ({ value: w.id, label: `${w.code} · ${w.name}` }))}
            />
            <AppleSelect
              label="Destination Warehouse"
              value={trfToWhId}
              onChange={(e) => setTrfToWhId(e.target.value)}
              options={warehouses.map((w) => ({ value: w.id, label: `${w.code} · ${w.name}` }))}
            />
          </div>
          <AppleInput label="Quantity to Transfer" type="number" min={1} required value={trfQty} onChange={(e) => setTrfQty(e.target.value)} />
          <label className="flex items-center gap-2.5 text-xs text-[#171923] dark:text-[#E2E6F0]">
            <input type="checkbox" checked={trfImmediate} onChange={(e) => setTrfImmediate(e.target.checked)} className="rounded" />
            Receive immediately into destination On-Hand (leave unchecked to track In-Transit)
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <AppleButton variant="secondary" onClick={() => setTransferModalOpen(false)}>Cancel</AppleButton>
            <AppleButton type="submit" disabled={busy}>{busy ? 'Transferring...' : 'Execute Transfer'}</AppleButton>
          </div>
        </form>
      </AppleModal>
    </div>
  );
}
