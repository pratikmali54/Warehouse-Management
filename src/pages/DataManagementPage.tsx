import React from 'react';
import { Download, FileSpreadsheet, UploadCloud, AlertCircle, CheckCircle2 } from 'lucide-react';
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
  commitValidatedImport,
  downloadFailedRowsCsv,
  downloadTemplateFile,
  exportDatasetFile,
  MODULE_SCHEMAS,
  parseUploadFile,
  validateMappedRows,
  type ImportModuleKey,
  type ParsedFileResult,
  type ValidatedRow,
} from '../services/dataEngine.ts';
import { recordDataJob } from '../services/wmsService.ts';
import {
  computeAvailableStock,
  type DataOperationJob,
  type InventoryBalance,
  type Product,
  type SalesOrder,
  type StockLedgerEntry,
  type Warehouse,
} from '../types/domain.ts';

export function DataManagementPage({
  tenantId,
  uid,
  email,
  products,
  warehouses,
  inventory,
  orders,
  ledger,
  dataJobs,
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
  ledger: StockLedgerEntry[];
  dataJobs: DataOperationJob[];
  onRefresh: () => Promise<void>;
  onNotify: (variant: 'success' | 'danger' | 'info' | 'warning', title: string, message: string) => void;
}) {
  const [subTab, setSubTab] = React.useState<'import' | 'export' | 'history' | 'templates'>('import');
  const [importModule, setImportModule] = React.useState<ImportModuleKey>('products');
  const [parsed, setParsed] = React.useState<ParsedFileResult | null>(null);
  const [columnMap, setColumnMap] = React.useState<Record<string, string>>({});
  const [validated, setValidated] = React.useState<ValidatedRow[] | null>(null);
  const [busy, setBusy] = React.useState(false);

  // Export Builder state
  const [exportModule, setExportModule] = React.useState<'products' | 'inventory' | 'orders' | 'ledger'>('inventory');
  const [exportFormat, setExportFormat] = React.useState<'CSV' | 'XLSX' | 'JSON'>('CSV');
  const [exportWhFilter, setExportWhFilter] = React.useState('ALL');

  const schemaSpec = MODULE_SCHEMAS[importModule];
  const allTargetFields = [...schemaSpec.requiredFields, ...schemaSpec.optionalFields];

  async function handleFileSelect(file: File | undefined) {
    if (!file) return;
    try {
      const result = await parseUploadFile(file);
      setParsed(result);
      // Auto-detect matching columns case-insensitively
      const nextMap: Record<string, string> = {};
      allTargetFields.forEach((field) => {
        const match = result.headers.find(
          (h) => h.trim().toLowerCase() === field.toLowerCase(),
        );
        if (match) nextMap[field] = match;
      });
      setColumnMap(nextMap);
      setValidated(null);
    } catch (err) {
      onNotify('danger', 'File Parse Error', err instanceof Error ? err.message : 'Invalid file');
    }
  }

  function handleValidatePreview() {
    if (!parsed) return;
    const existingOrdKeys = new Set(
      orders.map((o) => `${o.channelCode}::${o.externalOrderId.toLowerCase()}`),
    );
    const res = validateMappedRows({
      module: importModule,
      rows: parsed.rows,
      columnMap,
      existingProducts: products,
      existingWarehouses: warehouses,
      existingExternalOrderIds: existingOrdKeys,
    });
    setValidated(res);
  }

  async function handleCommitImport() {
    if (!parsed || !validated) return;
    setBusy(true);
    try {
      const res = await commitValidatedImport({
        tenantId,
        uid,
        email,
        module: importModule,
        format: parsed.format,
        fileName: parsed.fileName,
        validatedRows: validated,
      });
      onNotify(
        res.failedCount > 0 ? 'warning' : 'success',
        'Import Completed',
        `Imported ${res.validCount} valid rows (${res.failedCount} failed).`,
      );
      setParsed(null);
      setValidated(null);
      await onRefresh();
    } catch (err) {
      onNotify('danger', 'Import Failed', err instanceof Error ? err.message : 'Batch error');
    } finally {
      setBusy(false);
    }
  }

  async function handleRunExport() {
    let rows: Record<string, unknown>[] = [];
    let cols: string[] = [];

    if (exportModule === 'products') {
      cols = ['sku', 'name', 'category', 'brand', 'unit', 'costPrice', 'sellingPrice', 'reorderPoint', 'status'];
      rows = products.map((p) => ({
        sku: p.sku,
        name: p.name,
        category: p.category,
        brand: p.brand || '',
        unit: p.unit,
        costPrice: p.costPrice,
        sellingPrice: p.sellingPrice,
        reorderPoint: p.reorderPoint,
        status: p.status,
      }));
    } else if (exportModule === 'inventory') {
      cols = ['sku', 'productName', 'warehouseName', 'binLocation', 'onHand', 'reserved', 'hold', 'safetyStock', 'available', 'inTransit'];
      rows = inventory
        .filter((b) => exportWhFilter === 'ALL' || b.warehouseId === exportWhFilter)
        .map((b) => ({
          sku: b.sku,
          productName: b.productName,
          warehouseName: b.warehouseName,
          binLocation: b.binLocation || '',
          onHand: b.onHand,
          reserved: b.reserved,
          hold: b.hold,
          safetyStock: b.safetyStock,
          available: computeAvailableStock(b),
          inTransit: b.inTransit,
        }));
    } else if (exportModule === 'orders') {
      cols = ['orderNumber', 'externalOrderId', 'channelCode', 'customerName', 'destinationCity', 'internalStatus', 'paymentStatus', 'totalAmount', 'dispatchedUnits', 'totalUnits'];
      rows = orders
        .filter((o) => exportWhFilter === 'ALL' || o.warehouseId === exportWhFilter)
        .map((o) => ({
          orderNumber: o.orderNumber,
          externalOrderId: o.externalOrderId,
          channelCode: o.channelCode,
          customerName: o.customerName,
          destinationCity: o.destinationCity,
          internalStatus: o.internalStatus,
          paymentStatus: o.paymentStatus,
          totalAmount: o.totalAmount,
          dispatchedUnits: o.dispatchedUnits,
          totalUnits: o.totalUnits,
        }));
    } else {
      cols = ['sku', 'warehouseId', 'movementType', 'quantityDelta', 'balanceAfter', 'referenceType', 'referenceId', 'note'];
      rows = ledger
        .filter((l) => exportWhFilter === 'ALL' || l.warehouseId === exportWhFilter)
        .map((l) => ({
          sku: l.sku,
          warehouseId: l.warehouseId,
          movementType: l.movementType,
          quantityDelta: l.quantityDelta,
          balanceAfter: l.balanceAfter,
          referenceType: l.referenceType,
          referenceId: l.referenceId,
          note: l.note || '',
        }));
    }

    const fileBase = `meridian_${exportModule}_${new Date().toISOString().slice(0, 10)}`;
    exportDatasetFile({
      fileNameBase: fileBase,
      format: exportFormat,
      rows,
      selectedColumns: cols,
    });

    await recordDataJob({
      tenantId,
      uid,
      direction: 'EXPORT',
      module: exportModule,
      format: exportFormat,
      fileName: `${fileBase}.${exportFormat.toLowerCase()}`,
      status: 'COMPLETED',
      totalRows: rows.length,
      validRows: rows.length,
      failedRows: 0,
    });
    onNotify('success', 'Export Downloaded', `Exported ${rows.length} ${exportModule} records as ${exportFormat}.`);
    await onRefresh();
  }

  const validCount = validated ? validated.filter((v) => v.valid).length : 0;
  const failedRows = validated ? validated.filter((v) => !v.valid) : [];

  return (
    <div className="space-y-6">
      <SegmentedControl
        value={subTab}
        onChange={setSubTab}
        options={[
          { value: 'import', label: 'Import Data Wizard' },
          { value: 'export', label: 'Export Center' },
          { value: 'templates', label: 'Templates' },
          { value: 'history', label: 'Job History', count: dataJobs.length },
        ]}
      />

      {subTab === 'import' && (
        <SquircleCard className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-end">
            <AppleSelect
              label="Target Module"
              value={importModule}
              onChange={(e) => {
                setImportModule(e.target.value as ImportModuleKey);
                setParsed(null);
                setValidated(null);
              }}
              options={[
                { value: 'products', label: 'Products Catalog (CSV / XLSX / JSON)' },
                { value: 'warehouses', label: 'Warehouses & Nodes' },
                { value: 'opening_stock', label: 'Opening Stock Balances (Transactional)' },
                { value: 'orders', label: 'Channel Orders (Meesho / CSV Fallback)' },
              ]}
            />
            <div className="flex items-center gap-2">
              <AppleButton variant="secondary" size="sm" onClick={() => downloadTemplateFile(importModule, 'CSV')}>
                <Download className="w-3.5 h-3.5" />
                Download CSV Template
              </AppleButton>
              <AppleButton variant="secondary" size="sm" onClick={() => downloadTemplateFile(importModule, 'XLSX')}>
                <FileSpreadsheet className="w-3.5 h-3.5" />
                XLSX Template
              </AppleButton>
            </div>
          </div>

          {/* Drag & Drop Upload Box */}
          <label
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              void handleFileSelect(e.dataTransfer.files[0]);
            }}
            className="flex flex-col items-center justify-center p-8 border border-dashed border-[#D0D5E2] dark:border-[#2E354A] bg-[#F9FAFC] dark:bg-[#191D2B] squircle-md cursor-pointer hover:border-[#303F85] transition-colors"
          >
            <UploadCloud className="w-7 h-7 text-[#303F85] dark:text-[#7E8FE0] mb-2" />
            <div className="text-sm font-medium text-[#171923] dark:text-[#F1F3F9]">
              {parsed ? `${parsed.fileName} (${parsed.rows.length} rows detected)` : 'Drop CSV, XLSX, or JSON file here, or click to browse'}
            </div>
            <div className="text-xs text-[#737784] mt-1">
              Supports auto-column mapping, Zod type checks, foreign key lookup & duplicate prevention
            </div>
            <input
              type="file"
              accept=".csv,.xlsx,.xls,.json"
              className="sr-only"
              onChange={(e) => void handleFileSelect(e.target.files?.[0])}
            />
          </label>

          {/* Column Mapping */}
          {parsed && (
            <div className="space-y-4 pt-2 border-t border-[#E8EAF0] dark:border-[#232838]">
              <div className="flex items-center justify-between">
                <h4 className="font-display text-sm font-semibold">Column Mapping</h4>
                <AppleButton size="sm" onClick={handleValidatePreview}>
                  Validate & Preview Rows
                </AppleButton>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {allTargetFields.map((field) => {
                  const isReq = schemaSpec.requiredFields.includes(field);
                  return (
                    <AppleSelect
                      key={field}
                      label={`${field}${isReq ? ' *' : ''}`}
                      value={columnMap[field] || ''}
                      onChange={(e) => setColumnMap((prev) => ({ ...prev, [field]: e.target.value }))}
                      options={[
                        { value: '', label: '-- Unmapped --' },
                        ...parsed.headers.map((h) => ({ value: h, label: h })),
                      ]}
                    />
                  );
                })}
              </div>
            </div>
          )}

          {/* Validation Preview */}
          {validated && (
            <div className="space-y-4 pt-4 border-t border-[#E8EAF0] dark:border-[#232838]">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-4 text-xs font-medium">
                  <span className="inline-flex items-center gap-1.5 text-[#18794E] dark:text-[#4ADE80]">
                    <CheckCircle2 className="w-4 h-4" />
                    Valid rows: <span className="font-mono-tabular font-semibold">{validCount}</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-[#B4232A] dark:text-[#F87171]">
                    <AlertCircle className="w-4 h-4" />
                    Invalid rows: <span className="font-mono-tabular font-semibold">{failedRows.length}</span>
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  {failedRows.length > 0 && (
                    <AppleButton variant="danger" size="sm" onClick={() => downloadFailedRowsCsv(failedRows)}>
                      Download Failed Rows CSV
                    </AppleButton>
                  )}
                  <AppleButton size="sm" disabled={validCount === 0 || busy} onClick={handleCommitImport}>
                    {busy ? 'Committing Batch...' : `Commit ${validCount} Valid Rows`}
                  </AppleButton>
                </div>
              </div>

              <div className="max-h-64 overflow-y-auto border border-[#E8EAF0] dark:border-[#232838] squircle-sm">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#F9FAFC] dark:bg-[#191D2B] border-b border-[#E8EAF0] dark:border-[#232838]">
                    <tr>
                      <th className="py-2 px-3">Row</th>
                      <th className="py-2 px-3">Status</th>
                      <th className="py-2 px-3">Preview Payload</th>
                      <th className="py-2 px-3">Validation Detail</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F0F2F6] dark:divide-[#1D2232]">
                    {validated.slice(0, 50).map((r) => (
                      <tr key={r.rowIndex}>
                        <td className="py-2 px-3 font-mono-tabular">{r.rowIndex}</td>
                        <td className="py-2 px-3">
                          <StatusText tone={r.valid ? 'success' : 'danger'} label={r.valid ? 'VALID' : 'ERROR'} />
                        </td>
                        <td className="py-2 px-3 font-mono-tabular text-[11px] truncate max-w-[300px]">
                          {JSON.stringify(r.mapped)}
                        </td>
                        <td className="py-2 px-3 text-[#DC5B61]">{r.error || 'Ready'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </SquircleCard>
      )}

      {subTab === 'export' && (
        <SquircleCard className="space-y-5">
          <div>
            <h3 className="font-display text-sm font-semibold text-[#171923] dark:text-[#F1F3F9]">
              Filtered Multi-Format Dataset Export
            </h3>
            <p className="text-xs text-[#737784] mt-0.5">
              Export tenant-scoped operational datasets in CSV, Excel (XLSX), or JSON with audit job logging.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <AppleSelect
              label="Dataset Module"
              value={exportModule}
              onChange={(e) => setExportModule(e.target.value as typeof exportModule)}
              options={[
                { value: 'inventory', label: 'Inventory Balances' },
                { value: 'products', label: 'Product Catalog SKUs' },
                { value: 'orders', label: 'Sales Orders' },
                { value: 'ledger', label: 'Immutable Stock Ledger' },
              ]}
            />
            <AppleSelect
              label="Warehouse Filter"
              value={exportWhFilter}
              onChange={(e) => setExportWhFilter(e.target.value)}
              options={[
                { value: 'ALL', label: 'All Warehouses' },
                ...warehouses.map((w) => ({ value: w.id, label: `${w.code} · ${w.name}` })),
              ]}
            />
            <AppleSelect
              label="Output Format"
              value={exportFormat}
              onChange={(e) => setExportFormat(e.target.value as 'CSV' | 'XLSX' | 'JSON')}
              options={[
                { value: 'CSV', label: 'CSV (.csv)' },
                { value: 'XLSX', label: 'Excel Workbook (.xlsx)' },
                { value: 'JSON', label: 'Structured JSON (.json)' },
              ]}
            />
          </div>
          <div className="flex justify-end">
            <AppleButton onClick={() => void handleRunExport()}>
              <Download className="w-4 h-4" />
              Generate & Download Export
            </AppleButton>
          </div>
        </SquircleCard>
      )}

      {subTab === 'templates' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {Object.values(MODULE_SCHEMAS).map((spec) => (
            <SquircleCard key={spec.key}>
              <h4 className="font-display text-sm font-semibold text-[#171923] dark:text-[#F1F3F9]">
                {spec.label}
              </h4>
              <p className="text-xs text-[#737784] mt-1">
                Required: <span className="font-mono-tabular">{spec.requiredFields.join(', ')}</span>
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                <AppleButton size="sm" variant="secondary" onClick={() => downloadTemplateFile(spec.key, 'CSV')}>
                  CSV Template
                </AppleButton>
                <AppleButton size="sm" variant="secondary" onClick={() => downloadTemplateFile(spec.key, 'XLSX')}>
                  XLSX Template
                </AppleButton>
                <AppleButton size="sm" variant="secondary" onClick={() => downloadTemplateFile(spec.key, 'JSON')}>
                  JSON Template
                </AppleButton>
              </div>
            </SquircleCard>
          ))}
        </div>
      )}

      {subTab === 'history' && (
        <SquircleCard>
          <DataTable
            rows={dataJobs}
            keyExtractor={(j) => j.id}
            emptyTitle="No import or export jobs recorded"
            emptyDescription="Completed imports and exports are logged here with valid/failed row counts."
            columns={[
              { key: 'dir', header: 'Direction', render: (j) => <StatusText tone={j.direction === 'IMPORT' ? 'info' : 'neutral'} label={j.direction} /> },
              { key: 'mod', header: 'Module · File', render: (j) => <div><div className="text-xs font-semibold">{j.module}</div><div className="text-[11px] text-[#737784]">{j.fileName}</div></div> },
              { key: 'fmt', header: 'Format', render: (j) => <span className="font-mono-tabular text-xs">{j.format}</span> },
              { key: 'rows', header: 'Valid / Failed', align: 'right', render: (j) => <span className="font-mono-tabular text-xs">{j.validRows} ok · {j.failedRows} err</span> },
              { key: 'status', header: 'Status', render: (j) => <StatusText tone={j.status === 'COMPLETED' ? 'success' : j.status === 'PARTIAL' ? 'warning' : 'danger'} label={j.status} /> },
              { key: 'time', header: 'Timestamp', render: (j) => <span className="font-mono-tabular text-xs text-[#737784]">{formatDateTime(j.createdAt)}</span> },
            ]}
          />
        </SquircleCard>
      )}
    </div>
  );
}
