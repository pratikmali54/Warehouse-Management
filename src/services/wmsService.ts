import { apiRequest } from '../lib/api.ts';
import type {
  AuditLog,
  ChannelCode,
  ChannelConnection,
  ChannelConnectionMode,
  DataOperationJob,
  FulfilmentMode,
  InventoryBalance,
  LedgerMovementType,
  MemberRole,
  OrderInternalStatus,
  OrderLineItem,
  PaymentStatus,
  PickingStrategy,
  PlanId,
  Product,
  PurchaseOrder,
  PurchaseOrderLineItem,
  ReturnCondition,
  ReturnRequest,
  SalesOrder,
  Shipment,
  ShipmentStatus,
  StockLedgerEntry,
  Tenant,
  TenantMember,
  UserWorkspaceRef,
  Warehouse,
  WarehouseType,
} from '../types/domain.ts';

export async function listUserWorkspaces(_uid?: string): Promise<UserWorkspaceRef[]> {
  const res = await apiRequest<{ workspaces: UserWorkspaceRef[] }>('/api/workspaces');
  return res.workspaces;
}

export async function createTenantWorkspace(params: {
  uid: string;
  email: string;
  displayName: string;
  orgName: string;
  planId: PlanId;
  currency: string;
  timezone: string;
}): Promise<string> {
  const res = await apiRequest<{ tenantId: string }>('/api/workspaces', {
    method: 'POST',
    body: JSON.stringify({
      orgName: params.orgName,
      planId: params.planId,
      currency: params.currency,
      timezone: params.timezone,
    }),
  });
  return res.tenantId;
}

export async function seedSampleOperationsData(params: {
  tenantId: string;
  uid: string;
  email: string;
}) {
  await apiRequest<{ ok: boolean }>(`/api/tenants/${encodeURIComponent(params.tenantId)}/seed`, {
    method: 'POST',
  });
}

export async function fetchTenantBundle(tenantId: string) {
  return apiRequest<{
    tenant: Tenant | null;
    members: TenantMember[];
    warehouses: Warehouse[];
    products: Product[];
    inventory: InventoryBalance[];
    ledger: StockLedgerEntry[];
    orders: SalesOrder[];
    purchaseOrders: PurchaseOrder[];
    shipments: Shipment[];
    channels: ChannelConnection[];
    returns: ReturnRequest[];
    dataJobs: DataOperationJob[];
    auditLogs: AuditLog[];
  }>(`/api/tenants/${encodeURIComponent(tenantId)}/bundle`);
}

export async function createWarehouseRecord(params: {
  tenant: Tenant;
  currentCount: number;
  uid: string;
  email: string;
  code: string;
  name: string;
  type: WarehouseType;
  branch?: string;
  city: string;
  country: string;
  capacityUnits: number;
  pickingStrategy: PickingStrategy;
}) {
  await apiRequest<{ ok: boolean }>(`/api/tenants/${encodeURIComponent(params.tenant.id)}/warehouses`, {
    method: 'POST',
    body: JSON.stringify({
      code: params.code,
      name: params.name,
      type: params.type,
      branch: params.branch,
      city: params.city,
      country: params.country,
      capacityUnits: params.capacityUnits,
      pickingStrategy: params.pickingStrategy,
    }),
  });
}

export async function createProductWithOpeningStock(params: {
  tenantId: string;
  uid: string;
  email: string;
  sku: string;
  barcode?: string;
  name: string;
  category: string;
  brand?: string;
  unit: string;
  costPrice: number;
  sellingPrice: number;
  reorderPoint: number;
  warehouse?: Warehouse;
  openingStock?: number;
  binLocation?: string;
}) {
  await apiRequest<{ ok: boolean }>(`/api/tenants/${encodeURIComponent(params.tenantId)}/products`, {
    method: 'POST',
    body: JSON.stringify({
      sku: params.sku,
      barcode: params.barcode,
      name: params.name,
      category: params.category,
      brand: params.brand,
      unit: params.unit,
      costPrice: params.costPrice,
      sellingPrice: params.sellingPrice,
      reorderPoint: params.reorderPoint,
      warehouseId: params.warehouse?.id,
      openingStock: params.openingStock,
      binLocation: params.binLocation,
    }),
  });
}

export async function adjustInventoryAtomic(params: {
  tenantId: string;
  uid: string;
  email: string;
  product: Product;
  warehouse: Warehouse;
  movementType: LedgerMovementType;
  delta: number;
  note: string;
  binLocation?: string;
}) {
  await apiRequest<{ ok: boolean }>(`/api/tenants/${encodeURIComponent(params.tenantId)}/inventory/adjust`, {
    method: 'POST',
    body: JSON.stringify({
      productId: params.product.id,
      warehouseId: params.warehouse.id,
      movementType: params.movementType,
      delta: params.delta,
      note: params.note,
      binLocation: params.binLocation,
    }),
  });
}

export async function transferStockAtomic(params: {
  tenantId: string;
  uid: string;
  email: string;
  product: Product;
  fromWarehouse: Warehouse;
  toWarehouse: Warehouse;
  quantity: number;
  immediateReceive: boolean;
}) {
  await apiRequest<{ ok: boolean }>(`/api/tenants/${encodeURIComponent(params.tenantId)}/inventory/transfer`, {
    method: 'POST',
    body: JSON.stringify({
      productId: params.product.id,
      fromWarehouseId: params.fromWarehouse.id,
      toWarehouseId: params.toWarehouse.id,
      quantity: params.quantity,
      immediateReceive: params.immediateReceive,
    }),
  });
}

export async function receiveInTransitStockAtomic(params: {
  tenantId: string;
  uid: string;
  email: string;
  balance: InventoryBalance;
}) {
  if (params.balance.inTransit <= 0) return;
  await apiRequest<{ ok: boolean }>(
    `/api/tenants/${encodeURIComponent(params.tenantId)}/inventory/${encodeURIComponent(params.balance.id)}/receive-in-transit`,
    { method: 'POST' },
  );
}

export async function createOrImportOrderAtomic(params: {
  tenantId: string;
  uid: string;
  email: string;
  externalOrderId: string;
  channelCode: ChannelCode;
  customerName: string;
  destinationCity: string;
  paymentStatus: PaymentStatus;
  fulfilmentMode: FulfilmentMode;
  lineItems: OrderLineItem[];
  existingOrders: SalesOrder[];
}) {
  const res = await apiRequest<{ orderNumber: string }>(
    `/api/tenants/${encodeURIComponent(params.tenantId)}/orders`,
    {
      method: 'POST',
      body: JSON.stringify({
        externalOrderId: params.externalOrderId,
        channelCode: params.channelCode,
        customerName: params.customerName,
        destinationCity: params.destinationCity,
        paymentStatus: params.paymentStatus,
        fulfilmentMode: params.fulfilmentMode,
        lineItems: params.lineItems,
      }),
    },
  );
  return res.orderNumber;
}

export async function allocateAndReserveOrderAtomic(params: {
  tenantId: string;
  uid: string;
  email: string;
  order: SalesOrder;
  warehouse: Warehouse;
}) {
  await apiRequest<{ ok: boolean }>(
    `/api/tenants/${encodeURIComponent(params.tenantId)}/orders/${encodeURIComponent(params.order.id)}/reserve`,
    {
      method: 'POST',
      body: JSON.stringify({ warehouseId: params.warehouse.id }),
    },
  );
}

export async function advanceOrderFulfilmentStage(params: {
  tenantId: string;
  uid: string;
  email: string;
  order: SalesOrder;
  nextStatus: OrderInternalStatus;
}) {
  await apiRequest<{ ok: boolean }>(
    `/api/tenants/${encodeURIComponent(params.tenantId)}/orders/${encodeURIComponent(params.order.id)}/stage`,
    {
      method: 'PATCH',
      body: JSON.stringify({ nextStatus: params.nextStatus }),
    },
  );
}

export async function dispatchOrderAtomic(params: {
  tenantId: string;
  uid: string;
  email: string;
  order: SalesOrder;
  dispatchUnitsNow: number;
  courier: string;
  trackingNumber: string;
  shippingCost: number;
}) {
  await apiRequest<{ ok: boolean }>(
    `/api/tenants/${encodeURIComponent(params.tenantId)}/orders/${encodeURIComponent(params.order.id)}/dispatch`,
    {
      method: 'POST',
      body: JSON.stringify({
        dispatchUnitsNow: params.dispatchUnitsNow,
        courier: params.courier,
        trackingNumber: params.trackingNumber,
        shippingCost: params.shippingCost,
      }),
    },
  );
}

export async function cancelOrderAtomic(params: {
  tenantId: string;
  uid: string;
  email: string;
  order: SalesOrder;
}) {
  await apiRequest<{ ok: boolean }>(
    `/api/tenants/${encodeURIComponent(params.tenantId)}/orders/${encodeURIComponent(params.order.id)}/cancel`,
    { method: 'POST' },
  );
}

export async function createPurchaseOrderRecord(params: {
  tenantId: string;
  uid: string;
  email: string;
  supplierName: string;
  warehouseId: string;
  lineItems: PurchaseOrderLineItem[];
}) {
  await apiRequest<{ ok: boolean }>(`/api/tenants/${encodeURIComponent(params.tenantId)}/purchase-orders`, {
    method: 'POST',
    body: JSON.stringify({
      supplierName: params.supplierName,
      warehouseId: params.warehouseId,
      lineItems: params.lineItems,
    }),
  });
}

export async function receivePurchaseOrderAtomic(params: {
  tenantId: string;
  uid: string;
  email: string;
  po: PurchaseOrder;
  warehouse: Warehouse;
  receiveQtyNow: number;
}) {
  await apiRequest<{ ok: boolean }>(
    `/api/tenants/${encodeURIComponent(params.tenantId)}/purchase-orders/${encodeURIComponent(params.po.id)}/receive`,
    {
      method: 'POST',
      body: JSON.stringify({ receiveQtyNow: params.receiveQtyNow }),
    },
  );
}

export async function updateShipmentStatusRecord(params: {
  tenantId: string;
  uid: string;
  email: string;
  shipment: Shipment;
  status: ShipmentStatus;
}) {
  await apiRequest<{ ok: boolean }>(
    `/api/tenants/${encodeURIComponent(params.tenantId)}/shipments/${encodeURIComponent(params.shipment.id)}/status`,
    {
      method: 'PATCH',
      body: JSON.stringify({ status: params.status }),
    },
  );
}

export async function connectChannelRecord(params: {
  tenant: Tenant;
  currentCount: number;
  uid: string;
  email: string;
  channelCode: ChannelConnection['channelCode'];
  storeName: string;
  mode: ChannelConnectionMode;
}) {
  await apiRequest<{ ok: boolean }>(`/api/tenants/${encodeURIComponent(params.tenant.id)}/channels`, {
    method: 'POST',
    body: JSON.stringify({
      channelCode: params.channelCode,
      storeName: params.storeName,
      mode: params.mode,
    }),
  });
}

export async function triggerChannelSyncRecord(params: {
  tenantId: string;
  uid: string;
  email: string;
  channel: ChannelConnection;
  mappedCount: number;
}) {
  await apiRequest<{ ok: boolean }>(
    `/api/tenants/${encodeURIComponent(params.tenantId)}/channels/${encodeURIComponent(params.channel.id)}/sync`,
    {
      method: 'POST',
      body: JSON.stringify({ mappedCount: params.mappedCount }),
    },
  );
}

export async function processReturnDispositionAtomic(params: {
  tenantId: string;
  uid: string;
  email: string;
  rma: ReturnRequest;
  condition: Exclude<ReturnCondition, 'PENDING'>;
  warehouseName: string;
}) {
  await apiRequest<{ ok: boolean }>(
    `/api/tenants/${encodeURIComponent(params.tenantId)}/returns/${encodeURIComponent(params.rma.id)}/disposition`,
    {
      method: 'POST',
      body: JSON.stringify({
        condition: params.condition,
        warehouseName: params.warehouseName,
      }),
    },
  );
}

export async function recordDataJob(params: {
  tenantId: string;
  uid: string;
  direction: 'IMPORT' | 'EXPORT';
  module: string;
  format: 'CSV' | 'XLSX' | 'JSON';
  fileName: string;
  status: 'COMPLETED' | 'PARTIAL' | 'FAILED';
  totalRows: number;
  validRows: number;
  failedRows: number;
}) {
  await apiRequest<{ ok: boolean }>(`/api/tenants/${encodeURIComponent(params.tenantId)}/data-jobs`, {
    method: 'POST',
    body: JSON.stringify({
      direction: params.direction,
      module: params.module,
      format: params.format,
      fileName: params.fileName,
      status: params.status,
      totalRows: params.totalRows,
      validRows: params.validRows,
      failedRows: params.failedRows,
    }),
  });
}

export async function updateTenantPlan(params: {
  tenantId: string;
  uid: string;
  email: string;
  planId: PlanId;
}) {
  await apiRequest<{ ok: boolean }>(`/api/tenants/${encodeURIComponent(params.tenantId)}/plan`, {
    method: 'PATCH',
    body: JSON.stringify({ planId: params.planId }),
  });
}

export async function updateMemberRoleRecord(params: {
  tenantId: string;
  actorUid: string;
  actorEmail: string;
  member: TenantMember;
  role: MemberRole;
}) {
  await apiRequest<{ ok: boolean }>(
    `/api/tenants/${encodeURIComponent(params.tenantId)}/members/${encodeURIComponent(params.member.id)}/role`,
    {
      method: 'PATCH',
      body: JSON.stringify({ role: params.role }),
    },
  );
}

export async function listAllTenantsSuperAdmin(): Promise<Tenant[]> {
  const res = await apiRequest<{ tenants: Tenant[] }>('/api/admin/tenants');
  return res.tenants;
}
