import Papa from 'papaparse';
import { readSheet } from 'read-excel-file/browser';
import writeXlsxFile, { type Row as ExcelRow } from 'write-excel-file/browser';
import { z } from 'zod';
import { writeBatch, doc, serverTimestamp } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase.ts';
import { generateId, sanitizeId } from '../lib/format.ts';
import { recordDataJob } from './wmsService.ts';
import type { Product, Warehouse } from '../types/domain.ts';

export type ImportModuleKey = 'products' | 'warehouses' | 'opening_stock' | 'orders';

export interface ModuleSchemaSpec {
  key: ImportModuleKey;
  label: string;
  requiredFields: string[];
  optionalFields: string[];
  sampleRow: Record<string, string | number>;
}

export const MODULE_SCHEMAS: Record<ImportModuleKey, ModuleSchemaSpec> = {
  products: {
    key: 'products',
    label: 'Product Catalog SKUs',
    requiredFields: ['sku', 'name', 'category', 'unit', 'costPrice', 'sellingPrice', 'reorderPoint'],
    optionalFields: ['barcode', 'brand', 'hsnCode', 'gstRate'],
    sampleRow: {
      sku: 'AUD-SPK-320',
      name: 'Wireless Studio Monitor Speaker',
      category: 'Audio Hardware',
      brand: 'Kestrel Audio',
      unit: 'PCS',
      costPrice: 84,
      sellingPrice: 179,
      reorderPoint: 20,
      barcode: '8901234560998',
    },
  },
  warehouses: {
    key: 'warehouses',
    label: 'Warehouses & Nodes',
    requiredFields: ['code', 'name', 'type', 'city', 'country', 'capacityUnits', 'pickingStrategy'],
    optionalFields: ['branch'],
    sampleRow: {
      code: 'DEL-03',
      name: 'Delhi NCR Regional Hub',
      type: 'own',
      branch: 'North India',
      city: 'Noida',
      country: 'India',
      capacityUnits: 28000,
      pickingStrategy: 'FIFO',
    },
  },
  opening_stock: {
    key: 'opening_stock',
    label: 'Opening Stock Balances',
    requiredFields: ['sku', 'warehouseCode', 'quantity'],
    optionalFields: ['binLocation', 'safetyStock'],
    sampleRow: {
      sku: 'AUD-ANC-901',
      warehouseCode: 'MUM-01',
      quantity: 25,
      binLocation: 'A-04-B2',
      safetyStock: 10,
    },
  },
  orders: {
    key: 'orders',
    label: 'Channel Sales Orders (Meesho / CSV Fallback)',
    requiredFields: ['externalOrderId', 'channelCode', 'customerName', 'destinationCity', 'sku', 'quantity', 'unitPrice'],
    optionalFields: ['paymentStatus'],
    sampleRow: {
      externalOrderId: 'MSH-778910',
      channelCode: 'meesho',
      customerName: 'Priya Nair',
      destinationCity: 'Kochi',
      sku: 'AUD-ANC-901',
      quantity: 2,
      unitPrice: 149,
      paymentStatus: 'COD',
    },
  },
};

export interface ParsedFileResult {
  headers: string[];
  rows: Record<string, unknown>[];
  format: 'CSV' | 'XLSX' | 'JSON';
  fileName: string;
}

export async function parseUploadFile(file: File): Promise<ParsedFileResult> {
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.csv')) {
    const text = await file.text();
    const parsed = Papa.parse<Record<string, unknown>>(text, {
      header: true,
      skipEmptyLines: true,
    });
    return {
      headers: parsed.meta.fields || [],
      rows: parsed.data,
      format: 'CSV',
      fileName: file.name,
    };
  }
  if (lower.endsWith('.json')) {
    const text = await file.text();
    const raw = JSON.parse(text) as unknown;
    const rows = Array.isArray(raw) ? (raw as Record<string, unknown>[]) : [];
    const headers = rows.length > 0 ? Object.keys(rows[0]) : [];
    return { headers, rows, format: 'JSON', fileName: file.name };
  }
  if (lower.endsWith('.xlsx') || lower.endsWith('.xls')) {
    const rawRows = await readSheet(file);
    if (rawRows.length === 0) {
      return { headers: [], rows: [], format: 'XLSX', fileName: file.name };
    }
    const headers = rawRows[0].map((cell) => String(cell ?? '').trim());
    const rows = rawRows.slice(1).map((r) => {
      const obj: Record<string, unknown> = {};
      headers.forEach((h, idx) => {
        if (h) obj[h] = r[idx] ?? '';
      });
      return obj;
    });
    return { headers: headers.filter(Boolean), rows, format: 'XLSX', fileName: file.name };
  }
  throw new Error('Unsupported file format. Please upload CSV, XLSX, or JSON.');
}

export interface ValidatedRow {
  rowIndex: number;
  mapped: Record<string, unknown>;
  valid: boolean;
  error?: string;
}

const productRowSchema = z.object({
  sku: z.string().trim().min(2).max(64),
  name: z.string().trim().min(2).max(160),
  category: z.string().trim().min(1).max(80),
  unit: z.string().trim().min(1).max(24),
  costPrice: z.coerce.number().min(0),
  sellingPrice: z.coerce.number().min(0),
  reorderPoint: z.coerce.number().min(0),
  barcode: z.string().trim().max(64).optional(),
  brand: z.string().trim().max(80).optional(),
});

const warehouseRowSchema = z.object({
  code: z.string().trim().min(2).max(32),
  name: z.string().trim().min(2).max(120),
  type: z.enum(['own', '3pl', 'marketplace']),
  city: z.string().trim().min(1).max(80),
  country: z.string().trim().min(2).max(64),
  capacityUnits: z.coerce.number().min(100),
  pickingStrategy: z.enum(['FIFO', 'FEFO', 'WAVE', 'ZONE']),
  branch: z.string().trim().max(100).optional(),
});

const openingStockRowSchema = z.object({
  sku: z.string().trim().min(2).max(64),
  warehouseCode: z.string().trim().min(2).max(32),
  quantity: z.coerce.number().int().min(1),
  binLocation: z.string().trim().max(64).optional(),
  safetyStock: z.coerce.number().min(0).optional(),
});

const orderRowSchema = z.object({
  externalOrderId: z.string().trim().min(1).max(128),
  channelCode: z.enum(['shopify', 'amazon', 'flipkart', 'woocommerce', 'ebay', 'meesho', 'custom_api', 'manual']),
  customerName: z.string().trim().min(1).max(120),
  destinationCity: z.string().trim().min(1).max(80),
  sku: z.string().trim().min(2).max(64),
  quantity: z.coerce.number().int().min(1),
  unitPrice: z.coerce.number().min(0),
  paymentStatus: z.enum(['PAID', 'COD', 'PENDING', 'REFUNDED']).optional(),
});

export function validateMappedRows(params: {
  module: ImportModuleKey;
  rows: Record<string, unknown>[];
  columnMap: Record<string, string>;
  existingProducts: Product[];
  existingWarehouses: Warehouse[];
  existingExternalOrderIds: Set<string>;
}): ValidatedRow[] {
  const seenKeys = new Set<string>();

  return params.rows.slice(0, 500).map((raw, idx) => {
    const mapped: Record<string, unknown> = {};
    Object.entries(params.columnMap).forEach(([targetField, sourceCol]) => {
      if (sourceCol) mapped[targetField] = raw[sourceCol];
    });

    if (params.module === 'products') {
      const res = productRowSchema.safeParse(mapped);
      if (!res.success) {
        return { rowIndex: idx + 1, mapped, valid: false, error: res.error.issues[0]?.message || 'Invalid product fields' };
      }
      const skuUpper = res.data.sku.toUpperCase();
      if (seenKeys.has(skuUpper) || params.existingProducts.some((p) => p.sku.toUpperCase() === skuUpper)) {
        return { rowIndex: idx + 1, mapped, valid: false, error: `Duplicate SKU: ${skuUpper}` };
      }
      seenKeys.add(skuUpper);
      return { rowIndex: idx + 1, mapped: res.data, valid: true };
    }

    if (params.module === 'warehouses') {
      const res = warehouseRowSchema.safeParse(mapped);
      if (!res.success) {
        return { rowIndex: idx + 1, mapped, valid: false, error: res.error.issues[0]?.message || 'Invalid warehouse fields' };
      }
      const codeUpper = res.data.code.toUpperCase();
      if (seenKeys.has(codeUpper) || params.existingWarehouses.some((w) => w.code.toUpperCase() === codeUpper)) {
        return { rowIndex: idx + 1, mapped, valid: false, error: `Duplicate warehouse code: ${codeUpper}` };
      }
      seenKeys.add(codeUpper);
      return { rowIndex: idx + 1, mapped: res.data, valid: true };
    }

    if (params.module === 'opening_stock') {
      const res = openingStockRowSchema.safeParse(mapped);
      if (!res.success) {
        return { rowIndex: idx + 1, mapped, valid: false, error: res.error.issues[0]?.message || 'Invalid stock row' };
      }
      const prod = params.existingProducts.find((p) => p.sku.toUpperCase() === res.data.sku.toUpperCase());
      const wh = params.existingWarehouses.find((w) => w.code.toUpperCase() === res.data.warehouseCode.toUpperCase());
      if (!prod) return { rowIndex: idx + 1, mapped, valid: false, error: `Unknown SKU: ${res.data.sku}` };
      if (!wh) return { rowIndex: idx + 1, mapped, valid: false, error: `Unknown Warehouse: ${res.data.warehouseCode}` };
      return { rowIndex: idx + 1, mapped: { ...res.data, product: prod, warehouse: wh }, valid: true };
    }

    const res = orderRowSchema.safeParse(mapped);
    if (!res.success) {
      return { rowIndex: idx + 1, mapped, valid: false, error: res.error.issues[0]?.message || 'Invalid order row' };
    }
    const dedupeKey = `${res.data.channelCode}::${res.data.externalOrderId.toLowerCase()}`;
    if (seenKeys.has(dedupeKey) || params.existingExternalOrderIds.has(dedupeKey)) {
      return { rowIndex: idx + 1, mapped, valid: false, error: `Duplicate order ID: ${res.data.externalOrderId}` };
    }
    const prod = params.existingProducts.find((p) => p.sku.toUpperCase() === res.data.sku.toUpperCase());
    if (!prod) {
      return { rowIndex: idx + 1, mapped, valid: false, error: `SKU not found in catalog: ${res.data.sku}` };
    }
    seenKeys.add(dedupeKey);
    return { rowIndex: idx + 1, mapped: { ...res.data, product: prod }, valid: true };
  });
}

export async function commitValidatedImport(params: {
  tenantId: string;
  uid: string;
  email: string;
  module: ImportModuleKey;
  format: 'CSV' | 'XLSX' | 'JSON';
  fileName: string;
  validatedRows: ValidatedRow[];
}) {
  const validRows = params.validatedRows.filter((r) => r.valid);
  const failedRows = params.validatedRows.filter((r) => !r.valid);

  // Process in safe Firestore writeBatch chunks (<= 250 writes per batch)
  const chunkSize = 100;
  for (let i = 0; i < validRows.length; i += chunkSize) {
    const chunk = validRows.slice(i, i + chunkSize);
    const batch = writeBatch(db);

    for (const row of chunk) {
      const m = row.mapped;
      if (params.module === 'products') {
        const id = sanitizeId(`prod_${String(m.sku)}_${Date.now().toString(36)}_${row.rowIndex}`);
        batch.set(doc(db, 'tenants', params.tenantId, 'products', id), {
          tenantId: params.tenantId,
          sku: String(m.sku).toUpperCase().slice(0, 64),
          name: String(m.name).slice(0, 160),
          category: String(m.category).slice(0, 80),
          unit: String(m.unit).toUpperCase().slice(0, 24),
          costPrice: Number(m.costPrice),
          sellingPrice: Number(m.sellingPrice),
          reorderPoint: Number(m.reorderPoint),
          ...(m.barcode ? { barcode: String(m.barcode).slice(0, 64) } : {}),
          ...(m.brand ? { brand: String(m.brand).slice(0, 80) } : {}),
          trackBatches: false,
          status: 'active',
          createdBy: params.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else if (params.module === 'warehouses') {
        const id = sanitizeId(`wh_${String(m.code)}_${Date.now().toString(36)}_${row.rowIndex}`);
        batch.set(doc(db, 'tenants', params.tenantId, 'warehouses', id), {
          tenantId: params.tenantId,
          code: String(m.code).toUpperCase().slice(0, 32),
          name: String(m.name).slice(0, 120),
          type: m.type,
          branch: String(m.branch || 'Imported Branch').slice(0, 100),
          city: String(m.city).slice(0, 80),
          country: String(m.country).slice(0, 64),
          capacityUnits: Number(m.capacityUnits),
          zonesCount: 4,
          binsCount: 100,
          pickingStrategy: m.pickingStrategy,
          status: 'active',
          createdBy: params.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else if (params.module === 'opening_stock') {
        const prod = m.product as Product;
        const wh = m.warehouse as Warehouse;
        const qty = Number(m.quantity);
        const balId = sanitizeId(`${wh.id}__${prod.id}`);
        batch.set(doc(db, 'tenants', params.tenantId, 'inventory', balId), {
          tenantId: params.tenantId,
          productId: prod.id,
          sku: prod.sku,
          productName: prod.name,
          warehouseId: wh.id,
          warehouseName: wh.name,
          binLocation: String(m.binLocation || 'IMP-01').slice(0, 64),
          onHand: qty,
          reserved: 0,
          hold: 0,
          safetyStock: Number(m.safetyStock || 0),
          damaged: 0,
          incoming: 0,
          inTransit: 0,
          updatedAt: serverTimestamp(),
        });
        batch.set(doc(db, 'tenants', params.tenantId, 'ledger', generateId('led')), {
          tenantId: params.tenantId,
          productId: prod.id,
          sku: prod.sku,
          warehouseId: wh.id,
          movementType: 'RECEIPT',
          quantityDelta: qty,
          balanceAfter: qty,
          referenceType: 'BULK_IMPORT',
          referenceId: params.fileName.slice(0, 128),
          note: `Bulk opening stock import (${params.fileName})`,
          actorUid: params.uid,
          createdAt: serverTimestamp(),
        });
      } else if (params.module === 'orders') {
        const prod = m.product as Product;
        const qty = Number(m.quantity);
        const unitPrice = Number(m.unitPrice);
        const ordId = generateId('ord');
        batch.set(doc(db, 'tenants', params.tenantId, 'orders', ordId), {
          tenantId: params.tenantId,
          orderNumber: `ORD-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`,
          externalOrderId: String(m.externalOrderId).slice(0, 128),
          channelCode: m.channelCode,
          externalStatus: 'Imported CSV',
          internalStatus: 'NEW',
          paymentStatus: m.paymentStatus || 'PAID',
          fulfilmentMode: 'OWN',
          customerName: String(m.customerName).slice(0, 120),
          destinationCity: String(m.destinationCity).slice(0, 80),
          totalAmount: Number((qty * unitPrice).toFixed(2)),
          itemsCount: 1,
          dispatchedUnits: 0,
          totalUnits: qty,
          lineItems: [
            {
              productId: prod.id,
              sku: prod.sku,
              productName: prod.name,
              quantity: qty,
              dispatchedQty: 0,
              unitPrice,
            },
          ],
          createdBy: params.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }

    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `tenants/${params.tenantId}/${params.module}`);
    }
  }

  const status =
    validRows.length === 0 ? 'FAILED' : failedRows.length > 0 ? 'PARTIAL' : 'COMPLETED';

  await recordDataJob({
    tenantId: params.tenantId,
    uid: params.uid,
    direction: 'IMPORT',
    module: params.module,
    format: params.format,
    fileName: params.fileName,
    status,
    totalRows: params.validatedRows.length,
    validRows: validRows.length,
    failedRows: failedRows.length,
  });

  return { validCount: validRows.length, failedCount: failedRows.length, failedRows };
}

export function triggerBrowserDownload(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function buildExcelRows(rows: Record<string, unknown>[], columns: string[]): ExcelRow[] {
  const headerRow: ExcelRow = columns.map((col) => ({
    value: col,
    fontWeight: 'bold' as const,
  }));
  const dataRows: ExcelRow[] = rows.map((row) =>
    columns.map((col) => {
      const val = row[col];
      if (typeof val === 'number') return { value: val, type: Number };
      if (typeof val === 'boolean') return { value: val, type: Boolean };
      return { value: String(val ?? ''), type: String };
    }),
  );
  return [headerRow, ...dataRows];
}

export function downloadTemplateFile(module: ImportModuleKey, format: 'CSV' | 'XLSX' | 'JSON') {
  const spec = MODULE_SCHEMAS[module];
  const rows = [spec.sampleRow];
  if (format === 'JSON') {
    const blob = new Blob([JSON.stringify(rows, null, 2)], { type: 'application/json' });
    triggerBrowserDownload(blob, `${module}_template.json`);
    return;
  }
  if (format === 'CSV') {
    const csv = Papa.unparse(rows);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    triggerBrowserDownload(blob, `${module}_template.csv`);
    return;
  }
  const cols = Object.keys(spec.sampleRow);
  void writeXlsxFile(buildExcelRows(rows, cols), { sheet: module }).toFile(`${module}_template.xlsx`);
}

export function exportDatasetFile(params: {
  fileNameBase: string;
  format: 'CSV' | 'XLSX' | 'JSON';
  rows: Record<string, unknown>[];
  selectedColumns: string[];
}) {
  const filteredRows = params.rows.map((row) => {
    const obj: Record<string, unknown> = {};
    params.selectedColumns.forEach((col) => {
      obj[col] = row[col] ?? '';
    });
    return obj;
  });

  if (params.format === 'JSON') {
    const blob = new Blob([JSON.stringify(filteredRows, null, 2)], { type: 'application/json' });
    triggerBrowserDownload(blob, `${params.fileNameBase}.json`);
    return;
  }
  if (params.format === 'CSV') {
    const csv = Papa.unparse(filteredRows);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    triggerBrowserDownload(blob, `${params.fileNameBase}.csv`);
    return;
  }
  void writeXlsxFile(buildExcelRows(filteredRows, params.selectedColumns), { sheet: 'Export' }).toFile(
    `${params.fileNameBase}.xlsx`,
  );
}

export function downloadFailedRowsCsv(failedRows: ValidatedRow[], fileName = 'failed_import_rows.csv') {
  const flat = failedRows.map((r) => ({
    rowNumber: r.rowIndex,
    errorReason: r.error || 'Validation error',
    ...r.mapped,
  }));
  const csv = Papa.unparse(flat);
  triggerBrowserDownload(new Blob([csv], { type: 'text/csv;charset=utf-8;' }), fileName);
}
