import React from 'react';
import { ScanBarcode, CheckCircle2, Plus, Minus } from 'lucide-react';
import {
  AppleButton,
  AppleSelect,
  SquircleCard,
  StatusText,
} from '../components/ui/AppleKit.tsx';
import {
  adjustInventoryAtomic,
  advanceOrderFulfilmentStage,
} from '../services/wmsService.ts';
import {
  computeAvailableStock,
  type InventoryBalance,
  type Product,
  type SalesOrder,
  type Warehouse,
} from '../types/domain.ts';

export function HandheldPage({
  tenantId,
  uid,
  email,
  products,
  warehouses,
  inventory,
  orders,
  onRefresh,
  onNotify,
}: {
  tenantId: string;
  uid: string;
  email: string;
  products: Product[];
  warehouses: Warehouse[];
  inventory: InventoryBalance[];
  orders: SalesOrder[];
  onRefresh: () => Promise<void>;
  onNotify: (variant: 'success' | 'danger' | 'info' | 'warning', title: string, message: string) => void;
}) {
  const [scanInput, setScanInput] = React.useState('');
  const [whId, setWhId] = React.useState(warehouses[0]?.id || '');
  const [matchedProduct, setMatchedProduct] = React.useState<Product | null>(products[0] || null);
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    if (!whId && warehouses[0]) setWhId(warehouses[0].id);
    if (!matchedProduct && products[0]) setMatchedProduct(products[0]);
  }, [warehouses, products, whId, matchedProduct]);

  function handleBarcodeScan(e: React.FormEvent) {
    e.preventDefault();
    const code = scanInput.trim().toLowerCase();
    if (!code) return;
    const found = products.find(
      (p) =>
        p.sku.toLowerCase() === code ||
        (p.barcode && p.barcode.toLowerCase() === code),
    );
    if (found) {
      setMatchedProduct(found);
      onNotify('info', 'Barcode Matched', `${found.sku} · ${found.name}`);
      setScanInput('');
    } else {
      onNotify('warning', 'Unknown Barcode', `No catalog SKU matched "${scanInput}".`);
    }
  }

  const activeWh = warehouses.find((w) => w.id === whId);
  const bal = matchedProduct && activeWh
    ? inventory.find((b) => b.productId === matchedProduct.id && b.warehouseId === activeWh.id)
    : null;

  const pickTasks = orders.filter((o) =>
    ['RESERVED', 'PICKING'].includes(o.internalStatus) &&
    (!activeWh || o.warehouseId === activeWh.id),
  );

  async function quickCountDelta(delta: number) {
    if (!matchedProduct || !activeWh) return;
    setBusy(true);
    try {
      await adjustInventoryAtomic({
        tenantId,
        uid,
        email,
        product: matchedProduct,
        warehouse: activeWh,
        movementType: 'CYCLE_COUNT',
        delta,
        note: 'Handheld scanner quick count',
      });
      onNotify('success', 'Handheld Count Saved', `${matchedProduct.sku}: ${delta > 0 ? '+1' : '-1'} recorded.`);
      await onRefresh();
    } catch (err) {
      onNotify('danger', 'Count Error', err instanceof Error ? err.message : 'Cannot adjust');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      <SquircleCard>
        <div className="flex items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="font-display text-base font-semibold text-[#171923] dark:text-[#F1F3F9]">
              Handheld Barcode Terminal
            </h2>
            <p className="text-xs text-[#737784]">
              Optimized for touch screens and USB/Bluetooth keyboard-wedge scanners
            </p>
          </div>
          <ScanBarcode className="w-5 h-5 text-[#303F85] dark:text-[#7E8FE0]" />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4">
          <AppleSelect
            label="Active Floor Warehouse"
            value={whId}
            onChange={(e) => setWhId(e.target.value)}
            options={warehouses.map((w) => ({ value: w.id, label: `${w.code} · ${w.name}` }))}
          />
          <form onSubmit={handleBarcodeScan}>
            <label className="block">
              <span className="block mb-1.5 text-xs font-medium text-[#171923] dark:text-[#E2E6F0]">
                Scan Barcode / SKU (Press Enter)
              </span>
              <input
                type="text"
                value={scanInput}
                onChange={(e) => setScanInput(e.target.value)}
                placeholder="8901234560011 or AUD-ANC-901"
                autoFocus
                className="w-full min-h-[44px] px-3.5 text-sm font-mono-tabular bg-[#F9FAFC] dark:bg-[#191D2B] border border-[#303F85]/40 squircle-sm focus:outline-none focus:border-[#303F85]"
              />
            </label>
          </form>
        </div>

        {matchedProduct && activeWh && (
          <div className="p-4 bg-[#F9FAFC] dark:bg-[#191D2B] border border-[#E8EAF0] dark:border-[#232838] squircle-md flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <div className="font-mono-tabular text-xs font-semibold text-[#303F85] dark:text-[#7E8FE0]">
                {matchedProduct.sku} · Bin {bal?.binLocation || 'UNASSIGNED'}
              </div>
              <div className="text-sm font-semibold text-[#171923] dark:text-[#F1F3F9] mt-0.5">
                {matchedProduct.name}
              </div>
              <div className="text-xs text-[#737784] mt-1 font-mono-tabular">
                On Hand: {bal?.onHand ?? 0} · Reserved: {bal?.reserved ?? 0} · Avail: {bal ? computeAvailableStock(bal) : 0}
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <AppleButton variant="secondary" disabled={busy} onClick={() => void quickCountDelta(-1)}>
                <Minus className="w-4 h-4" />1
              </AppleButton>
              <AppleButton disabled={busy} onClick={() => void quickCountDelta(1)}>
                <Plus className="w-4 h-4" />1 Receive
              </AppleButton>
            </div>
          </div>
        )}
      </SquircleCard>

      <SquircleCard>
        <h3 className="font-display text-sm font-semibold text-[#171923] dark:text-[#F1F3F9] mb-3">
          1-Tap Pick Tasks ({pickTasks.length})
        </h3>
        {pickTasks.length === 0 ? (
          <p className="text-xs text-[#737784] py-6 text-center">No pending pick waves at this facility.</p>
        ) : (
          <div className="space-y-2.5">
            {pickTasks.map((o) => (
              <div
                key={o.id}
                className="p-3.5 border border-[#E8EAF0] dark:border-[#232838] squircle-sm flex items-center justify-between gap-3"
              >
                <div>
                  <div className="font-mono-tabular text-xs font-semibold">{o.orderNumber}</div>
                  <div className="text-xs text-[#737784]">
                    {o.lineItems.map((l) => `${l.quantity}x ${l.sku}`).join(', ')}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <StatusText tone="info" label={o.internalStatus} />
                  <AppleButton
                    size="sm"
                    onClick={async () => {
                      await advanceOrderFulfilmentStage({
                        tenantId,
                        uid,
                        email,
                        order: o,
                        nextStatus: o.internalStatus === 'RESERVED' ? 'PICKING' : 'PACKED',
                      });
                      onNotify('success', 'Task Updated', `${o.orderNumber} updated.`);
                      await onRefresh();
                    }}
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    {o.internalStatus === 'RESERVED' ? 'Pick' : 'Confirm Pack'}
                  </AppleButton>
                </div>
              </div>
            ))}
          </div>
        )}
      </SquircleCard>
    </div>
  );
}
