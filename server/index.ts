import 'dotenv/config';
import path from 'node:path';
import fs from 'node:fs';
import express, { type NextFunction, type Request, type Response } from 'express';
import type { RowDataPacket } from 'mysql2';
import { getPool } from './db.ts';
import { ensureSchema } from './schema.ts';
import {
  assertTenantRole,
  clearSessionCookie,
  getSessionUser,
  hashPassword,
  isSuperAdminUser,
  requireAuth,
  setSessionCookie,
  verifyPassword,
} from './auth.ts';
import {
  adjustInventoryAtomicSql,
  advanceOrderFulfilmentStageSql,
  allocateAndReserveOrderAtomicSql,
  cancelOrderAtomicSql,
  commitValidatedImportSql,
  connectChannelSql,
  createOrImportOrderAtomicSql,
  createProductWithOpeningStockSql,
  createPurchaseOrderSql,
  createTenantWorkspaceSql,
  createWarehouseSql,
  dispatchOrderAtomicSql,
  fetchTenantBundleSql,
  listAllTenantsSuperAdminSql,
  listUserWorkspacesSql,
  processReturnDispositionAtomicSql,
  receiveInTransitStockAtomicSql,
  receivePurchaseOrderAtomicSql,
  recordDataJobSql,
  seedSampleOperationsDataSql,
  transferStockAtomicSql,
  triggerChannelSyncSql,
  updateMemberRoleSql,
  updateShipmentStatusSql,
  updateTenantPlanSql,
} from './wmsRepo.ts';
import { generateId } from '../src/lib/format.ts';
import type { MemberRole } from '../src/types/domain.ts';

const ALL_ROLES: MemberRole[] = ['owner', 'admin', 'manager', 'operator', 'viewer'];
const OPERATOR_ROLES: MemberRole[] = ['owner', 'admin', 'manager', 'operator'];
const ADMIN_ROLES: MemberRole[] = ['owner', 'admin'];

const app = express();
app.use(express.json({ limit: '5mb' }));

// Ensure MySQL schema exists before handling API requests
app.use('/api', async (_req, res, next) => {
  try {
    await ensureSchema();
    next();
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Database connection error';
    res.status(503).json({ error: `MySQL unavailable: ${msg}` });
  }
});

function route(fn: (req: Request, res: Response) => Promise<void>) {
  return (req: Request, res: Response, next: NextFunction) => {
    fn(req, res).catch(next);
  };
}

// Health check
app.get(
  '/api/health',
  route(async (_req, res) => {
    await getPool().execute('SELECT 1');
    res.json({ ok: true });
  }),
);

// Auth routes
app.get(
  '/api/auth/me',
  route(async (req, res) => {
    const user = await getSessionUser(req);
    res.json({ user });
  }),
);

app.post(
  '/api/auth/register',
  route(async (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase().slice(0, 200);
    const password = String(req.body?.password || '');
    const displayName = String(req.body?.displayName || '').trim().slice(0, 120);

    if (!email || !email.includes('@')) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    if (password.length < 6) {
      res.status(400).json({ error: 'Password must be at least 6 characters.' });
      return;
    }

    const [existing] = await getPool().execute<RowDataPacket[]>(
      'SELECT uid FROM users WHERE email = ? LIMIT 1',
      [email],
    );
    if (existing.length > 0) {
      res.status(409).json({ error: 'An account with this email already exists. Please sign in instead.' });
      return;
    }

    const uid = generateId('usr');
    const name = displayName || email.split('@')[0] || 'Operator';
    const passwordHash = hashPassword(password);

    await getPool().execute(
      'INSERT INTO users (uid, email, display_name, password_hash) VALUES (?, ?, ?, ?)',
      [uid, email, name, passwordHash],
    );

    setSessionCookie(res, uid);
    res.status(201).json({
      user: { uid, email, displayName: name, photoUrl: null },
    });
  }),
);

app.post(
  '/api/auth/login',
  route(async (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');

    if (!email || !password) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }

    const [rows] = await getPool().execute<RowDataPacket[]>(
      'SELECT uid, email, display_name, password_hash, photo_url FROM users WHERE email = ? LIMIT 1',
      [email],
    );
    if (rows.length === 0 || !verifyPassword(password, String(rows[0].password_hash))) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const row = rows[0];
    const uid = String(row.uid);
    setSessionCookie(res, uid);
    res.json({
      user: {
        uid,
        email: String(row.email),
        displayName: String(row.display_name),
        photoUrl: row.photo_url ? String(row.photo_url) : null,
      },
    });
  }),
);

app.post('/api/auth/logout', (_req, res) => {
  clearSessionCookie(res);
  res.json({ ok: true });
});

// Workspaces
app.get(
  '/api/workspaces',
  requireAuth,
  route(async (req, res) => {
    const workspaces = await listUserWorkspacesSql(req.authUser!.uid);
    res.json({ workspaces });
  }),
);

app.post(
  '/api/workspaces',
  requireAuth,
  route(async (req, res) => {
    const user = req.authUser!;
    const tenantId = await createTenantWorkspaceSql({
      uid: user.uid,
      email: user.email,
      displayName: user.displayName,
      orgName: String(req.body?.orgName || ''),
      planId: req.body?.planId,
      currency: String(req.body?.currency || 'USD'),
      timezone: String(req.body?.timezone || 'UTC'),
    });
    res.status(201).json({ tenantId });
  }),
);

// Super Admin
app.get(
  '/api/admin/tenants',
  requireAuth,
  route(async (req, res) => {
    if (!(await isSuperAdminUser(req.authUser!))) {
      res.status(403).json({ error: 'Super Admin access required.' });
      return;
    }
    const tenants = await listAllTenantsSuperAdminSql();
    res.json({ tenants });
  }),
);

// Tenant Bundle & Seed
app.get(
  '/api/tenants/:tenantId/bundle',
  requireAuth,
  route(async (req, res) => {
    const tenantId = String(req.params.tenantId);
    await assertTenantRole(tenantId, req.authUser!.uid, ALL_ROLES);
    const bundle = await fetchTenantBundleSql(tenantId);
    res.json(bundle);
  }),
);

app.post(
  '/api/tenants/:tenantId/seed',
  requireAuth,
  route(async (req, res) => {
    const tenantId = String(req.params.tenantId);
    const user = req.authUser!;
    await assertTenantRole(tenantId, user.uid, OPERATOR_ROLES);
    await seedSampleOperationsDataSql({ tenantId, uid: user.uid, email: user.email });
    res.json({ ok: true });
  }),
);

// Warehouses
app.post(
  '/api/tenants/:tenantId/warehouses',
  requireAuth,
  route(async (req, res) => {
    const tenantId = String(req.params.tenantId);
    const user = req.authUser!;
    await assertTenantRole(tenantId, user.uid, ADMIN_ROLES);
    await createWarehouseSql({
      tenantId,
      uid: user.uid,
      email: user.email,
      code: String(req.body?.code || ''),
      name: String(req.body?.name || ''),
      type: req.body?.type,
      branch: req.body?.branch,
      city: String(req.body?.city || ''),
      country: String(req.body?.country || ''),
      capacityUnits: Number(req.body?.capacityUnits || 10000),
      pickingStrategy: req.body?.pickingStrategy,
    });
    res.status(201).json({ ok: true });
  }),
);

// Products & Inventory
app.post(
  '/api/tenants/:tenantId/products',
  requireAuth,
  route(async (req, res) => {
    const tenantId = String(req.params.tenantId);
    const user = req.authUser!;
    await assertTenantRole(tenantId, user.uid, OPERATOR_ROLES);
    await createProductWithOpeningStockSql({
      tenantId,
      uid: user.uid,
      email: user.email,
      sku: String(req.body?.sku || ''),
      barcode: req.body?.barcode,
      name: String(req.body?.name || ''),
      category: String(req.body?.category || ''),
      brand: req.body?.brand,
      unit: String(req.body?.unit || 'PCS'),
      costPrice: Number(req.body?.costPrice || 0),
      sellingPrice: Number(req.body?.sellingPrice || 0),
      reorderPoint: Number(req.body?.reorderPoint || 10),
      warehouseId: req.body?.warehouseId,
      openingStock: req.body?.openingStock,
      binLocation: req.body?.binLocation,
    });
    res.status(201).json({ ok: true });
  }),
);

app.post(
  '/api/tenants/:tenantId/inventory/adjust',
  requireAuth,
  route(async (req, res) => {
    const tenantId = String(req.params.tenantId);
    const user = req.authUser!;
    await assertTenantRole(tenantId, user.uid, OPERATOR_ROLES);
    await adjustInventoryAtomicSql({
      tenantId,
      uid: user.uid,
      email: user.email,
      productId: String(req.body?.productId || ''),
      warehouseId: String(req.body?.warehouseId || ''),
      movementType: req.body?.movementType,
      delta: Number(req.body?.delta || 0),
      note: String(req.body?.note || ''),
      binLocation: req.body?.binLocation,
    });
    res.json({ ok: true });
  }),
);

app.post(
  '/api/tenants/:tenantId/inventory/transfer',
  requireAuth,
  route(async (req, res) => {
    const tenantId = String(req.params.tenantId);
    const user = req.authUser!;
    await assertTenantRole(tenantId, user.uid, OPERATOR_ROLES);
    await transferStockAtomicSql({
      tenantId,
      uid: user.uid,
      email: user.email,
      productId: String(req.body?.productId || ''),
      fromWarehouseId: String(req.body?.fromWarehouseId || ''),
      toWarehouseId: String(req.body?.toWarehouseId || ''),
      quantity: Number(req.body?.quantity || 0),
      immediateReceive: Boolean(req.body?.immediateReceive),
    });
    res.json({ ok: true });
  }),
);

app.post(
  '/api/tenants/:tenantId/inventory/:balanceId/receive-in-transit',
  requireAuth,
  route(async (req, res) => {
    const tenantId = String(req.params.tenantId);
    const user = req.authUser!;
    await assertTenantRole(tenantId, user.uid, OPERATOR_ROLES);
    await receiveInTransitStockAtomicSql({
      tenantId,
      uid: user.uid,
      balanceId: String(req.params.balanceId),
    });
    res.json({ ok: true });
  }),
);

// Orders
app.post(
  '/api/tenants/:tenantId/orders',
  requireAuth,
  route(async (req, res) => {
    const tenantId = String(req.params.tenantId);
    const user = req.authUser!;
    await assertTenantRole(tenantId, user.uid, OPERATOR_ROLES);
    const orderNumber = await createOrImportOrderAtomicSql({
      tenantId,
      uid: user.uid,
      email: user.email,
      externalOrderId: String(req.body?.externalOrderId || ''),
      channelCode: req.body?.channelCode,
      customerName: String(req.body?.customerName || ''),
      destinationCity: String(req.body?.destinationCity || ''),
      paymentStatus: req.body?.paymentStatus,
      fulfilmentMode: req.body?.fulfilmentMode,
      lineItems: Array.isArray(req.body?.lineItems) ? req.body.lineItems : [],
    });
    res.status(201).json({ orderNumber });
  }),
);

app.post(
  '/api/tenants/:tenantId/orders/:orderId/reserve',
  requireAuth,
  route(async (req, res) => {
    const tenantId = String(req.params.tenantId);
    const user = req.authUser!;
    await assertTenantRole(tenantId, user.uid, OPERATOR_ROLES);
    await allocateAndReserveOrderAtomicSql({
      tenantId,
      uid: user.uid,
      email: user.email,
      orderId: String(req.params.orderId),
      warehouseId: String(req.body?.warehouseId || ''),
    });
    res.json({ ok: true });
  }),
);

app.patch(
  '/api/tenants/:tenantId/orders/:orderId/stage',
  requireAuth,
  route(async (req, res) => {
    const tenantId = String(req.params.tenantId);
    const user = req.authUser!;
    await assertTenantRole(tenantId, user.uid, OPERATOR_ROLES);
    await advanceOrderFulfilmentStageSql({
      tenantId,
      uid: user.uid,
      email: user.email,
      orderId: String(req.params.orderId),
      nextStatus: req.body?.nextStatus,
    });
    res.json({ ok: true });
  }),
);

app.post(
  '/api/tenants/:tenantId/orders/:orderId/dispatch',
  requireAuth,
  route(async (req, res) => {
    const tenantId = String(req.params.tenantId);
    const user = req.authUser!;
    await assertTenantRole(tenantId, user.uid, OPERATOR_ROLES);
    await dispatchOrderAtomicSql({
      tenantId,
      uid: user.uid,
      email: user.email,
      orderId: String(req.params.orderId),
      dispatchUnitsNow: Number(req.body?.dispatchUnitsNow || 1),
      courier: String(req.body?.courier || ''),
      trackingNumber: String(req.body?.trackingNumber || ''),
      shippingCost: Number(req.body?.shippingCost || 0),
    });
    res.json({ ok: true });
  }),
);

app.post(
  '/api/tenants/:tenantId/orders/:orderId/cancel',
  requireAuth,
  route(async (req, res) => {
    const tenantId = String(req.params.tenantId);
    const user = req.authUser!;
    await assertTenantRole(tenantId, user.uid, OPERATOR_ROLES);
    await cancelOrderAtomicSql({
      tenantId,
      uid: user.uid,
      email: user.email,
      orderId: String(req.params.orderId),
    });
    res.json({ ok: true });
  }),
);

// Purchase Orders
app.post(
  '/api/tenants/:tenantId/purchase-orders',
  requireAuth,
  route(async (req, res) => {
    const tenantId = String(req.params.tenantId);
    const user = req.authUser!;
    await assertTenantRole(tenantId, user.uid, OPERATOR_ROLES);
    await createPurchaseOrderSql({
      tenantId,
      uid: user.uid,
      email: user.email,
      supplierName: String(req.body?.supplierName || ''),
      warehouseId: String(req.body?.warehouseId || ''),
      lineItems: Array.isArray(req.body?.lineItems) ? req.body.lineItems : [],
    });
    res.status(201).json({ ok: true });
  }),
);

app.post(
  '/api/tenants/:tenantId/purchase-orders/:poId/receive',
  requireAuth,
  route(async (req, res) => {
    const tenantId = String(req.params.tenantId);
    const user = req.authUser!;
    await assertTenantRole(tenantId, user.uid, OPERATOR_ROLES);
    await receivePurchaseOrderAtomicSql({
      tenantId,
      uid: user.uid,
      email: user.email,
      poId: String(req.params.poId),
      receiveQtyNow: Number(req.body?.receiveQtyNow || 1),
    });
    res.json({ ok: true });
  }),
);

// Shipments
app.patch(
  '/api/tenants/:tenantId/shipments/:shipmentId/status',
  requireAuth,
  route(async (req, res) => {
    const tenantId = String(req.params.tenantId);
    const user = req.authUser!;
    await assertTenantRole(tenantId, user.uid, OPERATOR_ROLES);
    await updateShipmentStatusSql({
      tenantId,
      uid: user.uid,
      email: user.email,
      shipmentId: String(req.params.shipmentId),
      status: req.body?.status,
    });
    res.json({ ok: true });
  }),
);

// Channels
app.post(
  '/api/tenants/:tenantId/channels',
  requireAuth,
  route(async (req, res) => {
    const tenantId = String(req.params.tenantId);
    const user = req.authUser!;
    await assertTenantRole(tenantId, user.uid, ADMIN_ROLES);
    await connectChannelSql({
      tenantId,
      uid: user.uid,
      email: user.email,
      channelCode: req.body?.channelCode,
      storeName: String(req.body?.storeName || ''),
      mode: req.body?.mode,
    });
    res.status(201).json({ ok: true });
  }),
);

app.post(
  '/api/tenants/:tenantId/channels/:channelId/sync',
  requireAuth,
  route(async (req, res) => {
    const tenantId = String(req.params.tenantId);
    const user = req.authUser!;
    await assertTenantRole(tenantId, user.uid, OPERATOR_ROLES);
    await triggerChannelSyncSql({
      tenantId,
      uid: user.uid,
      email: user.email,
      channelId: String(req.params.channelId),
      mappedCount: Number(req.body?.mappedCount || 0),
    });
    res.json({ ok: true });
  }),
);

// Returns & RMA
app.post(
  '/api/tenants/:tenantId/returns/:rmaId/disposition',
  requireAuth,
  route(async (req, res) => {
    const tenantId = String(req.params.tenantId);
    const user = req.authUser!;
    await assertTenantRole(tenantId, user.uid, OPERATOR_ROLES);
    await processReturnDispositionAtomicSql({
      tenantId,
      uid: user.uid,
      email: user.email,
      rmaId: String(req.params.rmaId),
      condition: req.body?.condition,
      warehouseName: String(req.body?.warehouseName || ''),
    });
    res.json({ ok: true });
  }),
);

// Data Jobs & Bulk Import
app.post(
  '/api/tenants/:tenantId/data-jobs',
  requireAuth,
  route(async (req, res) => {
    const tenantId = String(req.params.tenantId);
    const user = req.authUser!;
    await assertTenantRole(tenantId, user.uid, OPERATOR_ROLES);
    await recordDataJobSql({
      tenantId,
      uid: user.uid,
      direction: req.body?.direction,
      module: String(req.body?.module || ''),
      format: req.body?.format,
      fileName: String(req.body?.fileName || ''),
      status: req.body?.status,
      totalRows: Number(req.body?.totalRows || 0),
      validRows: Number(req.body?.validRows || 0),
      failedRows: Number(req.body?.failedRows || 0),
    });
    res.status(201).json({ ok: true });
  }),
);

app.post(
  '/api/tenants/:tenantId/import',
  requireAuth,
  route(async (req, res) => {
    const tenantId = String(req.params.tenantId);
    const user = req.authUser!;
    await assertTenantRole(tenantId, user.uid, OPERATOR_ROLES);
    await commitValidatedImportSql({
      tenantId,
      uid: user.uid,
      module: req.body?.module,
      format: req.body?.format,
      fileName: String(req.body?.fileName || ''),
      totalRows: Number(req.body?.totalRows || 0),
      validRows: Array.isArray(req.body?.validRows) ? req.body.validRows : [],
      failedCount: Number(req.body?.failedCount || 0),
    });
    res.json({ ok: true });
  }),
);

// Plan & Members RBAC
app.patch(
  '/api/tenants/:tenantId/plan',
  requireAuth,
  route(async (req, res) => {
    const tenantId = String(req.params.tenantId);
    const user = req.authUser!;
    await assertTenantRole(tenantId, user.uid, ADMIN_ROLES);
    await updateTenantPlanSql({
      tenantId,
      uid: user.uid,
      email: user.email,
      planId: req.body?.planId,
    });
    res.json({ ok: true });
  }),
);

app.patch(
  '/api/tenants/:tenantId/members/:memberId/role',
  requireAuth,
  route(async (req, res) => {
    const tenantId = String(req.params.tenantId);
    const user = req.authUser!;
    await assertTenantRole(tenantId, user.uid, ADMIN_ROLES);
    await updateMemberRoleSql({
      tenantId,
      actorUid: user.uid,
      actorEmail: user.email,
      memberId: String(req.params.memberId),
      role: req.body?.role,
    });
    res.json({ ok: true });
  }),
);

// Production static files
if (process.env.NODE_ENV === 'production') {
  const distDir = path.resolve(import.meta.dirname, '..', 'dist');
  if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }
}

app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  const status = typeof (err as { status?: number })?.status === 'number' ? (err as { status: number }).status : 500;
  const message = err instanceof Error ? err.message : 'Internal server error';
  if (status >= 500) {
    console.error('[API Error]', err);
  }
  res.status(status).json({ error: message });
});

const port = Number(process.env.API_PORT || (process.env.NODE_ENV === 'production' ? process.env.PORT || 3000 : 3001));
app.listen(port, '0.0.0.0', () => {
  console.log(`Meridian WMS SQL API listening on http://localhost:${port}`);
  void ensureSchema().catch((err) => {
    console.error('[Schema Init Warning]', err instanceof Error ? err.message : err);
  });
});
