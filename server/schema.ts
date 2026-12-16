import { getPool } from './db.ts';
import { ensureDemoUsersAndWorkspace } from './seedDemo.ts';

const SCHEMA_STATEMENTS: string[] = [
  `CREATE TABLE IF NOT EXISTS users (
    uid VARCHAR(128) NOT NULL PRIMARY KEY,
    email VARCHAR(200) NOT NULL UNIQUE,
    display_name VARCHAR(120) NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    photo_url VARCHAR(500) NULL,
    active_tenant_id VARCHAR(128) NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS admins (
    uid VARCHAR(128) NOT NULL PRIMARY KEY,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS tenants (
    id VARCHAR(128) NOT NULL PRIMARY KEY,
    name VARCHAR(120) NOT NULL,
    slug VARCHAR(80) NOT NULL,
    owner_uid VARCHAR(128) NOT NULL,
    plan_id VARCHAR(24) NOT NULL,
    status VARCHAR(24) NOT NULL,
    currency VARCHAR(6) NOT NULL,
    timezone VARCHAR(64) NOT NULL,
    max_users INT NOT NULL,
    max_warehouses INT NOT NULL,
    max_channels INT NOT NULL,
    max_monthly_orders INT NOT NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS tenant_members (
    id VARCHAR(128) NOT NULL,
    tenant_id VARCHAR(128) NOT NULL,
    uid VARCHAR(128) NOT NULL,
    email VARCHAR(200) NOT NULL,
    display_name VARCHAR(120) NOT NULL,
    role VARCHAR(24) NOT NULL,
    status VARCHAR(24) NOT NULL,
    warehouse_ids JSON NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    PRIMARY KEY (tenant_id, id),
    UNIQUE KEY uq_member_tenant_uid (tenant_id, uid),
    INDEX idx_member_uid (uid)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS warehouses (
    id VARCHAR(128) NOT NULL,
    tenant_id VARCHAR(128) NOT NULL,
    code VARCHAR(32) NOT NULL,
    name VARCHAR(120) NOT NULL,
    type VARCHAR(24) NOT NULL,
    branch VARCHAR(100) NULL,
    city VARCHAR(80) NOT NULL,
    country VARCHAR(64) NOT NULL,
    capacity_units INT NOT NULL,
    zones_count INT NULL,
    bins_count INT NULL,
    picking_strategy VARCHAR(16) NOT NULL,
    status VARCHAR(24) NOT NULL,
    created_by VARCHAR(128) NOT NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    PRIMARY KEY (tenant_id, id),
    INDEX idx_wh_tenant (tenant_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS products (
    id VARCHAR(128) NOT NULL,
    tenant_id VARCHAR(128) NOT NULL,
    sku VARCHAR(64) NOT NULL,
    barcode VARCHAR(64) NULL,
    name VARCHAR(160) NOT NULL,
    category VARCHAR(80) NOT NULL,
    brand VARCHAR(80) NULL,
    unit VARCHAR(24) NOT NULL,
    hsn_code VARCHAR(24) NULL,
    gst_rate DECIMAL(5,2) NULL,
    cost_price DECIMAL(12,2) NOT NULL,
    selling_price DECIMAL(12,2) NOT NULL,
    weight_kg DECIMAL(10,3) NULL,
    reorder_point INT NOT NULL,
    track_batches BOOLEAN NOT NULL DEFAULT FALSE,
    status VARCHAR(24) NOT NULL,
    created_by VARCHAR(128) NOT NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    PRIMARY KEY (tenant_id, id),
    INDEX idx_prod_tenant (tenant_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS inventory_balances (
    id VARCHAR(128) NOT NULL,
    tenant_id VARCHAR(128) NOT NULL,
    product_id VARCHAR(128) NOT NULL,
    sku VARCHAR(64) NOT NULL,
    product_name VARCHAR(160) NOT NULL,
    warehouse_id VARCHAR(128) NOT NULL,
    warehouse_name VARCHAR(120) NOT NULL,
    bin_location VARCHAR(64) NULL,
    on_hand INT NOT NULL DEFAULT 0,
    reserved INT NOT NULL DEFAULT 0,
    hold INT NOT NULL DEFAULT 0,
    safety_stock INT NOT NULL DEFAULT 0,
    damaged INT NOT NULL DEFAULT 0,
    incoming INT NOT NULL DEFAULT 0,
    in_transit INT NOT NULL DEFAULT 0,
    batch_code VARCHAR(64) NULL,
    expiry_date VARCHAR(32) NULL,
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    PRIMARY KEY (tenant_id, id),
    INDEX idx_inv_tenant (tenant_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS inventory_ledger (
    id VARCHAR(128) NOT NULL,
    tenant_id VARCHAR(128) NOT NULL,
    product_id VARCHAR(128) NOT NULL,
    sku VARCHAR(64) NOT NULL,
    warehouse_id VARCHAR(128) NOT NULL,
    movement_type VARCHAR(32) NOT NULL,
    quantity_delta INT NOT NULL,
    balance_after INT NOT NULL,
    reference_type VARCHAR(48) NOT NULL,
    reference_id VARCHAR(128) NOT NULL,
    note VARCHAR(300) NULL,
    actor_uid VARCHAR(128) NOT NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    PRIMARY KEY (tenant_id, id),
    INDEX idx_ledger_created (tenant_id, created_at)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS sales_orders (
    id VARCHAR(128) NOT NULL,
    tenant_id VARCHAR(128) NOT NULL,
    order_number VARCHAR(64) NOT NULL,
    external_order_id VARCHAR(128) NOT NULL,
    channel_code VARCHAR(32) NOT NULL,
    external_status VARCHAR(64) NOT NULL,
    internal_status VARCHAR(32) NOT NULL,
    payment_status VARCHAR(24) NOT NULL,
    warehouse_id VARCHAR(128) NULL,
    fulfilment_mode VARCHAR(24) NOT NULL,
    customer_name VARCHAR(120) NOT NULL,
    destination_city VARCHAR(80) NOT NULL,
    total_amount DECIMAL(12,2) NOT NULL,
    items_count INT NOT NULL,
    dispatched_units INT NOT NULL DEFAULT 0,
    total_units INT NOT NULL,
    line_items JSON NOT NULL,
    created_by VARCHAR(128) NOT NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    PRIMARY KEY (tenant_id, id),
    INDEX idx_orders_created (tenant_id, created_at)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS purchase_orders (
    id VARCHAR(128) NOT NULL,
    tenant_id VARCHAR(128) NOT NULL,
    po_number VARCHAR(64) NOT NULL,
    supplier_name VARCHAR(120) NOT NULL,
    warehouse_id VARCHAR(128) NOT NULL,
    status VARCHAR(32) NOT NULL,
    total_amount DECIMAL(12,2) NOT NULL,
    ordered_units INT NOT NULL,
    received_units INT NOT NULL DEFAULT 0,
    line_items JSON NOT NULL,
    created_by VARCHAR(128) NOT NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    PRIMARY KEY (tenant_id, id),
    INDEX idx_po_created (tenant_id, created_at)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS shipments (
    id VARCHAR(128) NOT NULL,
    tenant_id VARCHAR(128) NOT NULL,
    order_id VARCHAR(128) NOT NULL,
    order_number VARCHAR(64) NOT NULL,
    warehouse_id VARCHAR(128) NOT NULL,
    courier VARCHAR(64) NOT NULL,
    tracking_number VARCHAR(80) NOT NULL,
    fulfilment_type VARCHAR(24) NOT NULL,
    status VARCHAR(32) NOT NULL,
    weight_kg DECIMAL(10,2) NOT NULL,
    shipping_cost DECIMAL(12,2) NOT NULL,
    created_by VARCHAR(128) NOT NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    PRIMARY KEY (tenant_id, id),
    INDEX idx_shp_created (tenant_id, created_at)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS channels (
    id VARCHAR(128) NOT NULL,
    tenant_id VARCHAR(128) NOT NULL,
    channel_code VARCHAR(32) NOT NULL,
    store_name VARCHAR(120) NOT NULL,
    mode VARCHAR(32) NOT NULL,
    status VARCHAR(32) NOT NULL,
    auto_sync_orders BOOLEAN NOT NULL DEFAULT FALSE,
    auto_push_inventory BOOLEAN NOT NULL DEFAULT FALSE,
    mapped_skus_count INT NOT NULL DEFAULT 0,
    last_sync_status VARCHAR(64) NULL,
    created_by VARCHAR(128) NOT NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    PRIMARY KEY (tenant_id, id),
    INDEX idx_ch_tenant (tenant_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS returns_rma (
    id VARCHAR(128) NOT NULL,
    tenant_id VARCHAR(128) NOT NULL,
    rma_number VARCHAR(64) NOT NULL,
    order_id VARCHAR(128) NOT NULL,
    order_number VARCHAR(64) NOT NULL,
    sku VARCHAR(64) NOT NULL,
    product_id VARCHAR(128) NOT NULL,
    warehouse_id VARCHAR(128) NOT NULL,
    quantity INT NOT NULL,
    reason VARCHAR(160) NOT NULL,
    condition_state VARCHAR(24) NOT NULL,
    status VARCHAR(32) NOT NULL,
    refund_amount DECIMAL(12,2) NOT NULL,
    created_by VARCHAR(128) NOT NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    PRIMARY KEY (tenant_id, id),
    INDEX idx_rma_created (tenant_id, created_at)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS data_jobs (
    id VARCHAR(128) NOT NULL,
    tenant_id VARCHAR(128) NOT NULL,
    direction VARCHAR(16) NOT NULL,
    module VARCHAR(64) NOT NULL,
    format VARCHAR(16) NOT NULL,
    file_name VARCHAR(200) NOT NULL,
    status VARCHAR(16) NOT NULL,
    total_rows INT NOT NULL,
    valid_rows INT NOT NULL,
    failed_rows INT NOT NULL,
    actor_uid VARCHAR(128) NOT NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    PRIMARY KEY (tenant_id, id),
    INDEX idx_jobs_created (tenant_id, created_at)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS audit_logs (
    id VARCHAR(128) NOT NULL,
    tenant_id VARCHAR(128) NOT NULL,
    action VARCHAR(80) NOT NULL,
    entity_type VARCHAR(64) NOT NULL,
    entity_id VARCHAR(128) NOT NULL,
    summary VARCHAR(300) NOT NULL,
    actor_uid VARCHAR(128) NOT NULL,
    actor_email VARCHAR(200) NOT NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    PRIMARY KEY (tenant_id, id),
    INDEX idx_audit_created (tenant_id, created_at)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
];

let initialized: Promise<void> | null = null;

export function ensureSchema(): Promise<void> {
  if (!initialized) {
    initialized = (async () => {
      const pool = getPool();
      const [tables] = await pool.query("SHOW TABLES LIKE 'audit_logs'");
      const hasTables = Array.isArray(tables) && tables.length > 0;
      if (!hasTables) {
        for (const sql of SCHEMA_STATEMENTS) {
          await pool.execute(sql);
        }
      }
      await ensureDemoUsersAndWorkspace();
    })().catch((err) => {
      initialized = null;
      throw err;
    });
  }
  return initialized;
}
