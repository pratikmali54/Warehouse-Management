import type { RowDataPacket } from 'mysql2/promise';
import { getPool } from './db.ts';
import { hashPassword } from './auth.ts';
import { seedSampleOperationsDataSql } from './wmsRepo.ts';

export const DEMO_USERS = [
  {
    uid: 'usr_demo_admin',
    email: 'superadmin@meridianwms.io',
    displayName: 'Pratik Mali (Super Admin)',
    password: 'Admin@1234',
    role: 'owner' as const,
    isSuperAdmin: true,
  },
  {
    uid: 'usr_demo_operator',
    email: 'operator@meridianwms.io',
    displayName: 'Aarav Mehta (Ops Manager)',
    password: 'Operator@1234',
    role: 'manager' as const,
    isSuperAdmin: false,
  },
];

const DEMO_TENANT_ID = 'ten_meridian_demo';

export async function ensureDemoUsersAndWorkspace(): Promise<void> {
  const pool = getPool();
  const [existing] = await pool.execute<RowDataPacket[]>(
    "SELECT uid FROM users WHERE uid = 'usr_demo_admin' LIMIT 1",
  );
  if (existing.length > 0) return;

  for (const u of DEMO_USERS) {
    await pool.execute(
      `INSERT IGNORE INTO users (uid, email, display_name, password_hash, active_tenant_id)
       VALUES (?, ?, ?, ?, ?)`,
      [u.uid, u.email, u.displayName, hashPassword(u.password), DEMO_TENANT_ID],
    );
    if (u.isSuperAdmin) {
      await pool.execute('INSERT IGNORE INTO admins (uid) VALUES (?)', [u.uid]);
    }
  }

  await pool.execute(
    `INSERT IGNORE INTO tenants
       (id, name, slug, owner_uid, plan_id, status, currency, timezone, max_users, max_warehouses, max_channels, max_monthly_orders)
     VALUES (?, 'Meridian Global Logistics', 'meridian-global-logistics', 'usr_demo_admin', 'enterprise', 'active', 'USD', 'Asia/Kolkata', 200, 50, 50, 500000)`,
    [DEMO_TENANT_ID],
  );

  for (const u of DEMO_USERS) {
    await pool.execute(
      `INSERT IGNORE INTO tenant_members (id, tenant_id, uid, email, display_name, role, status, warehouse_ids)
       VALUES (?, ?, ?, ?, ?, ?, 'active', '[]')`,
      [`${DEMO_TENANT_ID}__${u.uid}`, DEMO_TENANT_ID, u.uid, u.email, u.displayName, u.role],
    );
  }

  const [whRows] = await pool.execute<RowDataPacket[]>(
    'SELECT id FROM warehouses WHERE tenant_id = ? LIMIT 1',
    [DEMO_TENANT_ID],
  );
  if (whRows.length === 0) {
    await seedSampleOperationsDataSql({
      tenantId: DEMO_TENANT_ID,
      uid: 'usr_demo_admin',
      email: 'superadmin@meridianwms.io',
    });
  }
}
