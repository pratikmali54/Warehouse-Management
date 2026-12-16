export type PlanId = 'starter' | 'growth' | 'enterprise';
export type TenantStatus = 'active' | 'trial' | 'suspended';
export type MemberRole = 'owner' | 'admin' | 'manager' | 'operator' | 'viewer';
export type MemberStatus = 'active' | 'invited' | 'suspended';

export type WarehouseType = 'own' | '3pl' | 'marketplace';
export type PickingStrategy = 'FIFO' | 'FEFO' | 'WAVE' | 'ZONE';
export type WarehouseStatus = 'active' | 'inactive' | 'maintenance';

export type ProductStatus = 'active' | 'draft' | 'archived';

export type LedgerMovementType =
  | 'RECEIPT'
  | 'ADJUSTMENT'
  | 'TRANSFER_OUT'
  | 'TRANSFER_IN'
  | 'RESERVE'
  | 'RELEASE'
  | 'DISPATCH'
  | 'RETURN_RESTOCK'
  | 'DAMAGE'
  | 'CYCLE_COUNT';

export type ChannelCode =
  | 'shopify'
  | 'amazon'
  | 'flipkart'
  | 'woocommerce'
  | 'ebay'
  | 'meesho'
  | 'custom_api'
  | 'manual';

export type OrderInternalStatus =
  | 'NEW'
  | 'VALIDATED'
  | 'ALLOCATED'
  | 'RESERVED'
  | 'PICKING'
  | 'PACKED'
  | 'PARTIALLY_FULFILLED'
  | 'DISPATCHED'
  | 'IN_TRANSIT'
  | 'DELIVERED'
  | 'CANCELLED'
  | 'ON_HOLD'
  | 'RETURN_REQUESTED'
  | 'RETURNED';

export type PaymentStatus = 'PAID' | 'COD' | 'PENDING' | 'REFUNDED';
export type FulfilmentMode = 'OWN' | '3PL' | 'MARKETPLACE';

export type PurchaseOrderStatus =
  | 'DRAFT'
  | 'PENDING_APPROVAL'
  | 'APPROVED'
  | 'PARTIALLY_RECEIVED'
  | 'FULLY_RECEIVED'
  | 'CANCELLED';

export type ShipmentStatus =
  | 'LABEL_CREATED'
  | 'DISPATCHED'
  | 'IN_TRANSIT'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'NDR'
  | 'RTO';

export type ChannelConnectionMode = 'oauth_api' | 'csv_fallback' | 'sandbox_adapter';
export type ChannelConnectionStatus = 'connected' | 'disconnected' | 'error' | 'pending_approval';

export type ReturnCondition = 'PENDING' | 'SELLABLE' | 'DAMAGED';
export type ReturnStatus =
  | 'REQUESTED'
  | 'PICKUP_SCHEDULED'
  | 'INSPECTED'
  | 'RESTOCKED'
  | 'DAMAGED_DISPOSED'
  | 'REFUNDED';

// Blueprint-synchronized volumetric bounds
export const FIELD_LIMITS = {
  ID_MAX: 128,
  NAME_MAX: 120,
  PRODUCT_NAME_MAX: 160,
  SKU_MAX: 64,
  NOTE_MAX: 300,
  CODE_MAX: 32,
  CITY_MAX: 80,
  REASON_MAX: 160,
  FILENAME_MAX: 200,
} as const;

export interface PlanConfig {
  id: PlanId;
  label: string;
  audience: string;
  monthlyPriceUsd: number;
  maxUsers: number;
  maxWarehouses: number;
  maxChannels: number;
  maxMonthlyOrders: number;
  apiRequestsPerMonth: number;
  storageGb: number;
}

export const PLAN_CATALOG: Record<PlanId, PlanConfig> = {
  starter: {
    id: 'starter',
    label: 'Starter',
    audience: 'For early-stage operations',
    monthlyPriceUsd: 79,
    maxUsers: 5,
    maxWarehouses: 2,
    maxChannels: 3,
    maxMonthlyOrders: 2500,
    apiRequestsPerMonth: 50000,
    storageGb: 10,
  },
  growth: {
    id: 'growth',
    label: 'Growth',
    audience: 'For multi-warehouse teams',
    monthlyPriceUsd: 249,
    maxUsers: 25,
    maxWarehouses: 8,
    maxChannels: 10,
    maxMonthlyOrders: 25000,
    apiRequestsPerMonth: 500000,
    storageGb: 100,
  },
  enterprise: {
    id: 'enterprise',
    label: 'Enterprise',
    audience: 'For high-volume 3PL & omnichannel',
    monthlyPriceUsd: 699,
    maxUsers: 200,
    maxWarehouses: 50,
    maxChannels: 50,
    maxMonthlyOrders: 500000,
    apiRequestsPerMonth: 5000000,
    storageGb: 1000,
  },
};

export interface UserWorkspaceRef {
  id: string;
  uid: string;
  tenantId: string;
  tenantName: string;
  role: MemberRole;
  planId: PlanId;
  createdAt?: unknown;
}

export interface Tenant {
  id: string;
  name: string;
  slug: string;
  ownerUid: string;
  planId: PlanId;
  status: TenantStatus;
  currency: string;
  timezone: string;
  maxUsers: number;
  maxWarehouses: number;
  maxChannels: number;
  maxMonthlyOrders: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TenantMember {
  id: string;
  tenantId: string;
  uid: string;
  email: string;
  displayName: string;
  role: MemberRole;
  status: MemberStatus;
  warehouseIds?: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Warehouse {
  id: string;
  tenantId: string;
  code: string;
  name: string;
  type: WarehouseType;
  branch?: string;
  city: string;
  country: string;
  capacityUnits: number;
  zonesCount?: number;
  binsCount?: number;
  pickingStrategy: PickingStrategy;
  status: WarehouseStatus;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Product {
  id: string;
  tenantId: string;
  sku: string;
  barcode?: string;
  name: string;
  category: string;
  brand?: string;
  unit: string;
  hsnCode?: string;
  gstRate?: number;
  costPrice: number;
  sellingPrice: number;
  weightKg?: number;
  reorderPoint: number;
  trackBatches?: boolean;
  status: ProductStatus;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface InventoryBalance {
  id: string;
  tenantId: string;
  productId: string;
  sku: string;
  productName: string;
  warehouseId: string;
  warehouseName: string;
  binLocation?: string;
  onHand: number;
  reserved: number;
  hold: number;
  safetyStock: number;
  damaged: number;
  incoming: number;
  inTransit: number;
  batchCode?: string;
  expiryDate?: string;
  updatedAt?: unknown;
}

export interface StockLedgerEntry {
  id: string;
  tenantId: string;
  productId: string;
  sku: string;
  warehouseId: string;
  movementType: LedgerMovementType;
  quantityDelta: number;
  balanceAfter: number;
  referenceType: string;
  referenceId: string;
  note?: string;
  actorUid: string;
  createdAt?: unknown;
}

export interface OrderLineItem {
  productId: string;
  sku: string;
  productName: string;
  quantity: number;
  dispatchedQty: number;
  unitPrice: number;
}

export interface SalesOrder {
  id: string;
  tenantId: string;
  orderNumber: string;
  externalOrderId: string;
  channelCode: ChannelCode;
  externalStatus: string;
  internalStatus: OrderInternalStatus;
  paymentStatus: PaymentStatus;
  warehouseId?: string;
  fulfilmentMode: FulfilmentMode;
  customerName: string;
  destinationCity: string;
  totalAmount: number;
  itemsCount: number;
  dispatchedUnits: number;
  totalUnits: number;
  lineItems: OrderLineItem[];
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PurchaseOrderLineItem {
  productId: string;
  sku: string;
  productName: string;
  orderedQty: number;
  receivedQty: number;
  unitCost: number;
}

export interface PurchaseOrder {
  id: string;
  tenantId: string;
  poNumber: string;
  supplierName: string;
  warehouseId: string;
  status: PurchaseOrderStatus;
  totalAmount: number;
  orderedUnits: number;
  receivedUnits: number;
  lineItems: PurchaseOrderLineItem[];
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Shipment {
  id: string;
  tenantId: string;
  orderId: string;
  orderNumber: string;
  warehouseId: string;
  courier: string;
  trackingNumber: string;
  fulfilmentType: FulfilmentMode;
  status: ShipmentStatus;
  weightKg: number;
  shippingCost: number;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ChannelConnection {
  id: string;
  tenantId: string;
  channelCode: Exclude<ChannelCode, 'manual'>;
  storeName: string;
  mode: ChannelConnectionMode;
  status: ChannelConnectionStatus;
  autoSyncOrders: boolean;
  autoPushInventory: boolean;
  mappedSkusCount: number;
  lastSyncStatus?: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ReturnRequest {
  id: string;
  tenantId: string;
  rmaNumber: string;
  orderId: string;
  orderNumber: string;
  sku: string;
  productId: string;
  warehouseId: string;
  quantity: number;
  reason: string;
  condition: ReturnCondition;
  status: ReturnStatus;
  refundAmount: number;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DataOperationJob {
  id: string;
  tenantId: string;
  direction: 'IMPORT' | 'EXPORT';
  module: string;
  format: 'CSV' | 'XLSX' | 'JSON';
  fileName: string;
  status: 'COMPLETED' | 'PARTIAL' | 'FAILED';
  totalRows: number;
  validRows: number;
  failedRows: number;
  actorUid: string;
  createdAt?: unknown;
}

export interface AuditLog {
  id: string;
  tenantId: string;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  actorUid: string;
  actorEmail: string;
  createdAt?: unknown;
}

export type NavSectionKey =
  | 'overview'
  | 'inventory'
  | 'warehouses'
  | 'orders'
  | 'procurement'
  | 'logistics'
  | 'channels'
  | 'returns'
  | 'data-management'
  | 'analytics'
  | 'administration'
  | 'handheld';

export interface ToastItem {
  id: string;
  variant: 'success' | 'warning' | 'danger' | 'info';
  title: string;
  message: string;
}

export function computeAvailableStock(b: Pick<InventoryBalance, 'onHand' | 'reserved' | 'hold' | 'safetyStock'>): number {
  return Math.max(0, b.onHand - b.reserved - b.hold - b.safetyStock);
}
