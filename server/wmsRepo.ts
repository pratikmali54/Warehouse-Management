import type { PoolConnection, RowDataPacket } from 'mysql2/promise';
import { getPool, parseJsonValue, withTransaction } from './db.ts';
import { generateId, generateSlug, sanitizeId } from '../src/lib/format.ts';
import {
  computeAvailableStock,
  PLAN_CATALOG,
  type AuditLog,
  type ChannelCode,
  type ChannelConnection,
  type ChannelConnectionMode,
  type DataOperationJob,
  type FulfilmentMode,
  type InventoryBalance,
  type LedgerMovementType,
  type MemberRole,
  type OrderInternalStatus,
  type OrderLineItem,
  type PaymentStatus,
  type PickingStrategy,
  type PlanId,
  type Product,
  type PurchaseOrder,
  type PurchaseOrderLineItem,
  type ReturnCondition,
  type ReturnRequest,
  type SalesOrder,
  type Shipment,
  type ShipmentStatus,
  type StockLedgerEntry,
  type Tenant,
  type TenantMember,
  type UserWorkspaceRef,
  type Warehouse,
  type WarehouseType,
} from '../src/types/domain.ts';

function httpError(message: string, status = 400): Error {
  const err = new Error(message) as Error & { status?: number };
  err.status = status;
  return err;
}

function isoDate(val: unknown): string | undefined {
  if (!val) return undefined;
  if (val instanceof Date) return val.toISOString();
  return String(val);
}

function mapTenant(r: RowDataPacket): Tenant {
  return {
    id: String(r.id),
    name: String(r.name),
    slug: String(r.slug),
    ownerUid: String(r.owner_uid),
    planId: r.plan_id as PlanId,
    status: r.status as Tenant['status'],
    currency: String(r.currency),
    timezone: String(r.timezone),
    maxUsers: Number(r.max_users),
    maxWarehouses: Number(r.max_warehouses),
    maxChannels: Number(r.max_channels),
    maxMonthlyOrders: Number(r.max_monthly_orders),
    createdAt: isoDate(r.created_at),
    updatedAt: isoDate(r.updated_at),
  };
}

function mapMember(r: RowDataPacket): TenantMember {
  return {
    id: String(r.id),
    tenantId: String(r.tenant_id),
    uid: String(r.uid),
    email: String(r.email),
    displayName: String(r.display_name),
    role: r.role as MemberRole,
    status: r.status as TenantMember['status'],
    warehouseIds: parseJsonValue<string[]>(r.warehouse_ids, []),
    createdAt: isoDate(r.created_at),
    updatedAt: isoDate(r.updated_at),
  };
}

function mapWarehouse(r: RowDataPacket): Warehouse {
  return {
    id: String(r.id),
    tenantId: String(r.tenant_id),
    code: String(r.code),
    name: String(r.name),
    type: r.type as WarehouseType,
    branch: r.branch ? String(r.branch) : undefined,
    city: String(r.city),
    country: String(r.country),
    capacityUnits: Number(r.capacity_units),
    zonesCount: r.zones_count !== null ? Number(r.zones_count) : undefined,
    binsCount: r.bins_count !== null ? Number(r.bins_count) : undefined,
    pickingStrategy: r.picking_strategy as PickingStrategy,
    status: r.status as Warehouse['status'],
    createdBy: String(r.created_by),
    createdAt: isoDate(r.created_at),
    updatedAt: isoDate(r.updated_at),
  };
}

function mapProduct(r: RowDataPacket): Product {
  return {
    id: String(r.id),
    tenantId: String(r.tenant_id),
    sku: String(r.sku),
    barcode: r.barcode ? String(r.barcode) : undefined,
    name: String(r.name),
    category: String(r.category),
    brand: r.brand ? String(r.brand) : undefined,
    unit: String(r.unit),
    hsnCode: r.hsn_code ? String(r.hsn_code) : undefined,
    gstRate: r.gst_rate !== null ? Number(r.gst_rate) : undefined,
    costPrice: Number(r.cost_price),
    sellingPrice: Number(r.selling_price),
    weightKg: r.weight_kg !== null ? Number(r.weight_kg) : undefined,
    reorderPoint: Number(r.reorder_point),
    trackBatches: Boolean(r.track_batches),
    status: r.status as Product['status'],
    createdBy: String(r.created_by),
    createdAt: isoDate(r.created_at),
    updatedAt: isoDate(r.updated_at),
  };
}

function mapBalance(r: RowDataPacket): InventoryBalance {
  return {
    id: String(r.id),
    tenantId: String(r.tenant_id),
    productId: String(r.product_id),
    sku: String(r.sku),
    productName: String(r.product_name),
    warehouseId: String(r.warehouse_id),
    warehouseName: String(r.warehouse_name),
    binLocation: r.bin_location ? String(r.bin_location) : undefined,
    onHand: Number(r.on_hand),
    reserved: Number(r.reserved),
    hold: Number(r.hold),
    safetyStock: Number(r.safety_stock),
    damaged: Number(r.damaged),
    incoming: Number(r.incoming),
    inTransit: Number(r.in_transit),
    batchCode: r.batch_code ? String(r.batch_code) : undefined,
    expiryDate: r.expiry_date ? String(r.expiry_date) : undefined,
    updatedAt: isoDate(r.updated_at),
  };
}

function mapLedger(r: RowDataPacket): StockLedgerEntry {
  return {
    id: String(r.id),
    tenantId: String(r.tenant_id),
    productId: String(r.product_id),
    sku: String(r.sku),
    warehouseId: String(r.warehouse_id),
    movementType: r.movement_type as LedgerMovementType,
    quantityDelta: Number(r.quantity_delta),
    balanceAfter: Number(r.balance_after),
    referenceType: String(r.reference_type),
    referenceId: String(r.reference_id),
    note: r.note ? String(r.note) : undefined,
    actorUid: String(r.actor_uid),
    createdAt: isoDate(r.created_at),
  };
}

function mapOrder(r: RowDataPacket): SalesOrder {
  return {
    id: String(r.id),
    tenantId: String(r.tenant_id),
    orderNumber: String(r.order_number),
    externalOrderId: String(r.external_order_id),
    channelCode: r.channel_code as ChannelCode,
    externalStatus: String(r.external_status),
    internalStatus: r.internal_status as OrderInternalStatus,
    paymentStatus: r.payment_status as PaymentStatus,
    warehouseId: r.warehouse_id ? String(r.warehouse_id) : undefined,
    fulfilmentMode: r.fulfilment_mode as FulfilmentMode,
    customerName: String(r.customer_name),
    destinationCity: String(r.destination_city),
    totalAmount: Number(r.total_amount),
    itemsCount: Number(r.items_count),
    dispatchedUnits: Number(r.dispatched_units),
    totalUnits: Number(r.total_units),
    lineItems: parseJsonValue<OrderLineItem[]>(r.line_items, []),
    createdBy: String(r.created_by),
    createdAt: isoDate(r.created_at),
    updatedAt: isoDate(r.updated_at),
  };
}

function mapPurchaseOrder(r: RowDataPacket): PurchaseOrder {
  return {
    id: String(r.id),
    tenantId: String(r.tenant_id),
    poNumber: String(r.po_number),
    supplierName: String(r.supplier_name),
    warehouseId: String(r.warehouse_id),
    status: r.status as PurchaseOrder['status'],
    totalAmount: Number(r.total_amount),
    orderedUnits: Number(r.ordered_units),
    receivedUnits: Number(r.received_units),
    lineItems: parseJsonValue<PurchaseOrderLineItem[]>(r.line_items, []),
    createdBy: String(r.created_by),
    createdAt: isoDate(r.created_at),
    updatedAt: isoDate(r.updated_at),
  };
}

function mapShipment(r: RowDataPacket): Shipment {
  return {
    id: String(r.id),
    tenantId: String(r.tenant_id),
    orderId: String(r.order_id),
    orderNumber: String(r.order_number),
    warehouseId: String(r.warehouse_id),
    courier: String(r.courier),
    trackingNumber: String(r.tracking_number),
    fulfilmentType: r.fulfilment_type as FulfilmentMode,
    status: r.status as ShipmentStatus,
    weightKg: Number(r.weight_kg),
    shippingCost: Number(r.shipping_cost),
    createdBy: String(r.created_by),
    createdAt: isoDate(r.created_at),
    updatedAt: isoDate(r.updated_at),
  };
}

function mapChannel(r: RowDataPacket): ChannelConnection {
  return {
    id: String(r.id),
    tenantId: String(r.tenant_id),
    channelCode: r.channel_code as ChannelConnection['channelCode'],
    storeName: String(r.store_name),
    mode: r.mode as ChannelConnectionMode,
    status: r.status as ChannelConnection['status'],
    autoSyncOrders: Boolean(r.auto_sync_orders),
    autoPushInventory: Boolean(r.auto_push_inventory),
    mappedSkusCount: Number(r.mapped_skus_count),
    lastSyncStatus: r.last_sync_status ? String(r.last_sync_status) : undefined,
    createdBy: String(r.created_by),
    createdAt: isoDate(r.created_at),
    updatedAt: isoDate(r.updated_at),
  };
}

function mapReturn(r: RowDataPacket): ReturnRequest {
  return {
    id: String(r.id),
    tenantId: String(r.tenant_id),
    rmaNumber: String(r.rma_number),
    orderId: String(r.order_id),
    orderNumber: String(r.order_number),
    sku: String(r.sku),
    productId: String(r.product_id),
    warehouseId: String(r.warehouse_id),
    quantity: Number(r.quantity),
    reason: String(r.reason),
    condition: r.condition_state as ReturnCondition,
    status: r.status as ReturnRequest['status'],
    refundAmount: Number(r.refund_amount),
    createdBy: String(r.created_by),
    createdAt: isoDate(r.created_at),
    updatedAt: isoDate(r.updated_at),
  };
}

function mapDataJob(r: RowDataPacket): DataOperationJob {
  return {
    id: String(r.id),
    tenantId: String(r.tenant_id),
    direction: r.direction as DataOperationJob['direction'],
    module: String(r.module),
    format: r.format as DataOperationJob['format'],
    fileName: String(r.file_name),
    status: r.status as DataOperationJob['status'],
    totalRows: Number(r.total_rows),
    validRows: Number(r.valid_rows),
    failedRows: Number(r.failed_rows),
    actorUid: String(r.actor_uid),
    createdAt: isoDate(r.created_at),
  };
}

function mapAuditLog(r: RowDataPacket): AuditLog {
  return {
    id: String(r.id),
    tenantId: String(r.tenant_id),
    action: String(r.action),
    entityType: String(r.entity_type),
    entityId: String(r.entity_id),
    summary: String(r.summary),
    actorUid: String(r.actor_uid),
    actorEmail: String(r.actor_email),
    createdAt: isoDate(r.created_at),
  };
}

async function writeAuditLog(
  conn: PoolConnection,
  params: {
    tenantId: string;
    action: string;
    entityType: string;
    entityId: string;
    summary: string;
    actorUid: string;
    actorEmail: string;
  },
) {
  await conn.execute(
    `INSERT INTO audit_logs (id, tenant_id, action, entity_type, entity_id, summary, actor_uid, actor_email)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      generateId('aud'),
      params.tenantId,
      params.action.slice(0, 80),
      params.entityType.slice(0, 64),
      params.entityId.slice(0, 128),
      params.summary.slice(0, 300),
      params.actorUid,
      params.actorEmail.slice(0, 200),
    ],
  );
}

async function writeLedgerEntry(
  conn: PoolConnection,
  params: {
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
  },
) {
  await conn.execute(
    `INSERT INTO inventory_ledger
       (id, tenant_id, product_id, sku, warehouse_id, movement_type, quantity_delta, balance_after, reference_type, reference_id, note, actor_uid)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      generateId('led'),
      params.tenantId,
      params.productId,
      params.sku.slice(0, 64),
      params.warehouseId,
      params.movementType,
      params.quantityDelta,
      Math.max(0, params.balanceAfter),
      params.referenceType.slice(0, 48),
      params.referenceId.slice(0, 128),
      params.note ? params.note.slice(0, 300) : null,
      params.actorUid,
    ],
  );
}

export async function listUserWorkspacesSql(uid: string): Promise<UserWorkspaceRef[]> {
  const [rows] = await getPool().execute<RowDataPacket[]>(
    `SELECT t.id AS tenant_id, t.name AS tenant_name, t.plan_id, m.uid, m.role, m.created_at
     FROM tenant_members m
     INNER JOIN tenants t ON t.id = m.tenant_id
     WHERE m.uid = ? AND m.status = 'active'
     ORDER BY m.created_at ASC
     LIMIT 25`,
    [uid],
  );
  return rows.map((r) => ({
    id: String(r.tenant_id),
    uid: String(r.uid),
    tenantId: String(r.tenant_id),
    tenantName: String(r.tenant_name),
    role: r.role as MemberRole,
    planId: r.plan_id as PlanId,
    createdAt: isoDate(r.created_at),
  }));
}

export async function createTenantWorkspaceSql(params: {
  uid: string;
  email: string;
  displayName: string;
  orgName: string;
  planId: PlanId;
  currency: string;
  timezone: string;
}): Promise<string> {
  const cleanOrgName = params.orgName.trim();
  if (cleanOrgName.length < 2) {
    throw httpError('Organization name must be at least 2 characters.');
  }
  const tenantId = generateId('ten');
  const plan = PLAN_CATALOG[params.planId];
  if (!plan) throw httpError('Invalid plan selected.');

  await withTransaction(async (conn) => {
    await conn.execute(
      `INSERT INTO tenants
         (id, name, slug, owner_uid, plan_id, status, currency, timezone, max_users, max_warehouses, max_channels, max_monthly_orders)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        tenantId,
        cleanOrgName.slice(0, 120),
        generateSlug(cleanOrgName),
        params.uid,
        params.planId,
        params.planId === 'starter' ? 'trial' : 'active',
        params.currency.slice(0, 6),
        params.timezone.slice(0, 64),
        plan.maxUsers,
        plan.maxWarehouses,
        plan.maxChannels,
        plan.maxMonthlyOrders,
      ],
    );

    const memberId = sanitizeId(`${tenantId}__${params.uid}`);
    await conn.execute(
      `INSERT INTO tenant_members (id, tenant_id, uid, email, display_name, role, status, warehouse_ids)
       VALUES (?, ?, ?, ?, ?, 'owner', 'active', ?)`,
      [
        memberId,
        tenantId,
        params.uid,
        params.email.slice(0, 200),
        (params.displayName || params.email).slice(0, 120),
        JSON.stringify([]),
      ],
    );

    await conn.execute('UPDATE users SET active_tenant_id = ? WHERE uid = ?', [tenantId, params.uid]);

    await writeAuditLog(conn, {
      tenantId,
      action: 'TENANT_CREATED',
      entityType: 'tenant',
      entityId: tenantId,
      summary: `Workspace ${cleanOrgName} provisioned on ${plan.label} plan`,
      actorUid: params.uid,
      actorEmail: params.email,
    });
  });

  return tenantId;
}

export async function seedSampleOperationsDataSql(params: {
  tenantId: string;
  uid: string;
  email: string;
}) {
  const { tenantId, uid, email } = params;
  await withTransaction(async (conn) => {
    const wh1 = 'wh_mum_central';
    const wh2 = 'wh_blr_south';
    const wh3 = 'wh_3pl_delhivery';

    const warehouses = [
      [wh1, tenantId, 'MUM-01', 'Mumbai Central Fulfilment Hub', 'own', 'West India HQ', 'Mumbai', 'India', 45000, 6, 320, 'WAVE', 'active', uid],
      [wh2, tenantId, 'BLR-02', 'Bengaluru Tech Park Spoke', 'own', 'South Operations', 'Bengaluru', 'India', 24000, 4, 160, 'FIFO', 'active', uid],
      [wh3, tenantId, '3PL-DEL', 'Delhivery National 3PL Node', '3pl', 'North 3PL Partner', 'Gurugram', 'India', 30000, 3, 140, 'FEFO', 'active', uid],
    ];
    for (const w of warehouses) {
      await conn.execute(
        `INSERT IGNORE INTO warehouses
           (id, tenant_id, code, name, type, branch, city, country, capacity_units, zones_count, bins_count, picking_strategy, status, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        w,
      );
    }

    const products = [
      ['prod_anc_headphone', tenantId, 'AUD-ANC-901', '8901234560011', 'Acoustic Studio ANC Headphones', 'Audio Hardware', 'Kestrel Audio', 'PCS', '85183000', 18, 68, 149, 0.42, 35, true, 'active', uid],
      ['prod_usbc_dock', tenantId, 'CON-TB4-210', '8901234560028', 'Thunderbolt 4 Pro Workstation Dock', 'Connectivity', 'Meridian Gear', 'PCS', '84718000', 18, 112, 229, 0.65, 20, false, 'active', uid],
      ['prod_mech_kbd', tenantId, 'INP-KBD-75A', '8901234560035', 'Low-Profile Aluminum Mechanical Keyboard', 'Peripherals', 'Meridian Gear', 'PCS', '84716029', 18, 54, 119, 0.85, 25, false, 'active', uid],
      ['prod_gan_charger', tenantId, 'PWR-GAN-140', '8901234560042', '140W GaN Dual-Port Power Adapter', 'Power & Charging', 'VoltCore', 'PCS', '85044090', 18, 29, 69, 0.28, 50, true, 'active', uid],
      ['prod_stand_alu', tenantId, 'ERG-STD-440', '8901234560059', 'Machined Alloy Laptop Riser', 'Ergonomics', 'Meridian Gear', 'PCS', '76169990', 18, 24, 59, 1.15, 30, false, 'active', uid],
    ];
    for (const p of products) {
      await conn.execute(
        `INSERT IGNORE INTO products
           (id, tenant_id, sku, barcode, name, category, brand, unit, hsn_code, gst_rate, cost_price, selling_price, weight_kg, reorder_point, track_batches, status, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        p,
      );
    }

    const balances = [
      [`${wh1}__prod_anc_headphone`, tenantId, 'prod_anc_headphone', 'AUD-ANC-901', 'Acoustic Studio ANC Headphones', wh1, 'Mumbai Central Fulfilment Hub', 'A-04-B2', 180, 18, 4, 20, 2, 60, 0, 'BCH-2026-11', '2028-11-30'],
      [`${wh2}__prod_anc_headphone`, tenantId, 'prod_anc_headphone', 'AUD-ANC-901', 'Acoustic Studio ANC Headphones', wh2, 'Bengaluru Tech Park Spoke', 'S-01-A4', 42, 6, 0, 10, 0, 0, 15, 'BCH-2026-11', '2028-11-30'],
      [`${wh1}__prod_usbc_dock`, tenantId, 'prod_usbc_dock', 'CON-TB4-210', 'Thunderbolt 4 Pro Workstation Dock', wh1, 'Mumbai Central Fulfilment Hub', 'B-02-C1', 74, 8, 0, 10, 1, 0, 0, null, null],
      [`${wh3}__prod_mech_kbd`, tenantId, 'prod_mech_kbd', 'INP-KBD-75A', 'Low-Profile Aluminum Mechanical Keyboard', wh3, 'Delhivery National 3PL Node', '3PL-Z2-19', 110, 12, 0, 15, 0, 40, 0, null, null],
      [`${wh1}__prod_gan_charger`, tenantId, 'prod_gan_charger', 'PWR-GAN-140', '140W GaN Dual-Port Power Adapter', wh1, 'Mumbai Central Fulfilment Hub', 'C-08-A1', 48, 10, 2, 15, 0, 120, 0, 'BCH-2026-09', '2027-02-15'],
      [`${wh2}__prod_stand_alu`, tenantId, 'prod_stand_alu', 'ERG-STD-440', 'Machined Alloy Laptop Riser', wh2, 'Bengaluru Tech Park Spoke', 'S-04-B3', 95, 4, 0, 10, 0, 0, 0, null, null],
    ];
    for (const b of balances) {
      await conn.execute(
        `INSERT IGNORE INTO inventory_balances
           (id, tenant_id, product_id, sku, product_name, warehouse_id, warehouse_name, bin_location, on_hand, reserved, hold, safety_stock, damaged, incoming, in_transit, batch_code, expiry_date)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        b,
      );
    }

    const channels = [
      ['ch_shopify_d2c', tenantId, 'shopify', 'Meridian Direct D2C Store', 'sandbox_adapter', 'connected', true, true, 5, 'Synced 5 SKUs and 2 orders', uid],
      ['ch_amazon_in', tenantId, 'amazon', 'Amazon IN Seller Central', 'sandbox_adapter', 'connected', true, true, 4, 'SP-API inventory feed healthy', uid],
      ['ch_meesho_csv', tenantId, 'meesho', 'Meesho Partner Catalog', 'csv_fallback', 'pending_approval', false, false, 2, 'CSV fallback active pending partner key', uid],
    ];
    for (const c of channels) {
      await conn.execute(
        `INSERT IGNORE INTO channels
           (id, tenant_id, channel_code, store_name, mode, status, auto_sync_orders, auto_push_inventory, mapped_skus_count, last_sync_status, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        c,
      );
    }

    const orders = [
      [
        'ord_demo_1001',
        tenantId,
        'ORD-2026-1001',
        'SHP-994012',
        'shopify',
        'Unfulfilled',
        'RESERVED',
        'PAID',
        wh1,
        'OWN',
        'Aarav Mehta',
        'Pune',
        378,
        2,
        0,
        2,
        JSON.stringify([
          { productId: 'prod_anc_headphone', sku: 'AUD-ANC-901', productName: 'Acoustic Studio ANC Headphones', quantity: 1, dispatchedQty: 0, unitPrice: 149 },
          { productId: 'prod_usbc_dock', sku: 'CON-TB4-210', productName: 'Thunderbolt 4 Pro Workstation Dock', quantity: 1, dispatchedQty: 0, unitPrice: 229 },
        ]),
        uid,
      ],
      [
        'ord_demo_1002',
        tenantId,
        'ORD-2026-1002',
        'AMZ-408-7712',
        'amazon',
        'Unshipped',
        'NEW',
        'PAID',
        null,
        'OWN',
        'Neha Kulkarni',
        'Hyderabad',
        207,
        1,
        0,
        3,
        JSON.stringify([
          { productId: 'prod_gan_charger', sku: 'PWR-GAN-140', productName: '140W GaN Dual-Port Power Adapter', quantity: 3, dispatchedQty: 0, unitPrice: 69 },
        ]),
        uid,
      ],
      [
        'ord_demo_1003',
        tenantId,
        'ORD-2026-1003',
        'SHP-994088',
        'shopify',
        'Fulfilled',
        'IN_TRANSIT',
        'PAID',
        wh3,
        '3PL',
        'Rohan Kapoor',
        'New Delhi',
        238,
        1,
        2,
        2,
        JSON.stringify([
          { productId: 'prod_mech_kbd', sku: 'INP-KBD-75A', productName: 'Low-Profile Aluminum Mechanical Keyboard', quantity: 2, dispatchedQty: 2, unitPrice: 119 },
        ]),
        uid,
      ],
    ];
    for (const o of orders) {
      await conn.execute(
        `INSERT IGNORE INTO sales_orders
           (id, tenant_id, order_number, external_order_id, channel_code, external_status, internal_status, payment_status, warehouse_id, fulfilment_mode, customer_name, destination_city, total_amount, items_count, dispatched_units, total_units, line_items, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        o,
      );
    }

    await conn.execute(
      `INSERT IGNORE INTO purchase_orders
         (id, tenant_id, po_number, supplier_name, warehouse_id, status, total_amount, ordered_units, received_units, line_items, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        'po_demo_501',
        tenantId,
        'PO-2026-501',
        'Shenzhen Acoustics Precision Ltd',
        wh1,
        'APPROVED',
        7560,
        180,
        0,
        JSON.stringify([
          { productId: 'prod_anc_headphone', sku: 'AUD-ANC-901', productName: 'Acoustic Studio ANC Headphones', orderedQty: 60, receivedQty: 0, unitCost: 68 },
          { productId: 'prod_gan_charger', sku: 'PWR-GAN-140', productName: '140W GaN Dual-Port Power Adapter', orderedQty: 120, receivedQty: 0, unitCost: 29 },
        ]),
        uid,
      ],
    );

    await conn.execute(
      `INSERT IGNORE INTO shipments
         (id, tenant_id, order_id, order_number, warehouse_id, courier, tracking_number, fulfilment_type, status, weight_kg, shipping_cost, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ['shp_demo_801', tenantId, 'ord_demo_1003', 'ORD-2026-1003', wh3, 'Delhivery Express', 'DLV-984220118', '3PL', 'IN_TRANSIT', 1.7, 9.5, uid],
    );

    await conn.execute(
      `INSERT IGNORE INTO returns_rma
         (id, tenant_id, rma_number, order_id, order_number, sku, product_id, warehouse_id, quantity, reason, condition_state, status, refund_amount, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ['rma_demo_301', tenantId, 'RMA-2026-301', 'ord_demo_1003', 'ORD-2026-1003', 'INP-KBD-75A', 'prod_mech_kbd', wh3, 1, 'Ordered wrong switch layout', 'PENDING', 'PICKUP_SCHEDULED', 119, uid],
    );

    await writeLedgerEntry(conn, {
      tenantId,
      productId: 'prod_anc_headphone',
      sku: 'AUD-ANC-901',
      warehouseId: wh1,
      movementType: 'RECEIPT',
      quantityDelta: 180,
      balanceAfter: 180,
      referenceType: 'OPENING_SEED',
      referenceId: 'SEED-2026-01',
      note: 'Sample multi-warehouse opening stock initialized',
      actorUid: uid,
    });

    await writeAuditLog(conn, {
      tenantId,
      action: 'SAMPLE_WORKSPACE_SEEDED',
      entityType: 'tenant',
      entityId: tenantId,
      summary: 'Loaded sample multi-warehouse operations dataset (3 warehouses, 5 SKUs, 3 channels, 3 orders)',
      actorUid: uid,
      actorEmail: email,
    });
  });
}

export async function fetchTenantBundleSql(tenantId: string) {
  const pool = getPool();
  const [
    [tenantRows],
    [memberRows],
    [warehouseRows],
    [productRows],
    [inventoryRows],
    [ledgerRows],
    [orderRows],
    [poRows],
    [shipmentRows],
    [channelRows],
    [returnRows],
    [jobRows],
    [auditRows],
  ] = await Promise.all([
    pool.execute<RowDataPacket[]>('SELECT * FROM tenants WHERE id = ? LIMIT 1', [tenantId]),
    pool.execute<RowDataPacket[]>('SELECT * FROM tenant_members WHERE tenant_id = ? LIMIT 100', [tenantId]),
    pool.execute<RowDataPacket[]>('SELECT * FROM warehouses WHERE tenant_id = ? LIMIT 100', [tenantId]),
    pool.execute<RowDataPacket[]>('SELECT * FROM products WHERE tenant_id = ? LIMIT 200', [tenantId]),
    pool.execute<RowDataPacket[]>('SELECT * FROM inventory_balances WHERE tenant_id = ? LIMIT 300', [tenantId]),
    pool.execute<RowDataPacket[]>('SELECT * FROM inventory_ledger WHERE tenant_id = ? ORDER BY created_at DESC LIMIT 200', [tenantId]),
    pool.execute<RowDataPacket[]>('SELECT * FROM sales_orders WHERE tenant_id = ? ORDER BY created_at DESC LIMIT 200', [tenantId]),
    pool.execute<RowDataPacket[]>('SELECT * FROM purchase_orders WHERE tenant_id = ? ORDER BY created_at DESC LIMIT 100', [tenantId]),
    pool.execute<RowDataPacket[]>('SELECT * FROM shipments WHERE tenant_id = ? ORDER BY created_at DESC LIMIT 150', [tenantId]),
    pool.execute<RowDataPacket[]>('SELECT * FROM channels WHERE tenant_id = ? LIMIT 50', [tenantId]),
    pool.execute<RowDataPacket[]>('SELECT * FROM returns_rma WHERE tenant_id = ? ORDER BY created_at DESC LIMIT 100', [tenantId]),
    pool.execute<RowDataPacket[]>('SELECT * FROM data_jobs WHERE tenant_id = ? ORDER BY created_at DESC LIMIT 50', [tenantId]),
    pool.execute<RowDataPacket[]>('SELECT * FROM audit_logs WHERE tenant_id = ? ORDER BY created_at DESC LIMIT 100', [tenantId]),
  ]);

  return {
    tenant: tenantRows.length > 0 ? mapTenant(tenantRows[0]) : null,
    members: memberRows.map(mapMember),
    warehouses: warehouseRows.map(mapWarehouse),
    products: productRows.map(mapProduct),
    inventory: inventoryRows.map(mapBalance),
    ledger: ledgerRows.map(mapLedger),
    orders: orderRows.map(mapOrder),
    purchaseOrders: poRows.map(mapPurchaseOrder),
    shipments: shipmentRows.map(mapShipment),
    channels: channelRows.map(mapChannel),
    returns: returnRows.map(mapReturn),
    dataJobs: jobRows.map(mapDataJob),
    auditLogs: auditRows.map(mapAuditLog),
  };
}

export async function createWarehouseSql(params: {
  tenantId: string;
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
  await withTransaction(async (conn) => {
    const [tenantRows] = await conn.execute<RowDataPacket[]>(
      'SELECT plan_id, max_warehouses FROM tenants WHERE id = ? LIMIT 1',
      [params.tenantId],
    );
    if (tenantRows.length === 0) throw httpError('Workspace not found.', 404);
    const tenantRow = tenantRows[0];
    const [countRows] = await conn.execute<RowDataPacket[]>(
      'SELECT COUNT(*) AS cnt FROM warehouses WHERE tenant_id = ?',
      [params.tenantId],
    );
    const currentCount = Number(countRows[0]?.cnt ?? 0);
    if (currentCount >= Number(tenantRow.max_warehouses)) {
      throw httpError(
        `Subscription limit reached: ${String(tenantRow.plan_id).toUpperCase()} plan allows up to ${tenantRow.max_warehouses} warehouses.`,
      );
    }

    const warehouseId = sanitizeId(`wh_${params.code}_${Date.now().toString(36)}`);
    await conn.execute(
      `INSERT INTO warehouses
         (id, tenant_id, code, name, type, branch, city, country, capacity_units, zones_count, bins_count, picking_strategy, status, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 4, 120, ?, 'active', ?)`,
      [
        warehouseId,
        params.tenantId,
        params.code.trim().toUpperCase().slice(0, 32),
        params.name.trim().slice(0, 120),
        params.type,
        (params.branch || 'Primary Branch').trim().slice(0, 100),
        params.city.trim().slice(0, 80),
        params.country.trim().slice(0, 64),
        Math.max(100, Number(params.capacityUnits) || 10000),
        params.pickingStrategy,
        params.uid,
      ],
    );

    await writeAuditLog(conn, {
      tenantId: params.tenantId,
      action: 'WAREHOUSE_CREATED',
      entityType: 'warehouse',
      entityId: warehouseId,
      summary: `Created ${params.type.toUpperCase()} warehouse ${params.name} (${params.code})`,
      actorUid: params.uid,
      actorEmail: params.email,
    });
  });
}

export async function createProductWithOpeningStockSql(params: {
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
  warehouseId?: string;
  openingStock?: number;
  binLocation?: string;
}) {
  await withTransaction(async (conn) => {
    const productId = sanitizeId(`prod_${params.sku}_${Date.now().toString(36)}`);
    const skuUpper = params.sku.trim().toUpperCase().slice(0, 64);
    const cleanName = params.name.trim().slice(0, 160);
    const reorderPoint = Math.max(0, Number(params.reorderPoint) || 10);

    await conn.execute(
      `INSERT INTO products
         (id, tenant_id, sku, barcode, name, category, brand, unit, cost_price, selling_price, reorder_point, track_batches, status, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, FALSE, 'active', ?)`,
      [
        productId,
        params.tenantId,
        skuUpper,
        params.barcode ? params.barcode.trim().slice(0, 64) : null,
        cleanName,
        params.category.trim().slice(0, 80),
        params.brand ? params.brand.trim().slice(0, 80) : null,
        params.unit.trim().toUpperCase().slice(0, 24),
        Math.max(0, Number(params.costPrice) || 0),
        Math.max(0, Number(params.sellingPrice) || 0),
        reorderPoint,
        params.uid,
      ],
    );

    if (params.warehouseId && (params.openingStock ?? 0) >= 0) {
      const [whRows] = await conn.execute<RowDataPacket[]>(
        'SELECT id, name FROM warehouses WHERE tenant_id = ? AND id = ? LIMIT 1',
        [params.tenantId, params.warehouseId],
      );
      if (whRows.length > 0) {
        const whName = String(whRows[0].name).slice(0, 120);
        const qty = Math.max(0, Math.floor(params.openingStock || 0));
        const balId = sanitizeId(`${params.warehouseId}__${productId}`);
        const safety = Math.min(qty, Math.max(0, Math.floor(reorderPoint * 0.25)));

        await conn.execute(
          `INSERT INTO inventory_balances
             (id, tenant_id, product_id, sku, product_name, warehouse_id, warehouse_name, bin_location, on_hand, reserved, hold, safety_stock, damaged, incoming, in_transit)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, 0, 0, 0)`,
          [
            balId,
            params.tenantId,
            productId,
            skuUpper,
            cleanName,
            params.warehouseId,
            whName,
            (params.binLocation || 'A-01-A1').slice(0, 64),
            qty,
            safety,
          ],
        );

        if (qty > 0) {
          await writeLedgerEntry(conn, {
            tenantId: params.tenantId,
            productId,
            sku: skuUpper,
            warehouseId: params.warehouseId,
            movementType: 'RECEIPT',
            quantityDelta: qty,
            balanceAfter: qty,
            referenceType: 'OPENING_STOCK',
            referenceId: productId,
            note: 'Initial SKU opening balance',
            actorUid: params.uid,
          });
        }
      }
    }

    await writeAuditLog(conn, {
      tenantId: params.tenantId,
      action: 'PRODUCT_CREATED',
      entityType: 'product',
      entityId: productId,
      summary: `Added SKU ${skuUpper} (${cleanName})`,
      actorUid: params.uid,
      actorEmail: params.email,
    });
  });
}

export async function adjustInventoryAtomicSql(params: {
  tenantId: string;
  uid: string;
  email: string;
  productId: string;
  warehouseId: string;
  movementType: LedgerMovementType;
  delta: number;
  note: string;
  binLocation?: string;
}) {
  await withTransaction(async (conn) => {
    const [prodRows] = await conn.execute<RowDataPacket[]>(
      'SELECT id, sku, name FROM products WHERE tenant_id = ? AND id = ? LIMIT 1',
      [params.tenantId, params.productId],
    );
    const [whRows] = await conn.execute<RowDataPacket[]>(
      'SELECT id, code, name FROM warehouses WHERE tenant_id = ? AND id = ? LIMIT 1',
      [params.tenantId, params.warehouseId],
    );
    if (prodRows.length === 0) throw httpError('Product not found.', 404);
    if (whRows.length === 0) throw httpError('Warehouse not found.', 404);

    const product = prodRows[0];
    const warehouse = whRows[0];
    const balanceId = sanitizeId(`${params.warehouseId}__${params.productId}`);

    const [balRows] = await conn.execute<RowDataPacket[]>(
      'SELECT * FROM inventory_balances WHERE tenant_id = ? AND id = ? FOR UPDATE',
      [params.tenantId, balanceId],
    );

    const exists = balRows.length > 0;
    const prev = exists
      ? mapBalance(balRows[0])
      : {
          onHand: 0,
          reserved: 0,
          hold: 0,
          damaged: 0,
        };

    let nextOnHand = prev.onHand;
    const nextHold = prev.hold;
    let nextDamaged = prev.damaged;

    if (params.movementType === 'DAMAGE') {
      const moveQty = Math.abs(params.delta);
      if (prev.onHand - prev.reserved < moveQty) {
        throw httpError(`Insufficient unreserved stock (${prev.onHand - prev.reserved}) to mark ${moveQty} damaged.`);
      }
      nextOnHand = prev.onHand - moveQty;
      nextDamaged = prev.damaged + moveQty;
    } else {
      nextOnHand = prev.onHand + params.delta;
      if (nextOnHand < prev.reserved + prev.hold) {
        throw httpError(
          `Adjustment rejected: resulting On Hand (${nextOnHand}) cannot drop below Reserved + Hold (${prev.reserved + prev.hold}).`,
        );
      }
    }

    if (exists) {
      await conn.execute(
        `UPDATE inventory_balances
         SET on_hand = ?, hold = ?, damaged = ?, bin_location = COALESCE(?, bin_location)
         WHERE tenant_id = ? AND id = ?`,
        [
          nextOnHand,
          nextHold,
          nextDamaged,
          params.binLocation ? params.binLocation.slice(0, 64) : null,
          params.tenantId,
          balanceId,
        ],
      );
    } else {
      await conn.execute(
        `INSERT INTO inventory_balances
           (id, tenant_id, product_id, sku, product_name, warehouse_id, warehouse_name, bin_location, on_hand, reserved, hold, safety_stock, damaged, incoming, in_transit)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, ?, 0, 0)`,
        [
          balanceId,
          params.tenantId,
          String(product.id),
          String(product.sku),
          String(product.name),
          String(warehouse.id),
          String(warehouse.name),
          (params.binLocation || 'A-01-A1').slice(0, 64),
          nextOnHand,
          nextDamaged,
        ],
      );
    }

    await writeLedgerEntry(conn, {
      tenantId: params.tenantId,
      productId: String(product.id),
      sku: String(product.sku),
      warehouseId: String(warehouse.id),
      movementType: params.movementType,
      quantityDelta: params.delta,
      balanceAfter: nextOnHand,
      referenceType: 'MANUAL_ADJUSTMENT',
      referenceId: balanceId,
      note: params.note,
      actorUid: params.uid,
    });

    await writeAuditLog(conn, {
      tenantId: params.tenantId,
      action: `INVENTORY_${params.movementType}`,
      entityType: 'inventory',
      entityId: balanceId,
      summary: `${product.sku} @ ${warehouse.code}: ${params.delta >= 0 ? '+' : ''}${params.delta} (${params.note})`,
      actorUid: params.uid,
      actorEmail: params.email,
    });
  });
}

export async function transferStockAtomicSql(params: {
  tenantId: string;
  uid: string;
  email: string;
  productId: string;
  fromWarehouseId: string;
  toWarehouseId: string;
  quantity: number;
  immediateReceive: boolean;
}) {
  if (params.fromWarehouseId === params.toWarehouseId) {
    throw httpError('Source and destination warehouses must be different.');
  }
  const qty = Math.max(1, Math.floor(params.quantity));
  const transferRefId = generateId('trf');

  await withTransaction(async (conn) => {
    const [prodRows] = await conn.execute<RowDataPacket[]>(
      'SELECT id, sku, name FROM products WHERE tenant_id = ? AND id = ? LIMIT 1',
      [params.tenantId, params.productId],
    );
    const [whRows] = await conn.execute<RowDataPacket[]>(
      'SELECT id, code, name FROM warehouses WHERE tenant_id = ? AND id IN (?, ?)',
      [params.tenantId, params.fromWarehouseId, params.toWarehouseId],
    );
    const product = prodRows[0];
    const fromWh = whRows.find((w) => w.id === params.fromWarehouseId);
    const toWh = whRows.find((w) => w.id === params.toWarehouseId);
    if (!product || !fromWh || !toWh) throw httpError('Product or warehouse not found.', 404);

    const fromId = sanitizeId(`${params.fromWarehouseId}__${params.productId}`);
    const toId = sanitizeId(`${params.toWarehouseId}__${params.productId}`);

    const [fromRows] = await conn.execute<RowDataPacket[]>(
      'SELECT * FROM inventory_balances WHERE tenant_id = ? AND id = ? FOR UPDATE',
      [params.tenantId, fromId],
    );
    if (fromRows.length === 0) {
      throw httpError(`No inventory record for ${product.sku} in ${fromWh.name}.`);
    }
    const fromBal = mapBalance(fromRows[0]);
    const available = computeAvailableStock(fromBal);
    if (available < qty) {
      throw httpError(`Insufficient available stock in ${fromWh.code}. Available: ${available}, Requested: ${qty}.`);
    }

    const [toRows] = await conn.execute<RowDataPacket[]>(
      'SELECT * FROM inventory_balances WHERE tenant_id = ? AND id = ? FOR UPDATE',
      [params.tenantId, toId],
    );

    const nextFromOnHand = fromBal.onHand - qty;
    await conn.execute('UPDATE inventory_balances SET on_hand = ? WHERE tenant_id = ? AND id = ?', [
      nextFromOnHand,
      params.tenantId,
      fromId,
    ]);

    let prevToOnHand = 0;
    if (toRows.length > 0) {
      const toBal = mapBalance(toRows[0]);
      prevToOnHand = toBal.onHand;
      await conn.execute(
        'UPDATE inventory_balances SET on_hand = ?, in_transit = ? WHERE tenant_id = ? AND id = ?',
        [
          params.immediateReceive ? toBal.onHand + qty : toBal.onHand,
          params.immediateReceive ? toBal.inTransit : toBal.inTransit + qty,
          params.tenantId,
          toId,
        ],
      );
    } else {
      await conn.execute(
        `INSERT INTO inventory_balances
           (id, tenant_id, product_id, sku, product_name, warehouse_id, warehouse_name, bin_location, on_hand, reserved, hold, safety_stock, damaged, incoming, in_transit)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'RCV-DOCK-1', ?, 0, 0, 0, 0, 0, ?)`,
        [
          toId,
          params.tenantId,
          String(product.id),
          String(product.sku),
          String(product.name),
          String(toWh.id),
          String(toWh.name),
          params.immediateReceive ? qty : 0,
          params.immediateReceive ? 0 : qty,
        ],
      );
    }

    await writeLedgerEntry(conn, {
      tenantId: params.tenantId,
      productId: String(product.id),
      sku: String(product.sku),
      warehouseId: String(fromWh.id),
      movementType: 'TRANSFER_OUT',
      quantityDelta: -qty,
      balanceAfter: nextFromOnHand,
      referenceType: 'STOCK_TRANSFER',
      referenceId: transferRefId,
      note: `Transfer to ${toWh.code}`,
      actorUid: params.uid,
    });

    if (params.immediateReceive) {
      await writeLedgerEntry(conn, {
        tenantId: params.tenantId,
        productId: String(product.id),
        sku: String(product.sku),
        warehouseId: String(toWh.id),
        movementType: 'TRANSFER_IN',
        quantityDelta: qty,
        balanceAfter: prevToOnHand + qty,
        referenceType: 'STOCK_TRANSFER',
        referenceId: transferRefId,
        note: `Received from ${fromWh.code}`,
        actorUid: params.uid,
      });
    }

    await writeAuditLog(conn, {
      tenantId: params.tenantId,
      action: 'STOCK_TRANSFER',
      entityType: 'inventory',
      entityId: transferRefId,
      summary: `Transferred ${qty} x ${product.sku} from ${fromWh.code} to ${toWh.code} (${params.immediateReceive ? 'Received' : 'In-Transit'})`,
      actorUid: params.uid,
      actorEmail: params.email,
    });
  });
}

export async function receiveInTransitStockAtomicSql(params: {
  tenantId: string;
  uid: string;
  balanceId: string;
}) {
  await withTransaction(async (conn) => {
    const [rows] = await conn.execute<RowDataPacket[]>(
      'SELECT * FROM inventory_balances WHERE tenant_id = ? AND id = ? FOR UPDATE',
      [params.tenantId, params.balanceId],
    );
    if (rows.length === 0) return;
    const cur = mapBalance(rows[0]);
    if (cur.inTransit <= 0) return;

    const nextOnHand = cur.onHand + cur.inTransit;
    await conn.execute(
      'UPDATE inventory_balances SET on_hand = ?, in_transit = 0 WHERE tenant_id = ? AND id = ?',
      [nextOnHand, params.tenantId, params.balanceId],
    );

    await writeLedgerEntry(conn, {
      tenantId: params.tenantId,
      productId: cur.productId,
      sku: cur.sku,
      warehouseId: cur.warehouseId,
      movementType: 'TRANSFER_IN',
      quantityDelta: cur.inTransit,
      balanceAfter: nextOnHand,
      referenceType: 'IN_TRANSIT_RECEIPT',
      referenceId: params.balanceId,
      note: `Received ${cur.inTransit} in-transit units into ${cur.warehouseName}`,
      actorUid: params.uid,
    });
  });
}

export async function createOrImportOrderAtomicSql(params: {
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
}): Promise<string> {
  return withTransaction(async (conn) => {
    const extId = params.externalOrderId.trim().slice(0, 128);
    const [dupRows] = await conn.execute<RowDataPacket[]>(
      `SELECT order_number FROM sales_orders
       WHERE tenant_id = ? AND LOWER(external_order_id) = LOWER(?) AND channel_code = ?
       LIMIT 1`,
      [params.tenantId, extId, params.channelCode],
    );
    if (dupRows.length > 0) {
      throw httpError(
        `Duplicate order blocked: External ID ${params.externalOrderId} from ${params.channelCode.toUpperCase()} already exists as ${dupRows[0].order_number}.`,
      );
    }

    const orderId = generateId('ord');
    const orderNumber = `ORD-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
    const totalUnits = params.lineItems.reduce((sum, li) => sum + li.quantity, 0);
    const totalAmount = Number(params.lineItems.reduce((sum, li) => sum + li.quantity * li.unitPrice, 0).toFixed(2));

    await conn.execute(
      `INSERT INTO sales_orders
         (id, tenant_id, order_number, external_order_id, channel_code, external_status, internal_status, payment_status, fulfilment_mode, customer_name, destination_city, total_amount, items_count, dispatched_units, total_units, line_items, created_by)
       VALUES (?, ?, ?, ?, ?, ?, 'NEW', ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)`,
      [
        orderId,
        params.tenantId,
        orderNumber,
        extId,
        params.channelCode,
        params.channelCode === 'manual' ? 'Confirmed' : 'Unfulfilled',
        params.paymentStatus,
        params.fulfilmentMode,
        params.customerName.trim().slice(0, 120),
        params.destinationCity.trim().slice(0, 80),
        totalAmount,
        params.lineItems.length,
        totalUnits,
        JSON.stringify(params.lineItems),
        params.uid,
      ],
    );

    await writeAuditLog(conn, {
      tenantId: params.tenantId,
      action: 'ORDER_CREATED',
      entityType: 'order',
      entityId: orderId,
      summary: `Normalized order ${orderNumber} (${params.channelCode.toUpperCase()} · ${params.externalOrderId})`,
      actorUid: params.uid,
      actorEmail: params.email,
    });

    return orderNumber;
  });
}

export async function allocateAndReserveOrderAtomicSql(params: {
  tenantId: string;
  uid: string;
  email: string;
  orderId: string;
  warehouseId: string;
}) {
  await withTransaction(async (conn) => {
    const [orderRows] = await conn.execute<RowDataPacket[]>(
      'SELECT * FROM sales_orders WHERE tenant_id = ? AND id = ? FOR UPDATE',
      [params.tenantId, params.orderId],
    );
    if (orderRows.length === 0) throw httpError('Order not found.', 404);
    const currentOrder = mapOrder(orderRows[0]);
    if (!['NEW', 'VALIDATED', 'ON_HOLD'].includes(currentOrder.internalStatus)) {
      throw httpError(`Order ${currentOrder.orderNumber} is already ${currentOrder.internalStatus}.`);
    }

    const [whRows] = await conn.execute<RowDataPacket[]>(
      'SELECT id, code, name, type FROM warehouses WHERE tenant_id = ? AND id = ? LIMIT 1',
      [params.tenantId, params.warehouseId],
    );
    if (whRows.length === 0) throw httpError('Warehouse not found.', 404);
    const warehouse = whRows[0];

    const lockedBalances: Array<{ li: OrderLineItem; balId: string; bal: InventoryBalance }> = [];
    for (const li of currentOrder.lineItems) {
      const balId = sanitizeId(`${params.warehouseId}__${li.productId}`);
      const [balRows] = await conn.execute<RowDataPacket[]>(
        'SELECT * FROM inventory_balances WHERE tenant_id = ? AND id = ? FOR UPDATE',
        [params.tenantId, balId],
      );
      if (balRows.length === 0) {
        throw httpError(`SKU ${li.sku} has no inventory in ${warehouse.name}.`);
      }
      const bal = mapBalance(balRows[0]);
      const available = computeAvailableStock(bal);
      if (available < li.quantity) {
        throw httpError(
          `Oversell protection triggered for ${li.sku} in ${warehouse.code}: Available ${available}, Required ${li.quantity}.`,
        );
      }
      lockedBalances.push({ li, balId, bal });
    }

    for (const item of lockedBalances) {
      await conn.execute(
        'UPDATE inventory_balances SET reserved = ? WHERE tenant_id = ? AND id = ?',
        [item.bal.reserved + item.li.quantity, params.tenantId, item.balId],
      );
      await writeLedgerEntry(conn, {
        tenantId: params.tenantId,
        productId: item.li.productId,
        sku: item.li.sku,
        warehouseId: params.warehouseId,
        movementType: 'RESERVE',
        quantityDelta: item.li.quantity,
        balanceAfter: item.bal.onHand,
        referenceType: 'SALES_ORDER',
        referenceId: params.orderId,
        note: `Atomic reservation for ${currentOrder.orderNumber}`,
        actorUid: params.uid,
      });
    }

    const fulfilmentMode: FulfilmentMode =
      warehouse.type === '3pl' ? '3PL' : warehouse.type === 'marketplace' ? 'MARKETPLACE' : 'OWN';

    await conn.execute(
      `UPDATE sales_orders
       SET warehouse_id = ?, fulfilment_mode = ?, internal_status = 'RESERVED'
       WHERE tenant_id = ? AND id = ?`,
      [params.warehouseId, fulfilmentMode, params.tenantId, params.orderId],
    );

    await writeAuditLog(conn, {
      tenantId: params.tenantId,
      action: 'ORDER_RESERVED',
      entityType: 'order',
      entityId: params.orderId,
      summary: `Reserved ${currentOrder.totalUnits} units for ${currentOrder.orderNumber} in ${warehouse.code}`,
      actorUid: params.uid,
      actorEmail: params.email,
    });
  });
}

export async function advanceOrderFulfilmentStageSql(params: {
  tenantId: string;
  uid: string;
  email: string;
  orderId: string;
  nextStatus: OrderInternalStatus;
}) {
  await withTransaction(async (conn) => {
    const [rows] = await conn.execute<RowDataPacket[]>(
      'SELECT order_number FROM sales_orders WHERE tenant_id = ? AND id = ? LIMIT 1',
      [params.tenantId, params.orderId],
    );
    if (rows.length === 0) throw httpError('Order not found.', 404);
    await conn.execute('UPDATE sales_orders SET internal_status = ? WHERE tenant_id = ? AND id = ?', [
      params.nextStatus,
      params.tenantId,
      params.orderId,
    ]);
    await writeAuditLog(conn, {
      tenantId: params.tenantId,
      action: 'ORDER_STAGE_UPDATED',
      entityType: 'order',
      entityId: params.orderId,
      summary: `${rows[0].order_number} moved to ${params.nextStatus}`,
      actorUid: params.uid,
      actorEmail: params.email,
    });
  });
}

export async function dispatchOrderAtomicSql(params: {
  tenantId: string;
  uid: string;
  email: string;
  orderId: string;
  dispatchUnitsNow: number;
  courier: string;
  trackingNumber: string;
  shippingCost: number;
}) {
  const shipmentId = generateId('shp');
  await withTransaction(async (conn) => {
    const [orderRows] = await conn.execute<RowDataPacket[]>(
      'SELECT * FROM sales_orders WHERE tenant_id = ? AND id = ? FOR UPDATE',
      [params.tenantId, params.orderId],
    );
    if (orderRows.length === 0) throw httpError('Order not found.', 404);
    const curOrder = mapOrder(orderRows[0]);
    const remaining = curOrder.totalUnits - curOrder.dispatchedUnits;
    if (remaining <= 0) {
      throw httpError(`Order ${curOrder.orderNumber} has already been fully dispatched.`);
    }
    if (!curOrder.warehouseId) {
      throw httpError('Allocate and reserve a warehouse before dispatching.');
    }

    const qtyToDispatch = Math.min(remaining, Math.max(1, Math.floor(params.dispatchUnitsNow)));
    let unitsLeftToAllocate = qtyToDispatch;
    const updatedLineItems: OrderLineItem[] = [];

    for (const li of curOrder.lineItems) {
      if (unitsLeftToAllocate <= 0) {
        updatedLineItems.push(li);
        continue;
      }
      const itemRemaining = li.quantity - li.dispatchedQty;
      if (itemRemaining <= 0) {
        updatedLineItems.push(li);
        continue;
      }
      const take = Math.min(itemRemaining, unitsLeftToAllocate);
      unitsLeftToAllocate -= take;
      updatedLineItems.push({ ...li, dispatchedQty: li.dispatchedQty + take });

      const balId = sanitizeId(`${curOrder.warehouseId}__${li.productId}`);
      const [balRows] = await conn.execute<RowDataPacket[]>(
        'SELECT * FROM inventory_balances WHERE tenant_id = ? AND id = ? FOR UPDATE',
        [params.tenantId, balId],
      );
      if (balRows.length > 0) {
        const bal = mapBalance(balRows[0]);
        const nextOnHand = Math.max(0, bal.onHand - take);
        const nextReserved = Math.max(0, bal.reserved - take);
        await conn.execute(
          'UPDATE inventory_balances SET on_hand = ?, reserved = ? WHERE tenant_id = ? AND id = ?',
          [nextOnHand, nextReserved, params.tenantId, balId],
        );
        await writeLedgerEntry(conn, {
          tenantId: params.tenantId,
          productId: li.productId,
          sku: li.sku,
          warehouseId: curOrder.warehouseId,
          movementType: 'DISPATCH',
          quantityDelta: -take,
          balanceAfter: nextOnHand,
          referenceType: 'SHIPMENT',
          referenceId: shipmentId,
          note: `Dispatched ${take} units for ${curOrder.orderNumber} via ${params.courier}`,
          actorUid: params.uid,
        });
      }
    }

    const nextDispatched = curOrder.dispatchedUnits + qtyToDispatch;
    const isFull = nextDispatched >= curOrder.totalUnits;

    await conn.execute(
      `UPDATE sales_orders
       SET dispatched_units = ?, internal_status = ?, external_status = ?, line_items = ?
       WHERE tenant_id = ? AND id = ?`,
      [
        nextDispatched,
        isFull ? 'DISPATCHED' : 'PARTIALLY_FULFILLED',
        isFull ? 'Fulfilled' : 'Partially Fulfilled',
        JSON.stringify(updatedLineItems),
        params.tenantId,
        params.orderId,
      ],
    );

    await conn.execute(
      `INSERT INTO shipments
         (id, tenant_id, order_id, order_number, warehouse_id, courier, tracking_number, fulfilment_type, status, weight_kg, shipping_cost, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'DISPATCHED', ?, ?, ?)`,
      [
        shipmentId,
        params.tenantId,
        params.orderId,
        curOrder.orderNumber,
        curOrder.warehouseId,
        params.courier.trim().slice(0, 64),
        params.trackingNumber.trim().slice(0, 80),
        curOrder.fulfilmentMode,
        Number((qtyToDispatch * 0.6).toFixed(2)),
        Math.max(0, Number(params.shippingCost) || 0),
        params.uid,
      ],
    );

    await writeAuditLog(conn, {
      tenantId: params.tenantId,
      action: isFull ? 'ORDER_DISPATCHED' : 'ORDER_PARTIAL_DISPATCH',
      entityType: 'shipment',
      entityId: shipmentId,
      summary: `Dispatched ${qtyToDispatch}/${curOrder.totalUnits} units for ${curOrder.orderNumber} (${params.trackingNumber})`,
      actorUid: params.uid,
      actorEmail: params.email,
    });
  });
}

export async function cancelOrderAtomicSql(params: {
  tenantId: string;
  uid: string;
  email: string;
  orderId: string;
}) {
  await withTransaction(async (conn) => {
    const [rows] = await conn.execute<RowDataPacket[]>(
      'SELECT * FROM sales_orders WHERE tenant_id = ? AND id = ? FOR UPDATE',
      [params.tenantId, params.orderId],
    );
    if (rows.length === 0) return;
    const cur = mapOrder(rows[0]);
    if (['DELIVERED', 'CANCELLED', 'RETURNED'].includes(cur.internalStatus)) {
      throw httpError(`Order ${cur.orderNumber} cannot be cancelled from ${cur.internalStatus}.`);
    }

    const hadReservation =
      Boolean(cur.warehouseId) &&
      ['RESERVED', 'PICKING', 'PACKED', 'PARTIALLY_FULFILLED'].includes(cur.internalStatus);

    if (hadReservation && cur.warehouseId) {
      for (const li of cur.lineItems) {
        const releaseQty = Math.max(0, li.quantity - li.dispatchedQty);
        if (releaseQty <= 0) continue;
        const balId = sanitizeId(`${cur.warehouseId}__${li.productId}`);
        const [balRows] = await conn.execute<RowDataPacket[]>(
          'SELECT * FROM inventory_balances WHERE tenant_id = ? AND id = ? FOR UPDATE',
          [params.tenantId, balId],
        );
        if (balRows.length > 0) {
          const bal = mapBalance(balRows[0]);
          await conn.execute('UPDATE inventory_balances SET reserved = ? WHERE tenant_id = ? AND id = ?', [
            Math.max(0, bal.reserved - releaseQty),
            params.tenantId,
            balId,
          ]);
          await writeLedgerEntry(conn, {
            tenantId: params.tenantId,
            productId: li.productId,
            sku: li.sku,
            warehouseId: cur.warehouseId,
            movementType: 'RELEASE',
            quantityDelta: releaseQty,
            balanceAfter: bal.onHand,
            referenceType: 'ORDER_CANCELLED',
            referenceId: params.orderId,
            note: `Released reservation on cancellation of ${cur.orderNumber}`,
            actorUid: params.uid,
          });
        }
      }
    }

    await conn.execute(
      `UPDATE sales_orders SET internal_status = 'CANCELLED', external_status = 'Cancelled' WHERE tenant_id = ? AND id = ?`,
      [params.tenantId, params.orderId],
    );

    await writeAuditLog(conn, {
      tenantId: params.tenantId,
      action: 'ORDER_CANCELLED',
      entityType: 'order',
      entityId: params.orderId,
      summary: `Cancelled ${cur.orderNumber} and released reserved stock`,
      actorUid: params.uid,
      actorEmail: params.email,
    });
  });
}

export async function createPurchaseOrderSql(params: {
  tenantId: string;
  uid: string;
  email: string;
  supplierName: string;
  warehouseId: string;
  lineItems: PurchaseOrderLineItem[];
}) {
  await withTransaction(async (conn) => {
    const poId = generateId('po');
    const poNumber = `PO-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 900)}`;
    const orderedUnits = params.lineItems.reduce((s, l) => s + l.orderedQty, 0);
    const totalAmount = Number(params.lineItems.reduce((s, l) => s + l.orderedQty * l.unitCost, 0).toFixed(2));

    await conn.execute(
      `INSERT INTO purchase_orders
         (id, tenant_id, po_number, supplier_name, warehouse_id, status, total_amount, ordered_units, received_units, line_items, created_by)
       VALUES (?, ?, ?, ?, ?, 'APPROVED', ?, ?, 0, ?, ?)`,
      [
        poId,
        params.tenantId,
        poNumber,
        params.supplierName.trim().slice(0, 120),
        params.warehouseId,
        totalAmount,
        orderedUnits,
        JSON.stringify(params.lineItems),
        params.uid,
      ],
    );

    await writeAuditLog(conn, {
      tenantId: params.tenantId,
      action: 'PO_CREATED',
      entityType: 'purchaseOrder',
      entityId: poId,
      summary: `Issued ${poNumber} to ${params.supplierName} (${orderedUnits} units)`,
      actorUid: params.uid,
      actorEmail: params.email,
    });
  });
}

export async function receivePurchaseOrderAtomicSql(params: {
  tenantId: string;
  uid: string;
  email: string;
  poId: string;
  receiveQtyNow: number;
}) {
  await withTransaction(async (conn) => {
    const [poRows] = await conn.execute<RowDataPacket[]>(
      'SELECT * FROM purchase_orders WHERE tenant_id = ? AND id = ? FOR UPDATE',
      [params.tenantId, params.poId],
    );
    if (poRows.length === 0) throw httpError('Purchase order not found.', 404);
    const curPo = mapPurchaseOrder(poRows[0]);
    const remaining = curPo.orderedUnits - curPo.receivedUnits;
    if (remaining <= 0) {
      throw httpError(`${curPo.poNumber} is already fully received.`);
    }

    const [whRows] = await conn.execute<RowDataPacket[]>(
      'SELECT id, code, name FROM warehouses WHERE tenant_id = ? AND id = ? LIMIT 1',
      [params.tenantId, curPo.warehouseId],
    );
    if (whRows.length === 0) throw httpError('Warehouse not found.', 404);
    const warehouse = whRows[0];

    const qtyToReceive = Math.min(remaining, Math.max(1, Math.floor(params.receiveQtyNow)));
    let left = qtyToReceive;
    const updatedItems: PurchaseOrderLineItem[] = [];

    for (const li of curPo.lineItems) {
      const lineRem = li.orderedQty - li.receivedQty;
      const take = Math.min(lineRem, Math.max(0, left));
      left -= take;
      updatedItems.push({ ...li, receivedQty: li.receivedQty + take });

      if (take > 0) {
        const balId = sanitizeId(`${curPo.warehouseId}__${li.productId}`);
        const [balRows] = await conn.execute<RowDataPacket[]>(
          'SELECT * FROM inventory_balances WHERE tenant_id = ? AND id = ? FOR UPDATE',
          [params.tenantId, balId],
        );
        const exists = balRows.length > 0;
        const prevBal = exists ? mapBalance(balRows[0]) : null;
        const nextOnHand = (prevBal ? prevBal.onHand : 0) + take;

        if (prevBal) {
          await conn.execute(
            'UPDATE inventory_balances SET on_hand = ?, incoming = ? WHERE tenant_id = ? AND id = ?',
            [nextOnHand, Math.max(0, prevBal.incoming - take), params.tenantId, balId],
          );
        } else {
          await conn.execute(
            `INSERT INTO inventory_balances
               (id, tenant_id, product_id, sku, product_name, warehouse_id, warehouse_name, bin_location, on_hand, reserved, hold, safety_stock, damaged, incoming, in_transit)
             VALUES (?, ?, ?, ?, ?, ?, ?, 'RCV-STAGE-1', ?, 0, 0, 0, 0, 0, 0)`,
            [
              balId,
              params.tenantId,
              li.productId,
              li.sku,
              li.productName,
              curPo.warehouseId,
              String(warehouse.name),
              nextOnHand,
            ],
          );
        }

        await writeLedgerEntry(conn, {
          tenantId: params.tenantId,
          productId: li.productId,
          sku: li.sku,
          warehouseId: curPo.warehouseId,
          movementType: 'RECEIPT',
          quantityDelta: take,
          balanceAfter: nextOnHand,
          referenceType: 'GRN',
          referenceId: params.poId,
          note: `Goods Receipt against ${curPo.poNumber}`,
          actorUid: params.uid,
        });
      }
    }

    const nextReceived = curPo.receivedUnits + qtyToReceive;
    const isFull = nextReceived >= curPo.orderedUnits;

    await conn.execute(
      `UPDATE purchase_orders SET received_units = ?, line_items = ?, status = ? WHERE tenant_id = ? AND id = ?`,
      [
        nextReceived,
        JSON.stringify(updatedItems),
        isFull ? 'FULLY_RECEIVED' : 'PARTIALLY_RECEIVED',
        params.tenantId,
        params.poId,
      ],
    );

    await writeAuditLog(conn, {
      tenantId: params.tenantId,
      action: 'GRN_POSTED',
      entityType: 'purchaseOrder',
      entityId: params.poId,
      summary: `Posted GRN for ${curPo.poNumber}: +${qtyToReceive} units into ${warehouse.code}`,
      actorUid: params.uid,
      actorEmail: params.email,
    });
  });
}

export async function updateShipmentStatusSql(params: {
  tenantId: string;
  uid: string;
  email: string;
  shipmentId: string;
  status: ShipmentStatus;
}) {
  await withTransaction(async (conn) => {
    const [rows] = await conn.execute<RowDataPacket[]>(
      'SELECT order_id, tracking_number FROM shipments WHERE tenant_id = ? AND id = ? LIMIT 1',
      [params.tenantId, params.shipmentId],
    );
    if (rows.length === 0) throw httpError('Shipment not found.', 404);
    const shp = rows[0];

    await conn.execute('UPDATE shipments SET status = ? WHERE tenant_id = ? AND id = ?', [
      params.status,
      params.tenantId,
      params.shipmentId,
    ]);

    if (params.status === 'DELIVERED') {
      await conn.execute(
        `UPDATE sales_orders SET internal_status = 'DELIVERED', external_status = 'Delivered' WHERE tenant_id = ? AND id = ?`,
        [params.tenantId, String(shp.order_id)],
      );
    }

    await writeAuditLog(conn, {
      tenantId: params.tenantId,
      action: 'SHIPMENT_STATUS_UPDATED',
      entityType: 'shipment',
      entityId: params.shipmentId,
      summary: `Shipment ${shp.tracking_number} updated to ${params.status}`,
      actorUid: params.uid,
      actorEmail: params.email,
    });
  });
}

export async function connectChannelSql(params: {
  tenantId: string;
  uid: string;
  email: string;
  channelCode: ChannelConnection['channelCode'];
  storeName: string;
  mode: ChannelConnectionMode;
}) {
  await withTransaction(async (conn) => {
    const [tenantRows] = await conn.execute<RowDataPacket[]>(
      'SELECT plan_id, max_channels FROM tenants WHERE id = ? LIMIT 1',
      [params.tenantId],
    );
    if (tenantRows.length === 0) throw httpError('Workspace not found.', 404);
    const tenantRow = tenantRows[0];
    const [cntRows] = await conn.execute<RowDataPacket[]>(
      'SELECT COUNT(*) AS cnt FROM channels WHERE tenant_id = ?',
      [params.tenantId],
    );
    if (Number(cntRows[0]?.cnt ?? 0) >= Number(tenantRow.max_channels)) {
      throw httpError(
        `Subscription limit reached: ${String(tenantRow.plan_id).toUpperCase()} plan allows up to ${tenantRow.max_channels} sales channels.`,
      );
    }

    const channelId = sanitizeId(`ch_${params.channelCode}_${Date.now().toString(36)}`);
    const status = params.channelCode === 'meesho' && params.mode === 'csv_fallback' ? 'pending_approval' : 'connected';
    await conn.execute(
      `INSERT INTO channels
         (id, tenant_id, channel_code, store_name, mode, status, auto_sync_orders, auto_push_inventory, mapped_skus_count, last_sync_status, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 'Adapter configured · Ready for sync', ?)`,
      [
        channelId,
        params.tenantId,
        params.channelCode,
        params.storeName.trim().slice(0, 120),
        params.mode,
        status,
        params.mode !== 'csv_fallback',
        params.mode !== 'csv_fallback',
        params.uid,
      ],
    );

    await writeAuditLog(conn, {
      tenantId: params.tenantId,
      action: 'CHANNEL_CONNECTED',
      entityType: 'channel',
      entityId: channelId,
      summary: `Connected ${params.channelCode.toUpperCase()} channel (${params.storeName})`,
      actorUid: params.uid,
      actorEmail: params.email,
    });
  });
}

export async function triggerChannelSyncSql(params: {
  tenantId: string;
  uid: string;
  email: string;
  channelId: string;
  mappedCount: number;
}) {
  await withTransaction(async (conn) => {
    const [rows] = await conn.execute<RowDataPacket[]>(
      'SELECT store_name FROM channels WHERE tenant_id = ? AND id = ? LIMIT 1',
      [params.tenantId, params.channelId],
    );
    if (rows.length === 0) throw httpError('Channel not found.', 404);
    await conn.execute(
      'UPDATE channels SET mapped_skus_count = ?, last_sync_status = ? WHERE tenant_id = ? AND id = ?',
      [
        params.mappedCount,
        `Synced ${params.mappedCount} SKUs at ${new Date().toLocaleTimeString()}`,
        params.tenantId,
        params.channelId,
      ],
    );

    await writeAuditLog(conn, {
      tenantId: params.tenantId,
      action: 'CHANNEL_SYNC_COMPLETED',
      entityType: 'channel',
      entityId: params.channelId,
      summary: `Synchronized ${params.mappedCount} SKUs with ${rows[0].store_name}`,
      actorUid: params.uid,
      actorEmail: params.email,
    });
  });
}

export async function processReturnDispositionAtomicSql(params: {
  tenantId: string;
  uid: string;
  email: string;
  rmaId: string;
  condition: Exclude<ReturnCondition, 'PENDING'>;
  warehouseName: string;
}) {
  await withTransaction(async (conn) => {
    const [rmaRows] = await conn.execute<RowDataPacket[]>(
      'SELECT * FROM returns_rma WHERE tenant_id = ? AND id = ? FOR UPDATE',
      [params.tenantId, params.rmaId],
    );
    if (rmaRows.length === 0) throw httpError('RMA not found.', 404);
    const rma = mapReturn(rmaRows[0]);

    const balId = sanitizeId(`${rma.warehouseId}__${rma.productId}`);
    const [balRows] = await conn.execute<RowDataPacket[]>(
      'SELECT * FROM inventory_balances WHERE tenant_id = ? AND id = ? FOR UPDATE',
      [params.tenantId, balId],
    );

    const prevOnHand = balRows.length > 0 ? Number(balRows[0].on_hand) : 0;
    const prevDamaged = balRows.length > 0 ? Number(balRows[0].damaged) : 0;
    const isSellable = params.condition === 'SELLABLE';
    const nextOnHand = isSellable ? prevOnHand + rma.quantity : prevOnHand;
    const nextDamaged = isSellable ? prevDamaged : prevDamaged + rma.quantity;

    if (balRows.length > 0) {
      await conn.execute(
        'UPDATE inventory_balances SET on_hand = ?, damaged = ? WHERE tenant_id = ? AND id = ?',
        [nextOnHand, nextDamaged, params.tenantId, balId],
      );
    } else {
      await conn.execute(
        `INSERT INTO inventory_balances
           (id, tenant_id, product_id, sku, product_name, warehouse_id, warehouse_name, bin_location, on_hand, reserved, hold, safety_stock, damaged, incoming, in_transit)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'RMA-INSP-1', ?, 0, 0, 0, ?, 0, 0)`,
        [balId, params.tenantId, rma.productId, rma.sku, rma.sku, rma.warehouseId, params.warehouseName, nextOnHand, nextDamaged],
      );
    }

    await conn.execute(
      'UPDATE returns_rma SET condition_state = ?, status = ? WHERE tenant_id = ? AND id = ?',
      [params.condition, isSellable ? 'RESTOCKED' : 'DAMAGED_DISPOSED', params.tenantId, params.rmaId],
    );

    await writeLedgerEntry(conn, {
      tenantId: params.tenantId,
      productId: rma.productId,
      sku: rma.sku,
      warehouseId: rma.warehouseId,
      movementType: isSellable ? 'RETURN_RESTOCK' : 'DAMAGE',
      quantityDelta: isSellable ? rma.quantity : 0,
      balanceAfter: nextOnHand,
      referenceType: 'RMA_INSPECTION',
      referenceId: params.rmaId,
      note: `${rma.rmaNumber} inspected as ${params.condition}`,
      actorUid: params.uid,
    });

    await writeAuditLog(conn, {
      tenantId: params.tenantId,
      action: 'RMA_DISPOSITIONED',
      entityType: 'return',
      entityId: params.rmaId,
      summary: `${rma.rmaNumber} marked ${params.condition} (${rma.quantity} x ${rma.sku})`,
      actorUid: params.uid,
      actorEmail: params.email,
    });
  });
}

export async function recordDataJobSql(params: {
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
  await getPool().execute(
    `INSERT INTO data_jobs
       (id, tenant_id, direction, module, format, file_name, status, total_rows, valid_rows, failed_rows, actor_uid)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      generateId('job'),
      params.tenantId,
      params.direction,
      params.module.slice(0, 64),
      params.format,
      params.fileName.slice(0, 200),
      params.status,
      params.totalRows,
      params.validRows,
      params.failedRows,
      params.uid,
    ],
  );
}

export async function commitValidatedImportSql(params: {
  tenantId: string;
  uid: string;
  module: 'products' | 'warehouses' | 'opening_stock' | 'orders';
  format: 'CSV' | 'XLSX' | 'JSON';
  fileName: string;
  totalRows: number;
  validRows: Array<{ rowIndex: number; mapped: Record<string, unknown> }>;
  failedCount: number;
}) {
  await withTransaction(async (conn) => {
    for (const row of params.validRows) {
      const m = row.mapped;
      if (params.module === 'products') {
        const id = sanitizeId(`prod_${String(m.sku)}_${Date.now().toString(36)}_${row.rowIndex}`);
        await conn.execute(
          `INSERT INTO products
             (id, tenant_id, sku, name, category, unit, cost_price, selling_price, reorder_point, barcode, brand, track_batches, status, created_by)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, FALSE, 'active', ?)`,
          [
            id,
            params.tenantId,
            String(m.sku).toUpperCase().slice(0, 64),
            String(m.name).slice(0, 160),
            String(m.category).slice(0, 80),
            String(m.unit).toUpperCase().slice(0, 24),
            Number(m.costPrice),
            Number(m.sellingPrice),
            Number(m.reorderPoint),
            m.barcode ? String(m.barcode).slice(0, 64) : null,
            m.brand ? String(m.brand).slice(0, 80) : null,
            params.uid,
          ],
        );
      } else if (params.module === 'warehouses') {
        const id = sanitizeId(`wh_${String(m.code)}_${Date.now().toString(36)}_${row.rowIndex}`);
        await conn.execute(
          `INSERT INTO warehouses
             (id, tenant_id, code, name, type, branch, city, country, capacity_units, zones_count, bins_count, picking_strategy, status, created_by)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 4, 100, ?, 'active', ?)`,
          [
            id,
            params.tenantId,
            String(m.code).toUpperCase().slice(0, 32),
            String(m.name).slice(0, 120),
            String(m.type),
            String(m.branch || 'Imported Branch').slice(0, 100),
            String(m.city).slice(0, 80),
            String(m.country).slice(0, 64),
            Number(m.capacityUnits),
            String(m.pickingStrategy),
            params.uid,
          ],
        );
      } else if (params.module === 'opening_stock') {
        const prod = m.product as Product;
        const wh = m.warehouse as Warehouse;
        const qty = Number(m.quantity);
        const balId = sanitizeId(`${wh.id}__${prod.id}`);
        await conn.execute(
          `INSERT INTO inventory_balances
             (id, tenant_id, product_id, sku, product_name, warehouse_id, warehouse_name, bin_location, on_hand, reserved, hold, safety_stock, damaged, incoming, in_transit)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, 0, 0, 0)
           ON DUPLICATE KEY UPDATE
             bin_location = VALUES(bin_location),
             on_hand = VALUES(on_hand),
             safety_stock = VALUES(safety_stock)`,
          [
            balId,
            params.tenantId,
            prod.id,
            prod.sku,
            prod.name,
            wh.id,
            wh.name,
            String(m.binLocation || 'IMP-01').slice(0, 64),
            qty,
            Number(m.safetyStock || 0),
          ],
        );
        await writeLedgerEntry(conn, {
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
        });
      } else if (params.module === 'orders') {
        const prod = m.product as Product;
        const qty = Number(m.quantity);
        const unitPrice = Number(m.unitPrice);
        const ordId = generateId('ord');
        await conn.execute(
          `INSERT INTO sales_orders
             (id, tenant_id, order_number, external_order_id, channel_code, external_status, internal_status, payment_status, fulfilment_mode, customer_name, destination_city, total_amount, items_count, dispatched_units, total_units, line_items, created_by)
           VALUES (?, ?, ?, ?, ?, 'Imported CSV', 'NEW', ?, 'OWN', ?, ?, ?, 1, 0, ?, ?, ?)`,
          [
            ordId,
            params.tenantId,
            `ORD-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`,
            String(m.externalOrderId).slice(0, 128),
            String(m.channelCode),
            String(m.paymentStatus || 'PAID'),
            String(m.customerName).slice(0, 120),
            String(m.destinationCity).slice(0, 80),
            Number((qty * unitPrice).toFixed(2)),
            qty,
            JSON.stringify([
              {
                productId: prod.id,
                sku: prod.sku,
                productName: prod.name,
                quantity: qty,
                dispatchedQty: 0,
                unitPrice,
              },
            ]),
            params.uid,
          ],
        );
      }
    }

    const status =
      params.validRows.length === 0 ? 'FAILED' : params.failedCount > 0 ? 'PARTIAL' : 'COMPLETED';

    await conn.execute(
      `INSERT INTO data_jobs
         (id, tenant_id, direction, module, format, file_name, status, total_rows, valid_rows, failed_rows, actor_uid)
       VALUES (?, ?, 'IMPORT', ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        generateId('job'),
        params.tenantId,
        params.module.slice(0, 64),
        params.format,
        params.fileName.slice(0, 200),
        status,
        params.totalRows,
        params.validRows.length,
        params.failedCount,
        params.uid,
      ],
    );
  });
}

export async function updateTenantPlanSql(params: {
  tenantId: string;
  uid: string;
  email: string;
  planId: PlanId;
}) {
  const plan = PLAN_CATALOG[params.planId];
  if (!plan) throw httpError('Invalid plan.');
  await withTransaction(async (conn) => {
    await conn.execute(
      `UPDATE tenants
       SET plan_id = ?, max_users = ?, max_warehouses = ?, max_channels = ?, max_monthly_orders = ?
       WHERE id = ?`,
      [params.planId, plan.maxUsers, plan.maxWarehouses, plan.maxChannels, plan.maxMonthlyOrders, params.tenantId],
    );
    await writeAuditLog(conn, {
      tenantId: params.tenantId,
      action: 'SUBSCRIPTION_UPDATED',
      entityType: 'tenant',
      entityId: params.tenantId,
      summary: `Switched subscription plan to ${plan.label} ($${plan.monthlyPriceUsd}/mo)`,
      actorUid: params.uid,
      actorEmail: params.email,
    });
  });
}

export async function updateMemberRoleSql(params: {
  tenantId: string;
  actorUid: string;
  actorEmail: string;
  memberId: string;
  role: MemberRole;
}) {
  await withTransaction(async (conn) => {
    const [rows] = await conn.execute<RowDataPacket[]>(
      'SELECT email FROM tenant_members WHERE tenant_id = ? AND id = ? LIMIT 1',
      [params.tenantId, params.memberId],
    );
    if (rows.length === 0) throw httpError('Member not found.', 404);
    await conn.execute('UPDATE tenant_members SET role = ? WHERE tenant_id = ? AND id = ?', [
      params.role,
      params.tenantId,
      params.memberId,
    ]);
    await writeAuditLog(conn, {
      tenantId: params.tenantId,
      action: 'MEMBER_ROLE_CHANGED',
      entityType: 'member',
      entityId: params.memberId,
      summary: `Updated ${rows[0].email} role to ${params.role}`,
      actorUid: params.actorUid,
      actorEmail: params.actorEmail,
    });
  });
}

export async function listAllTenantsSuperAdminSql(): Promise<Tenant[]> {
  const [rows] = await getPool().execute<RowDataPacket[]>('SELECT * FROM tenants ORDER BY created_at DESC LIMIT 50');
  return rows.map(mapTenant);
}
