import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase.ts';
import { generateId, generateSlug, sanitizeId } from '../lib/format.ts';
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
} from '../types/domain.ts';

export async function syncUserProfile(
  uid: string,
  email: string,
  displayName: string,
  photoUrl?: string,
) {
  const userRef = doc(db, 'users', uid);
  try {
    const snap = await getDoc(userRef);
    if (!snap.exists()) {
      await setDoc(userRef, {
        uid,
        email: email.slice(0, 200),
        displayName: (displayName || email.split('@')[0] || 'Operator').slice(0, 120),
        ...(photoUrl ? { photoUrl: photoUrl.slice(0, 500) } : {}),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(userRef, {
        displayName: (displayName || email.split('@')[0] || 'Operator').slice(0, 120),
        ...(photoUrl ? { photoUrl: photoUrl.slice(0, 500) } : {}),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}`);
  }
}

export async function listUserWorkspaces(uid: string): Promise<UserWorkspaceRef[]> {
  const path = `users/${uid}/workspaces`;
  try {
    const q = query(collection(db, path), where('uid', '==', uid), limit(25));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<UserWorkspaceRef, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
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
  const cleanOrgName = params.orgName.trim();
  if (cleanOrgName.length < 2) {
    throw new Error('Organization name must be at least 2 characters.');
  }
  const tenantId = generateId('ten');
  const plan = PLAN_CATALOG[params.planId];
  const batch = writeBatch(db);

  const tenantRef = doc(db, 'tenants', tenantId);
  const memberRef = doc(db, 'tenants', tenantId, 'members', params.uid);
  const workspaceIndexRef = doc(db, 'users', params.uid, 'workspaces', tenantId);
  const userRef = doc(db, 'users', params.uid);
  const auditRef = doc(db, 'tenants', tenantId, 'auditLogs', generateId('aud'));

  batch.set(tenantRef, {
    id: tenantId,
    name: params.orgName.trim().slice(0, 120),
    slug: generateSlug(params.orgName),
    ownerUid: params.uid,
    planId: params.planId,
    status: params.planId === 'starter' ? 'trial' : 'active',
    currency: params.currency.slice(0, 6),
    timezone: params.timezone.slice(0, 64),
    maxUsers: plan.maxUsers,
    maxWarehouses: plan.maxWarehouses,
    maxChannels: plan.maxChannels,
    maxMonthlyOrders: plan.maxMonthlyOrders,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(memberRef, {
    tenantId,
    uid: params.uid,
    email: params.email.slice(0, 200),
    displayName: (params.displayName || params.email).slice(0, 120),
    role: 'owner',
    status: 'active',
    warehouseIds: [],
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(workspaceIndexRef, {
    uid: params.uid,
    tenantId,
    tenantName: params.orgName.trim().slice(0, 120),
    role: 'owner',
    planId: params.planId,
    createdAt: serverTimestamp(),
  });

  batch.update(userRef, {
    activeTenantId: tenantId,
    updatedAt: serverTimestamp(),
  });

  batch.set(auditRef, {
    tenantId,
    action: 'TENANT_CREATED',
    entityType: 'tenant',
    entityId: tenantId,
    summary: `Workspace ${params.orgName.trim()} provisioned on ${plan.label} plan`,
    actorUid: params.uid,
    actorEmail: params.email.slice(0, 200),
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return tenantId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `tenants/${tenantId}`);
  }
}

export async function seedSampleOperationsData(params: {
  tenantId: string;
  uid: string;
  email: string;
}) {
  const { tenantId, uid, email } = params;
  const batch = writeBatch(db);

  const wh1 = 'wh_mum_central';
  const wh2 = 'wh_blr_south';
  const wh3 = 'wh_3pl_delhivery';

  const warehouses: Array<Omit<Warehouse, 'id' | 'createdAt' | 'updatedAt'>> = [
    {
      tenantId,
      code: 'MUM-01',
      name: 'Mumbai Central Fulfilment Hub',
      type: 'own',
      branch: 'West India HQ',
      city: 'Mumbai',
      country: 'India',
      capacityUnits: 45000,
      zonesCount: 6,
      binsCount: 320,
      pickingStrategy: 'WAVE',
      status: 'active',
      createdBy: uid,
    },
    {
      tenantId,
      code: 'BLR-02',
      name: 'Bengaluru Tech Park Spoke',
      type: 'own',
      branch: 'South Operations',
      city: 'Bengaluru',
      country: 'India',
      capacityUnits: 24000,
      zonesCount: 4,
      binsCount: 160,
      pickingStrategy: 'FIFO',
      status: 'active',
      createdBy: uid,
    },
    {
      tenantId,
      code: '3PL-DEL',
      name: 'Delhivery National 3PL Node',
      type: '3pl',
      branch: 'North 3PL Partner',
      city: 'Gurugram',
      country: 'India',
      capacityUnits: 30000,
      zonesCount: 3,
      binsCount: 140,
      pickingStrategy: 'FEFO',
      status: 'active',
      createdBy: uid,
    },
  ];

  warehouses.forEach((w, idx) => {
    const id = [wh1, wh2, wh3][idx];
    batch.set(doc(db, 'tenants', tenantId, 'warehouses', id), {
      ...w,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  });

  const products: Array<{ id: string; data: Omit<Product, 'id' | 'createdAt' | 'updatedAt'> }> = [
    {
      id: 'prod_anc_headphone',
      data: {
        tenantId,
        sku: 'AUD-ANC-901',
        barcode: '8901234560011',
        name: 'Acoustic Studio ANC Headphones',
        category: 'Audio Hardware',
        brand: 'Kestrel Audio',
        unit: 'PCS',
        hsnCode: '85183000',
        gstRate: 18,
        costPrice: 68,
        sellingPrice: 149,
        weightKg: 0.42,
        reorderPoint: 35,
        trackBatches: true,
        status: 'active',
        createdBy: uid,
      },
    },
    {
      id: 'prod_usbc_dock',
      data: {
        tenantId,
        sku: 'CON-TB4-210',
        barcode: '8901234560028',
        name: 'Thunderbolt 4 Pro Workstation Dock',
        category: 'Connectivity',
        brand: 'Meridian Gear',
        unit: 'PCS',
        hsnCode: '84718000',
        gstRate: 18,
        costPrice: 112,
        sellingPrice: 229,
        weightKg: 0.65,
        reorderPoint: 20,
        trackBatches: false,
        status: 'active',
        createdBy: uid,
      },
    },
    {
      id: 'prod_mech_kbd',
      data: {
        tenantId,
        sku: 'INP-KBD-75A',
        barcode: '8901234560035',
        name: 'Low-Profile Aluminum Mechanical Keyboard',
        category: 'Peripherals',
        brand: 'Meridian Gear',
        unit: 'PCS',
        hsnCode: '84716029',
        gstRate: 18,
        costPrice: 54,
        sellingPrice: 119,
        weightKg: 0.85,
        reorderPoint: 25,
        trackBatches: false,
        status: 'active',
        createdBy: uid,
      },
    },
    {
      id: 'prod_gan_charger',
      data: {
        tenantId,
        sku: 'PWR-GAN-140',
        barcode: '8901234560042',
        name: '140W GaN Dual-Port Power Adapter',
        category: 'Power & Charging',
        brand: 'VoltCore',
        unit: 'PCS',
        hsnCode: '85044090',
        gstRate: 18,
        costPrice: 29,
        sellingPrice: 69,
        weightKg: 0.28,
        reorderPoint: 50,
        trackBatches: true,
        status: 'active',
        createdBy: uid,
      },
    },
    {
      id: 'prod_stand_alu',
      data: {
        tenantId,
        sku: 'ERG-STD-440',
        barcode: '8901234560059',
        name: 'Machined Alloy Laptop Riser',
        category: 'Ergonomics',
        brand: 'Meridian Gear',
        unit: 'PCS',
        hsnCode: '76169990',
        gstRate: 18,
        costPrice: 24,
        sellingPrice: 59,
        weightKg: 1.15,
        reorderPoint: 30,
        trackBatches: false,
        status: 'active',
        createdBy: uid,
      },
    },
  ];

  products.forEach(({ id, data }) => {
    batch.set(doc(db, 'tenants', tenantId, 'products', id), {
      ...data,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  });

  const balances: Array<{ id: string; data: Omit<InventoryBalance, 'id' | 'updatedAt'> }> = [
    {
      id: `${wh1}__prod_anc_headphone`,
      data: {
        tenantId,
        productId: 'prod_anc_headphone',
        sku: 'AUD-ANC-901',
        productName: 'Acoustic Studio ANC Headphones',
        warehouseId: wh1,
        warehouseName: 'Mumbai Central Fulfilment Hub',
        binLocation: 'A-04-B2',
        onHand: 180,
        reserved: 18,
        hold: 4,
        safetyStock: 20,
        damaged: 2,
        incoming: 60,
        inTransit: 0,
        batchCode: 'BCH-2026-11',
        expiryDate: '2028-11-30',
      },
    },
    {
      id: `${wh2}__prod_anc_headphone`,
      data: {
        tenantId,
        productId: 'prod_anc_headphone',
        sku: 'AUD-ANC-901',
        productName: 'Acoustic Studio ANC Headphones',
        warehouseId: wh2,
        warehouseName: 'Bengaluru Tech Park Spoke',
        binLocation: 'S-01-A4',
        onHand: 42,
        reserved: 6,
        hold: 0,
        safetyStock: 10,
        damaged: 0,
        incoming: 0,
        inTransit: 15,
        batchCode: 'BCH-2026-11',
        expiryDate: '2028-11-30',
      },
    },
    {
      id: `${wh1}__prod_usbc_dock`,
      data: {
        tenantId,
        productId: 'prod_usbc_dock',
        sku: 'CON-TB4-210',
        productName: 'Thunderbolt 4 Pro Workstation Dock',
        warehouseId: wh1,
        warehouseName: 'Mumbai Central Fulfilment Hub',
        binLocation: 'B-02-C1',
        onHand: 74,
        reserved: 8,
        hold: 0,
        safetyStock: 10,
        damaged: 1,
        incoming: 0,
        inTransit: 0,
      },
    },
    {
      id: `${wh3}__prod_mech_kbd`,
      data: {
        tenantId,
        productId: 'prod_mech_kbd',
        sku: 'INP-KBD-75A',
        productName: 'Low-Profile Aluminum Mechanical Keyboard',
        warehouseId: wh3,
        warehouseName: 'Delhivery National 3PL Node',
        binLocation: '3PL-Z2-19',
        onHand: 110,
        reserved: 12,
        hold: 0,
        safetyStock: 15,
        damaged: 0,
        incoming: 40,
        inTransit: 0,
      },
    },
    {
      id: `${wh1}__prod_gan_charger`,
      data: {
        tenantId,
        productId: 'prod_gan_charger',
        sku: 'PWR-GAN-140',
        productName: '140W GaN Dual-Port Power Adapter',
        warehouseId: wh1,
        warehouseName: 'Mumbai Central Fulfilment Hub',
        binLocation: 'C-08-A1',
        onHand: 48,
        reserved: 10,
        hold: 2,
        safetyStock: 15,
        damaged: 0,
        incoming: 120,
        inTransit: 0,
        batchCode: 'BCH-2026-09',
        expiryDate: '2027-02-15',
      },
    },
    {
      id: `${wh2}__prod_stand_alu`,
      data: {
        tenantId,
        productId: 'prod_stand_alu',
        sku: 'ERG-STD-440',
        productName: 'Machined Alloy Laptop Riser',
        warehouseId: wh2,
        warehouseName: 'Bengaluru Tech Park Spoke',
        binLocation: 'S-04-B3',
        onHand: 95,
        reserved: 4,
        hold: 0,
        safetyStock: 10,
        damaged: 0,
        incoming: 0,
        inTransit: 0,
      },
    },
  ];

  balances.forEach(({ id, data }) => {
    batch.set(doc(db, 'tenants', tenantId, 'inventory', id), {
      ...data,
      updatedAt: serverTimestamp(),
    });
  });

  const channels: Array<{ id: string; data: Omit<ChannelConnection, 'id' | 'createdAt' | 'updatedAt'> }> = [
    {
      id: 'ch_shopify_d2c',
      data: {
        tenantId,
        channelCode: 'shopify',
        storeName: 'Meridian Direct D2C Store',
        mode: 'sandbox_adapter',
        status: 'connected',
        autoSyncOrders: true,
        autoPushInventory: true,
        mappedSkusCount: 5,
        lastSyncStatus: 'Synced 5 SKUs and 2 orders',
        createdBy: uid,
      },
    },
    {
      id: 'ch_amazon_in',
      data: {
        tenantId,
        channelCode: 'amazon',
        storeName: 'Amazon IN Seller Central',
        mode: 'sandbox_adapter',
        status: 'connected',
        autoSyncOrders: true,
        autoPushInventory: true,
        mappedSkusCount: 4,
        lastSyncStatus: 'SP-API inventory feed healthy',
        createdBy: uid,
      },
    },
    {
      id: 'ch_meesho_csv',
      data: {
        tenantId,
        channelCode: 'meesho',
        storeName: 'Meesho Partner Catalog',
        mode: 'csv_fallback',
        status: 'pending_approval',
        autoSyncOrders: false,
        autoPushInventory: false,
        mappedSkusCount: 2,
        lastSyncStatus: 'CSV fallback active pending partner key',
        createdBy: uid,
      },
    },
  ];

  channels.forEach(({ id, data }) => {
    batch.set(doc(db, 'tenants', tenantId, 'channels', id), {
      ...data,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  });

  const orders: Array<{ id: string; data: Omit<SalesOrder, 'id' | 'createdAt' | 'updatedAt'> }> = [
    {
      id: 'ord_demo_1001',
      data: {
        tenantId,
        orderNumber: 'ORD-2026-1001',
        externalOrderId: 'SHP-994012',
        channelCode: 'shopify',
        externalStatus: 'Unfulfilled',
        internalStatus: 'RESERVED',
        paymentStatus: 'PAID',
        warehouseId: wh1,
        fulfilmentMode: 'OWN',
        customerName: 'Aarav Mehta',
        destinationCity: 'Pune',
        totalAmount: 378,
        itemsCount: 2,
        dispatchedUnits: 0,
        totalUnits: 2,
        lineItems: [
          { productId: 'prod_anc_headphone', sku: 'AUD-ANC-901', productName: 'Acoustic Studio ANC Headphones', quantity: 1, dispatchedQty: 0, unitPrice: 149 },
          { productId: 'prod_usbc_dock', sku: 'CON-TB4-210', productName: 'Thunderbolt 4 Pro Workstation Dock', quantity: 1, dispatchedQty: 0, unitPrice: 229 },
        ],
        createdBy: uid,
      },
    },
    {
      id: 'ord_demo_1002',
      data: {
        tenantId,
        orderNumber: 'ORD-2026-1002',
        externalOrderId: 'AMZ-408-7712',
        channelCode: 'amazon',
        externalStatus: 'Unshipped',
        internalStatus: 'NEW',
        paymentStatus: 'PAID',
        fulfilmentMode: 'OWN',
        customerName: 'Neha Kulkarni',
        destinationCity: 'Hyderabad',
        totalAmount: 207,
        itemsCount: 1,
        dispatchedUnits: 0,
        totalUnits: 3,
        lineItems: [
          { productId: 'prod_gan_charger', sku: 'PWR-GAN-140', productName: '140W GaN Dual-Port Power Adapter', quantity: 3, dispatchedQty: 0, unitPrice: 69 },
        ],
        createdBy: uid,
      },
    },
    {
      id: 'ord_demo_1003',
      data: {
        tenantId,
        orderNumber: 'ORD-2026-1003',
        externalOrderId: 'SHP-994088',
        channelCode: 'shopify',
        externalStatus: 'Fulfilled',
        internalStatus: 'IN_TRANSIT',
        paymentStatus: 'PAID',
        warehouseId: wh3,
        fulfilmentMode: '3PL',
        customerName: 'Rohan Kapoor',
        destinationCity: 'New Delhi',
        totalAmount: 238,
        itemsCount: 1,
        dispatchedUnits: 2,
        totalUnits: 2,
        lineItems: [
          { productId: 'prod_mech_kbd', sku: 'INP-KBD-75A', productName: 'Low-Profile Aluminum Mechanical Keyboard', quantity: 2, dispatchedQty: 2, unitPrice: 119 },
        ],
        createdBy: uid,
      },
    },
  ];

  orders.forEach(({ id, data }) => {
    batch.set(doc(db, 'tenants', tenantId, 'orders', id), {
      ...data,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  });

  batch.set(doc(db, 'tenants', tenantId, 'purchaseOrders', 'po_demo_501'), {
    tenantId,
    poNumber: 'PO-2026-501',
    supplierName: 'Shenzhen Acoustics Precision Ltd',
    warehouseId: wh1,
    status: 'APPROVED',
    totalAmount: 7560,
    orderedUnits: 180,
    receivedUnits: 0,
    lineItems: [
      { productId: 'prod_anc_headphone', sku: 'AUD-ANC-901', productName: 'Acoustic Studio ANC Headphones', orderedQty: 60, receivedQty: 0, unitCost: 68 },
      { productId: 'prod_gan_charger', sku: 'PWR-GAN-140', productName: '140W GaN Dual-Port Power Adapter', orderedQty: 120, receivedQty: 0, unitCost: 29 },
    ],
    createdBy: uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'tenants', tenantId, 'shipments', 'shp_demo_801'), {
    tenantId,
    orderId: 'ord_demo_1003',
    orderNumber: 'ORD-2026-1003',
    warehouseId: wh3,
    courier: 'Delhivery Express',
    trackingNumber: 'DLV-984220118',
    fulfilmentType: '3PL',
    status: 'IN_TRANSIT',
    weightKg: 1.7,
    shippingCost: 9.5,
    createdBy: uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'tenants', tenantId, 'returns', 'rma_demo_301'), {
    tenantId,
    rmaNumber: 'RMA-2026-301',
    orderId: 'ord_demo_1003',
    orderNumber: 'ORD-2026-1003',
    sku: 'INP-KBD-75A',
    productId: 'prod_mech_kbd',
    warehouseId: wh3,
    quantity: 1,
    reason: 'Ordered wrong switch layout',
    condition: 'PENDING',
    status: 'PICKUP_SCHEDULED',
    refundAmount: 119,
    createdBy: uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'tenants', tenantId, 'ledger', generateId('led')), {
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
    createdAt: serverTimestamp(),
  });

  batch.set(doc(db, 'tenants', tenantId, 'auditLogs', generateId('aud')), {
    tenantId,
    action: 'SAMPLE_WORKSPACE_SEEDED',
    entityType: 'tenant',
    entityId: tenantId,
    summary: 'Loaded sample multi-warehouse operations dataset (3 warehouses, 5 SKUs, 3 channels, 3 orders)',
    actorUid: uid,
    actorEmail: email.slice(0, 200),
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `tenants/${tenantId}`);
  }
}

export async function fetchTenantBundle(tenantId: string) {
  try {
    const [
      tenantSnap,
      membersSnap,
      warehousesSnap,
      productsSnap,
      inventorySnap,
      ledgerSnap,
      ordersSnap,
      poSnap,
      shipmentsSnap,
      channelsSnap,
      returnsSnap,
      jobsSnap,
      auditSnap,
    ] = await Promise.all([
      getDoc(doc(db, 'tenants', tenantId)),
      getDocs(query(collection(db, 'tenants', tenantId, 'members'), where('tenantId', '==', tenantId), limit(100))),
      getDocs(query(collection(db, 'tenants', tenantId, 'warehouses'), where('tenantId', '==', tenantId), limit(100))),
      getDocs(query(collection(db, 'tenants', tenantId, 'products'), where('tenantId', '==', tenantId), limit(200))),
      getDocs(query(collection(db, 'tenants', tenantId, 'inventory'), where('tenantId', '==', tenantId), limit(300))),
      getDocs(query(collection(db, 'tenants', tenantId, 'ledger'), where('tenantId', '==', tenantId), orderBy('createdAt', 'desc'), limit(200))),
      getDocs(query(collection(db, 'tenants', tenantId, 'orders'), where('tenantId', '==', tenantId), orderBy('createdAt', 'desc'), limit(200))),
      getDocs(query(collection(db, 'tenants', tenantId, 'purchaseOrders'), where('tenantId', '==', tenantId), orderBy('createdAt', 'desc'), limit(100))),
      getDocs(query(collection(db, 'tenants', tenantId, 'shipments'), where('tenantId', '==', tenantId), orderBy('createdAt', 'desc'), limit(150))),
      getDocs(query(collection(db, 'tenants', tenantId, 'channels'), where('tenantId', '==', tenantId), limit(50))),
      getDocs(query(collection(db, 'tenants', tenantId, 'returns'), where('tenantId', '==', tenantId), orderBy('createdAt', 'desc'), limit(100))),
      getDocs(query(collection(db, 'tenants', tenantId, 'dataJobs'), where('tenantId', '==', tenantId), orderBy('createdAt', 'desc'), limit(50))),
      getDocs(query(collection(db, 'tenants', tenantId, 'auditLogs'), where('tenantId', '==', tenantId), orderBy('createdAt', 'desc'), limit(100))),
    ]);

    return {
      tenant: tenantSnap.exists() ? ({ id: tenantSnap.id, ...tenantSnap.data() } as Tenant) : null,
      members: membersSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<TenantMember, 'id'>) })),
      warehouses: warehousesSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Warehouse, 'id'>) })),
      products: productsSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Product, 'id'>) })),
      inventory: inventorySnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<InventoryBalance, 'id'>) })),
      ledger: ledgerSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<StockLedgerEntry, 'id'>) })),
      orders: ordersSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SalesOrder, 'id'>) })),
      purchaseOrders: poSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PurchaseOrder, 'id'>) })),
      shipments: shipmentsSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Shipment, 'id'>) })),
      channels: channelsSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ChannelConnection, 'id'>) })),
      returns: returnsSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ReturnRequest, 'id'>) })),
      dataJobs: jobsSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<DataOperationJob, 'id'>) })),
      auditLogs: auditSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AuditLog, 'id'>) })),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `tenants/${tenantId}`);
  }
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
  if (params.currentCount >= params.tenant.maxWarehouses) {
    throw new Error(
      `Subscription limit reached: ${params.tenant.planId.toUpperCase()} plan allows up to ${params.tenant.maxWarehouses} warehouses.`,
    );
  }
  const warehouseId = sanitizeId(`wh_${params.code}_${Date.now().toString(36)}`);
  const batch = writeBatch(db);
  batch.set(doc(db, 'tenants', params.tenant.id, 'warehouses', warehouseId), {
    tenantId: params.tenant.id,
    code: params.code.trim().toUpperCase().slice(0, 32),
    name: params.name.trim().slice(0, 120),
    type: params.type,
    branch: (params.branch || 'Primary Branch').trim().slice(0, 100),
    city: params.city.trim().slice(0, 80),
    country: params.country.trim().slice(0, 64),
    capacityUnits: Math.max(100, Number(params.capacityUnits) || 10000),
    zonesCount: 4,
    binsCount: 120,
    pickingStrategy: params.pickingStrategy,
    status: 'active',
    createdBy: params.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'tenants', params.tenant.id, 'auditLogs', generateId('aud')), {
    tenantId: params.tenant.id,
    action: 'WAREHOUSE_CREATED',
    entityType: 'warehouse',
    entityId: warehouseId,
    summary: `Created ${params.type.toUpperCase()} warehouse ${params.name} (${params.code})`,
    actorUid: params.uid,
    actorEmail: params.email.slice(0, 200),
    createdAt: serverTimestamp(),
  });
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `tenants/${params.tenant.id}/warehouses/${warehouseId}`);
  }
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
  const productId = sanitizeId(`prod_${params.sku}_${Date.now().toString(36)}`);
  const batch = writeBatch(db);

  batch.set(doc(db, 'tenants', params.tenantId, 'products', productId), {
    tenantId: params.tenantId,
    sku: params.sku.trim().toUpperCase().slice(0, 64),
    ...(params.barcode ? { barcode: params.barcode.trim().slice(0, 64) } : {}),
    name: params.name.trim().slice(0, 160),
    category: params.category.trim().slice(0, 80),
    ...(params.brand ? { brand: params.brand.trim().slice(0, 80) } : {}),
    unit: params.unit.trim().toUpperCase().slice(0, 24),
    costPrice: Math.max(0, Number(params.costPrice) || 0),
    sellingPrice: Math.max(0, Number(params.sellingPrice) || 0),
    reorderPoint: Math.max(0, Number(params.reorderPoint) || 10),
    trackBatches: false,
    status: 'active',
    createdBy: params.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  if (params.warehouse && (params.openingStock ?? 0) >= 0) {
    const qty = Math.max(0, Math.floor(params.openingStock || 0));
    const balId = sanitizeId(`${params.warehouse.id}__${productId}`);
    batch.set(doc(db, 'tenants', params.tenantId, 'inventory', balId), {
      tenantId: params.tenantId,
      productId,
      sku: params.sku.trim().toUpperCase().slice(0, 64),
      productName: params.name.trim().slice(0, 160),
      warehouseId: params.warehouse.id,
      warehouseName: params.warehouse.name.slice(0, 120),
      binLocation: (params.binLocation || 'A-01-A1').slice(0, 64),
      onHand: qty,
      reserved: 0,
      hold: 0,
      safetyStock: Math.min(qty, Math.max(0, Math.floor(params.reorderPoint * 0.25))),
      damaged: 0,
      incoming: 0,
      inTransit: 0,
      updatedAt: serverTimestamp(),
    });
    if (qty > 0) {
      batch.set(doc(db, 'tenants', params.tenantId, 'ledger', generateId('led')), {
        tenantId: params.tenantId,
        productId,
        sku: params.sku.trim().toUpperCase().slice(0, 64),
        warehouseId: params.warehouse.id,
        movementType: 'RECEIPT',
        quantityDelta: qty,
        balanceAfter: qty,
        referenceType: 'OPENING_STOCK',
        referenceId: productId,
        note: 'Initial SKU opening balance',
        actorUid: params.uid,
        createdAt: serverTimestamp(),
      });
    }
  }

  batch.set(doc(db, 'tenants', params.tenantId, 'auditLogs', generateId('aud')), {
    tenantId: params.tenantId,
    action: 'PRODUCT_CREATED',
    entityType: 'product',
    entityId: productId,
    summary: `Added SKU ${params.sku.toUpperCase()} (${params.name})`,
    actorUid: params.uid,
    actorEmail: params.email.slice(0, 200),
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `tenants/${params.tenantId}/products/${productId}`);
  }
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
  const balanceId = sanitizeId(`${params.warehouse.id}__${params.product.id}`);
  const balanceRef = doc(db, 'tenants', params.tenantId, 'inventory', balanceId);
  const ledgerRef = doc(db, 'tenants', params.tenantId, 'ledger', generateId('led'));
  const auditRef = doc(db, 'tenants', params.tenantId, 'auditLogs', generateId('aud'));

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(balanceRef);
      const prev = snap.exists()
        ? (snap.data() as InventoryBalance)
        : {
            tenantId: params.tenantId,
            productId: params.product.id,
            sku: params.product.sku,
            productName: params.product.name,
            warehouseId: params.warehouse.id,
            warehouseName: params.warehouse.name,
            binLocation: params.binLocation || 'A-01-A1',
            onHand: 0,
            reserved: 0,
            hold: 0,
            safetyStock: 0,
            damaged: 0,
            incoming: 0,
            inTransit: 0,
          };

      let nextOnHand = prev.onHand;
      let nextHold = prev.hold;
      let nextDamaged = prev.damaged;

      if (params.movementType === 'DAMAGE') {
        const moveQty = Math.abs(params.delta);
        if (prev.onHand - prev.reserved < moveQty) {
          throw new Error(`Insufficient unreserved stock (${prev.onHand - prev.reserved}) to mark ${moveQty} damaged.`);
        }
        nextOnHand = prev.onHand - moveQty;
        nextDamaged = prev.damaged + moveQty;
      } else {
        nextOnHand = prev.onHand + params.delta;
        if (nextOnHand < prev.reserved + prev.hold) {
          throw new Error(
            `Adjustment rejected: resulting On Hand (${nextOnHand}) cannot drop below Reserved + Hold (${prev.reserved + prev.hold}).`,
          );
        }
      }

      if (snap.exists()) {
        tx.update(balanceRef, {
          onHand: nextOnHand,
          hold: nextHold,
          damaged: nextDamaged,
          ...(params.binLocation ? { binLocation: params.binLocation.slice(0, 64) } : {}),
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.set(balanceRef, {
          tenantId: params.tenantId,
          productId: params.product.id,
          sku: params.product.sku,
          productName: params.product.name,
          warehouseId: params.warehouse.id,
          warehouseName: params.warehouse.name,
          binLocation: (params.binLocation || 'A-01-A1').slice(0, 64),
          onHand: nextOnHand,
          reserved: 0,
          hold: 0,
          safetyStock: 0,
          damaged: nextDamaged,
          incoming: 0,
          inTransit: 0,
          updatedAt: serverTimestamp(),
        });
      }

      tx.set(ledgerRef, {
        tenantId: params.tenantId,
        productId: params.product.id,
        sku: params.product.sku,
        warehouseId: params.warehouse.id,
        movementType: params.movementType,
        quantityDelta: params.delta,
        balanceAfter: nextOnHand,
        referenceType: 'MANUAL_ADJUSTMENT',
        referenceId: balanceId,
        note: params.note.slice(0, 300),
        actorUid: params.uid,
        createdAt: serverTimestamp(),
      });

      tx.set(auditRef, {
        tenantId: params.tenantId,
        action: `INVENTORY_${params.movementType}`,
        entityType: 'inventory',
        entityId: balanceId,
        summary: `${params.product.sku} @ ${params.warehouse.code}: ${params.delta >= 0 ? '+' : ''}${params.delta} (${params.note})`,
        actorUid: params.uid,
        actorEmail: params.email.slice(0, 200),
        createdAt: serverTimestamp(),
      });
    });
  } catch (error) {
    if (error instanceof Error && (error.message.includes('Insufficient') || error.message.includes('Adjustment rejected'))) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `tenants/${params.tenantId}/inventory/${balanceId}`);
  }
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
  if (params.fromWarehouse.id === params.toWarehouse.id) {
    throw new Error('Source and destination warehouses must be different.');
  }
  const qty = Math.max(1, Math.floor(params.quantity));
  const fromId = sanitizeId(`${params.fromWarehouse.id}__${params.product.id}`);
  const toId = sanitizeId(`${params.toWarehouse.id}__${params.product.id}`);
  const fromRef = doc(db, 'tenants', params.tenantId, 'inventory', fromId);
  const toRef = doc(db, 'tenants', params.tenantId, 'inventory', toId);
  const transferRefId = generateId('trf');

  try {
    await runTransaction(db, async (tx) => {
      const fromSnap = await tx.get(fromRef);
      const toSnap = await tx.get(toRef);
      if (!fromSnap.exists()) {
        throw new Error(`No inventory record for ${params.product.sku} in ${params.fromWarehouse.name}.`);
      }
      const fromBal = fromSnap.data() as InventoryBalance;
      const available = computeAvailableStock(fromBal);
      if (available < qty) {
        throw new Error(`Insufficient available stock in ${params.fromWarehouse.code}. Available: ${available}, Requested: ${qty}.`);
      }

      const nextFromOnHand = fromBal.onHand - qty;
      tx.update(fromRef, {
        onHand: nextFromOnHand,
        updatedAt: serverTimestamp(),
      });

      if (toSnap.exists()) {
        const toBal = toSnap.data() as InventoryBalance;
        tx.update(toRef, {
          onHand: params.immediateReceive ? toBal.onHand + qty : toBal.onHand,
          inTransit: params.immediateReceive ? toBal.inTransit : toBal.inTransit + qty,
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.set(toRef, {
          tenantId: params.tenantId,
          productId: params.product.id,
          sku: params.product.sku,
          productName: params.product.name,
          warehouseId: params.toWarehouse.id,
          warehouseName: params.toWarehouse.name,
          binLocation: 'RCV-DOCK-1',
          onHand: params.immediateReceive ? qty : 0,
          reserved: 0,
          hold: 0,
          safetyStock: 0,
          damaged: 0,
          incoming: 0,
          inTransit: params.immediateReceive ? 0 : qty,
          updatedAt: serverTimestamp(),
        });
      }

      tx.set(doc(db, 'tenants', params.tenantId, 'ledger', generateId('led')), {
        tenantId: params.tenantId,
        productId: params.product.id,
        sku: params.product.sku,
        warehouseId: params.fromWarehouse.id,
        movementType: 'TRANSFER_OUT',
        quantityDelta: -qty,
        balanceAfter: nextFromOnHand,
        referenceType: 'STOCK_TRANSFER',
        referenceId: transferRefId,
        note: `Transfer to ${params.toWarehouse.code}`,
        actorUid: params.uid,
        createdAt: serverTimestamp(),
      });

      if (params.immediateReceive) {
        const prevToOnHand = toSnap.exists() ? (toSnap.data() as InventoryBalance).onHand : 0;
        tx.set(doc(db, 'tenants', params.tenantId, 'ledger', generateId('led')), {
          tenantId: params.tenantId,
          productId: params.product.id,
          sku: params.product.sku,
          warehouseId: params.toWarehouse.id,
          movementType: 'TRANSFER_IN',
          quantityDelta: qty,
          balanceAfter: prevToOnHand + qty,
          referenceType: 'STOCK_TRANSFER',
          referenceId: transferRefId,
          note: `Received from ${params.fromWarehouse.code}`,
          actorUid: params.uid,
          createdAt: serverTimestamp(),
        });
      }

      tx.set(doc(db, 'tenants', params.tenantId, 'auditLogs', generateId('aud')), {
        tenantId: params.tenantId,
        action: 'STOCK_TRANSFER',
        entityType: 'inventory',
        entityId: transferRefId,
        summary: `Transferred ${qty} x ${params.product.sku} from ${params.fromWarehouse.code} to ${params.toWarehouse.code} (${params.immediateReceive ? 'Received' : 'In-Transit'})`,
        actorUid: params.uid,
        actorEmail: params.email.slice(0, 200),
        createdAt: serverTimestamp(),
      });
    });
  } catch (error) {
    if (error instanceof Error && (error.message.includes('Insufficient') || error.message.includes('No inventory'))) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `tenants/${params.tenantId}/inventory`);
  }
}

export async function receiveInTransitStockAtomic(params: {
  tenantId: string;
  uid: string;
  email: string;
  balance: InventoryBalance;
}) {
  if (params.balance.inTransit <= 0) return;
  const balRef = doc(db, 'tenants', params.tenantId, 'inventory', params.balance.id);
  const qty = params.balance.inTransit;
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(balRef);
      if (!snap.exists()) return;
      const cur = snap.data() as InventoryBalance;
      const move = cur.inTransit;
      if (move <= 0) return;
      const nextOnHand = cur.onHand + move;
      tx.update(balRef, {
        onHand: nextOnHand,
        inTransit: 0,
        updatedAt: serverTimestamp(),
      });
      tx.set(doc(db, 'tenants', params.tenantId, 'ledger', generateId('led')), {
        tenantId: params.tenantId,
        productId: cur.productId,
        sku: cur.sku,
        warehouseId: cur.warehouseId,
        movementType: 'TRANSFER_IN',
        quantityDelta: move,
        balanceAfter: nextOnHand,
        referenceType: 'IN_TRANSIT_RECEIPT',
        referenceId: params.balance.id,
        note: `Received ${qty} in-transit units into ${cur.warehouseName}`,
        actorUid: params.uid,
        createdAt: serverTimestamp(),
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `tenants/${params.tenantId}/inventory/${params.balance.id}`);
  }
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
  // Deduplication check: same external order on same channel cannot be imported twice
  const duplicate = params.existingOrders.find(
    (o) =>
      o.externalOrderId.toLowerCase() === params.externalOrderId.trim().toLowerCase() &&
      o.channelCode === params.channelCode,
  );
  if (duplicate) {
    throw new Error(
      `Duplicate order blocked: External ID ${params.externalOrderId} from ${params.channelCode.toUpperCase()} already exists as ${duplicate.orderNumber}.`,
    );
  }

  const orderId = generateId('ord');
  const orderNumber = `ORD-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
  const totalUnits = params.lineItems.reduce((sum, li) => sum + li.quantity, 0);
  const totalAmount = params.lineItems.reduce((sum, li) => sum + li.quantity * li.unitPrice, 0);

  const batch = writeBatch(db);
  batch.set(doc(db, 'tenants', params.tenantId, 'orders', orderId), {
    tenantId: params.tenantId,
    orderNumber,
    externalOrderId: params.externalOrderId.trim().slice(0, 128),
    channelCode: params.channelCode,
    externalStatus: params.channelCode === 'manual' ? 'Confirmed' : 'Unfulfilled',
    internalStatus: 'NEW',
    paymentStatus: params.paymentStatus,
    fulfilmentMode: params.fulfilmentMode,
    customerName: params.customerName.trim().slice(0, 120),
    destinationCity: params.destinationCity.trim().slice(0, 80),
    totalAmount: Number(totalAmount.toFixed(2)),
    itemsCount: params.lineItems.length,
    dispatchedUnits: 0,
    totalUnits,
    lineItems: params.lineItems,
    createdBy: params.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'tenants', params.tenantId, 'auditLogs', generateId('aud')), {
    tenantId: params.tenantId,
    action: 'ORDER_CREATED',
    entityType: 'order',
    entityId: orderId,
    summary: `Normalized order ${orderNumber} (${params.channelCode.toUpperCase()} · ${params.externalOrderId})`,
    actorUid: params.uid,
    actorEmail: params.email.slice(0, 200),
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return orderNumber;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `tenants/${params.tenantId}/orders/${orderId}`);
  }
}

export async function allocateAndReserveOrderAtomic(params: {
  tenantId: string;
  uid: string;
  email: string;
  order: SalesOrder;
  warehouse: Warehouse;
}) {
  if (!['NEW', 'VALIDATED', 'ON_HOLD'].includes(params.order.internalStatus)) {
    throw new Error(`Order ${params.order.orderNumber} is already ${params.order.internalStatus}.`);
  }
  const orderRef = doc(db, 'tenants', params.tenantId, 'orders', params.order.id);

  try {
    await runTransaction(db, async (tx) => {
      const orderSnap = await tx.get(orderRef);
      if (!orderSnap.exists()) throw new Error('Order not found.');
      const currentOrder = orderSnap.data() as SalesOrder;
      if (!['NEW', 'VALIDATED', 'ON_HOLD'].includes(currentOrder.internalStatus)) {
        throw new Error('Order state changed concurrently.');
      }

      const balReads = await Promise.all(
        currentOrder.lineItems.map(async (li) => {
          const balId = sanitizeId(`${params.warehouse.id}__${li.productId}`);
          const ref = doc(db, 'tenants', params.tenantId, 'inventory', balId);
          const snap = await tx.get(ref);
          return { li, balId, ref, snap };
        }),
      );

      for (const item of balReads) {
        if (!item.snap.exists()) {
          throw new Error(`SKU ${item.li.sku} has no inventory in ${params.warehouse.name}.`);
        }
        const bal = item.snap.data() as InventoryBalance;
        const available = computeAvailableStock(bal);
        if (available < item.li.quantity) {
          throw new Error(
            `Oversell protection triggered for ${item.li.sku} in ${params.warehouse.code}: Available ${available}, Required ${item.li.quantity}.`,
          );
        }
      }

      for (const item of balReads) {
        const bal = item.snap.data() as InventoryBalance;
        tx.update(item.ref, {
          reserved: bal.reserved + item.li.quantity,
          updatedAt: serverTimestamp(),
        });
        tx.set(doc(db, 'tenants', params.tenantId, 'ledger', generateId('led')), {
          tenantId: params.tenantId,
          productId: item.li.productId,
          sku: item.li.sku,
          warehouseId: params.warehouse.id,
          movementType: 'RESERVE',
          quantityDelta: item.li.quantity,
          balanceAfter: bal.onHand,
          referenceType: 'SALES_ORDER',
          referenceId: params.order.id,
          note: `Atomic reservation for ${currentOrder.orderNumber}`,
          actorUid: params.uid,
          createdAt: serverTimestamp(),
        });
      }

      tx.update(orderRef, {
        warehouseId: params.warehouse.id,
        fulfilmentMode: params.warehouse.type === '3pl' ? '3PL' : params.warehouse.type === 'marketplace' ? 'MARKETPLACE' : 'OWN',
        internalStatus: 'RESERVED',
        updatedAt: serverTimestamp(),
      });

      tx.set(doc(db, 'tenants', params.tenantId, 'auditLogs', generateId('aud')), {
        tenantId: params.tenantId,
        action: 'ORDER_RESERVED',
        entityType: 'order',
        entityId: params.order.id,
        summary: `Reserved ${currentOrder.totalUnits} units for ${currentOrder.orderNumber} in ${params.warehouse.code}`,
        actorUid: params.uid,
        actorEmail: params.email.slice(0, 200),
        createdAt: serverTimestamp(),
      });
    });
  } catch (error) {
    if (error instanceof Error && (error.message.includes('Oversell') || error.message.includes('SKU ') || error.message.includes('already'))) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, `tenants/${params.tenantId}/orders/${params.order.id}`);
  }
}

export async function advanceOrderFulfilmentStage(params: {
  tenantId: string;
  uid: string;
  email: string;
  order: SalesOrder;
  nextStatus: OrderInternalStatus;
}) {
  const orderRef = doc(db, 'tenants', params.tenantId, 'orders', params.order.id);
  try {
    await updateDoc(orderRef, {
      internalStatus: params.nextStatus,
      updatedAt: serverTimestamp(),
    });
    await setDoc(doc(db, 'tenants', params.tenantId, 'auditLogs', generateId('aud')), {
      tenantId: params.tenantId,
      action: 'ORDER_STAGE_UPDATED',
      entityType: 'order',
      entityId: params.order.id,
      summary: `${params.order.orderNumber} moved to ${params.nextStatus}`,
      actorUid: params.uid,
      actorEmail: params.email.slice(0, 200),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `tenants/${params.tenantId}/orders/${params.order.id}`);
  }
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
  const remaining = params.order.totalUnits - params.order.dispatchedUnits;
  if (remaining <= 0) {
    throw new Error(`Order ${params.order.orderNumber} has already been fully dispatched.`);
  }
  if (!params.order.warehouseId) {
    throw new Error('Allocate and reserve a warehouse before dispatching.');
  }
  const qtyToDispatch = Math.min(remaining, Math.max(1, Math.floor(params.dispatchUnitsNow)));
  const orderRef = doc(db, 'tenants', params.tenantId, 'orders', params.order.id);
  const shipmentId = generateId('shp');

  try {
    await runTransaction(db, async (tx) => {
      const orderSnap = await tx.get(orderRef);
      if (!orderSnap.exists()) throw new Error('Order not found.');
      const curOrder = orderSnap.data() as SalesOrder;
      const curRemaining = curOrder.totalUnits - curOrder.dispatchedUnits;
      if (curRemaining <= 0) throw new Error('Order already dispatched.');

      const balReads = await Promise.all(
        curOrder.lineItems.map(async (li) => {
          const balId = sanitizeId(`${curOrder.warehouseId}__${li.productId}`);
          const ref = doc(db, 'tenants', params.tenantId, 'inventory', balId);
          const snap = await tx.get(ref);
          return { li, balId, ref, snap };
        }),
      );

      let unitsLeftToAllocate = qtyToDispatch;
      for (const item of balReads) {
        if (unitsLeftToAllocate <= 0) break;
        const itemRemaining = item.li.quantity - item.li.dispatchedQty;
        if (itemRemaining <= 0) continue;
        const take = Math.min(itemRemaining, unitsLeftToAllocate);
        unitsLeftToAllocate -= take;

        if (item.snap.exists()) {
          const bal = item.snap.data() as InventoryBalance;
          const nextOnHand = Math.max(0, bal.onHand - take);
          const nextReserved = Math.max(0, bal.reserved - take);
          tx.update(item.ref, {
            onHand: nextOnHand,
            reserved: nextReserved,
            updatedAt: serverTimestamp(),
          });
          tx.set(doc(db, 'tenants', params.tenantId, 'ledger', generateId('led')), {
            tenantId: params.tenantId,
            productId: item.li.productId,
            sku: item.li.sku,
            warehouseId: curOrder.warehouseId!,
            movementType: 'DISPATCH',
            quantityDelta: -take,
            balanceAfter: nextOnHand,
            referenceType: 'SHIPMENT',
            referenceId: shipmentId,
            note: `Dispatched ${take} units for ${curOrder.orderNumber} via ${params.courier}`,
            actorUid: params.uid,
            createdAt: serverTimestamp(),
          });
        }
      }

      const nextDispatched = curOrder.dispatchedUnits + qtyToDispatch;
      const isFull = nextDispatched >= curOrder.totalUnits;

      tx.update(orderRef, {
        dispatchedUnits: nextDispatched,
        internalStatus: isFull ? 'DISPATCHED' : 'PARTIALLY_FULFILLED',
        externalStatus: isFull ? 'Fulfilled' : 'Partially Fulfilled',
        updatedAt: serverTimestamp(),
      });

      tx.set(doc(db, 'tenants', params.tenantId, 'shipments', shipmentId), {
        tenantId: params.tenantId,
        orderId: params.order.id,
        orderNumber: curOrder.orderNumber,
        warehouseId: curOrder.warehouseId!,
        courier: params.courier.trim().slice(0, 64),
        trackingNumber: params.trackingNumber.trim().slice(0, 80),
        fulfilmentType: curOrder.fulfilmentMode,
        status: 'DISPATCHED',
        weightKg: Number((qtyToDispatch * 0.6).toFixed(2)),
        shippingCost: Math.max(0, Number(params.shippingCost) || 0),
        createdBy: params.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      tx.set(doc(db, 'tenants', params.tenantId, 'auditLogs', generateId('aud')), {
        tenantId: params.tenantId,
        action: isFull ? 'ORDER_DISPATCHED' : 'ORDER_PARTIAL_DISPATCH',
        entityType: 'shipment',
        entityId: shipmentId,
        summary: `Dispatched ${qtyToDispatch}/${curOrder.totalUnits} units for ${curOrder.orderNumber} (${params.trackingNumber})`,
        actorUid: params.uid,
        actorEmail: params.email.slice(0, 200),
        createdAt: serverTimestamp(),
      });
    });
  } catch (error) {
    if (error instanceof Error && (error.message.includes('already') || error.message.includes('Allocate'))) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `tenants/${params.tenantId}/shipments/${shipmentId}`);
  }
}

export async function cancelOrderAtomic(params: {
  tenantId: string;
  uid: string;
  email: string;
  order: SalesOrder;
}) {
  if (['DELIVERED', 'CANCELLED', 'RETURNED'].includes(params.order.internalStatus)) {
    throw new Error(`Order ${params.order.orderNumber} cannot be cancelled from ${params.order.internalStatus}.`);
  }
  const orderRef = doc(db, 'tenants', params.tenantId, 'orders', params.order.id);

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(orderRef);
      if (!snap.exists()) return;
      const cur = snap.data() as SalesOrder;
      const hadReservation =
        Boolean(cur.warehouseId) &&
        ['RESERVED', 'PICKING', 'PACKED', 'PARTIALLY_FULFILLED'].includes(cur.internalStatus);

      if (hadReservation && cur.warehouseId) {
        const balReads = await Promise.all(
          cur.lineItems.map(async (li) => {
            const balId = sanitizeId(`${cur.warehouseId}__${li.productId}`);
            const ref = doc(db, 'tenants', params.tenantId, 'inventory', balId);
            const balSnap = await tx.get(ref);
            return { li, ref, balSnap };
          }),
        );
        for (const item of balReads) {
          const releaseQty = Math.max(0, item.li.quantity - item.li.dispatchedQty);
          if (releaseQty > 0 && item.balSnap.exists()) {
            const bal = item.balSnap.data() as InventoryBalance;
            tx.update(item.ref, {
              reserved: Math.max(0, bal.reserved - releaseQty),
              updatedAt: serverTimestamp(),
            });
            tx.set(doc(db, 'tenants', params.tenantId, 'ledger', generateId('led')), {
              tenantId: params.tenantId,
              productId: item.li.productId,
              sku: item.li.sku,
              warehouseId: cur.warehouseId!,
              movementType: 'RELEASE',
              quantityDelta: releaseQty,
              balanceAfter: bal.onHand,
              referenceType: 'ORDER_CANCELLED',
              referenceId: params.order.id,
              note: `Released reservation on cancellation of ${cur.orderNumber}`,
              actorUid: params.uid,
              createdAt: serverTimestamp(),
            });
          }
        }
      }

      tx.update(orderRef, {
        internalStatus: 'CANCELLED',
        externalStatus: 'Cancelled',
        updatedAt: serverTimestamp(),
      });

      tx.set(doc(db, 'tenants', params.tenantId, 'auditLogs', generateId('aud')), {
        tenantId: params.tenantId,
        action: 'ORDER_CANCELLED',
        entityType: 'order',
        entityId: params.order.id,
        summary: `Cancelled ${cur.orderNumber} and released reserved stock`,
        actorUid: params.uid,
        actorEmail: params.email.slice(0, 200),
        createdAt: serverTimestamp(),
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `tenants/${params.tenantId}/orders/${params.order.id}`);
  }
}

export async function createPurchaseOrderRecord(params: {
  tenantId: string;
  uid: string;
  email: string;
  supplierName: string;
  warehouseId: string;
  lineItems: PurchaseOrderLineItem[];
}) {
  const poId = generateId('po');
  const poNumber = `PO-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 900)}`;
  const orderedUnits = params.lineItems.reduce((s, l) => s + l.orderedQty, 0);
  const totalAmount = params.lineItems.reduce((s, l) => s + l.orderedQty * l.unitCost, 0);

  const batch = writeBatch(db);
  batch.set(doc(db, 'tenants', params.tenantId, 'purchaseOrders', poId), {
    tenantId: params.tenantId,
    poNumber,
    supplierName: params.supplierName.trim().slice(0, 120),
    warehouseId: params.warehouseId,
    status: 'APPROVED',
    totalAmount: Number(totalAmount.toFixed(2)),
    orderedUnits,
    receivedUnits: 0,
    lineItems: params.lineItems,
    createdBy: params.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'tenants', params.tenantId, 'auditLogs', generateId('aud')), {
    tenantId: params.tenantId,
    action: 'PO_CREATED',
    entityType: 'purchaseOrder',
    entityId: poId,
    summary: `Issued ${poNumber} to ${params.supplierName} (${orderedUnits} units)`,
    actorUid: params.uid,
    actorEmail: params.email.slice(0, 200),
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `tenants/${params.tenantId}/purchaseOrders/${poId}`);
  }
}

export async function receivePurchaseOrderAtomic(params: {
  tenantId: string;
  uid: string;
  email: string;
  po: PurchaseOrder;
  warehouse: Warehouse;
  receiveQtyNow: number;
}) {
  const remaining = params.po.orderedUnits - params.po.receivedUnits;
  if (remaining <= 0) {
    throw new Error(`${params.po.poNumber} is already fully received.`);
  }
  const qtyToReceive = Math.min(remaining, Math.max(1, Math.floor(params.receiveQtyNow)));
  const poRef = doc(db, 'tenants', params.tenantId, 'purchaseOrders', params.po.id);

  try {
    await runTransaction(db, async (tx) => {
      const poSnap = await tx.get(poRef);
      if (!poSnap.exists()) throw new Error('Purchase order not found.');
      const curPo = poSnap.data() as PurchaseOrder;
      const curRem = curPo.orderedUnits - curPo.receivedUnits;
      if (curRem <= 0) throw new Error('PO already received.');

      const balReads = await Promise.all(
        curPo.lineItems.map(async (li) => {
          const balId = sanitizeId(`${curPo.warehouseId}__${li.productId}`);
          const ref = doc(db, 'tenants', params.tenantId, 'inventory', balId);
          const snap = await tx.get(ref);
          return { li, balId, ref, snap };
        }),
      );

      let left = qtyToReceive;
      const updatedItems: PurchaseOrderLineItem[] = [];

      for (const item of balReads) {
        const lineRem = item.li.orderedQty - item.li.receivedQty;
        const take = Math.min(lineRem, Math.max(0, left));
        left -= take;
        updatedItems.push({ ...item.li, receivedQty: item.li.receivedQty + take });

        if (take > 0) {
          const prevOnHand = item.snap.exists() ? (item.snap.data() as InventoryBalance).onHand : 0;
          const nextOnHand = prevOnHand + take;

          if (item.snap.exists()) {
            const curBal = item.snap.data() as InventoryBalance;
            tx.update(item.ref, {
              onHand: nextOnHand,
              incoming: Math.max(0, curBal.incoming - take),
              updatedAt: serverTimestamp(),
            });
          } else {
            tx.set(item.ref, {
              tenantId: params.tenantId,
              productId: item.li.productId,
              sku: item.li.sku,
              productName: item.li.productName,
              warehouseId: curPo.warehouseId,
              warehouseName: params.warehouse.name,
              binLocation: 'RCV-STAGE-1',
              onHand: nextOnHand,
              reserved: 0,
              hold: 0,
              safetyStock: 0,
              damaged: 0,
              incoming: 0,
              inTransit: 0,
              updatedAt: serverTimestamp(),
            });
          }

          tx.set(doc(db, 'tenants', params.tenantId, 'ledger', generateId('led')), {
            tenantId: params.tenantId,
            productId: item.li.productId,
            sku: item.li.sku,
            warehouseId: curPo.warehouseId,
            movementType: 'RECEIPT',
            quantityDelta: take,
            balanceAfter: nextOnHand,
            referenceType: 'GRN',
            referenceId: params.po.id,
            note: `Goods Receipt against ${curPo.poNumber}`,
            actorUid: params.uid,
            createdAt: serverTimestamp(),
          });
        }
      }

      const nextReceived = curPo.receivedUnits + qtyToReceive;
      const isFull = nextReceived >= curPo.orderedUnits;

      tx.update(poRef, {
        receivedUnits: nextReceived,
        lineItems: updatedItems,
        status: isFull ? 'FULLY_RECEIVED' : 'PARTIALLY_RECEIVED',
        updatedAt: serverTimestamp(),
      });

      tx.set(doc(db, 'tenants', params.tenantId, 'auditLogs', generateId('aud')), {
        tenantId: params.tenantId,
        action: 'GRN_POSTED',
        entityType: 'purchaseOrder',
        entityId: params.po.id,
        summary: `Posted GRN for ${curPo.poNumber}: +${qtyToReceive} units into ${params.warehouse.code}`,
        actorUid: params.uid,
        actorEmail: params.email.slice(0, 200),
        createdAt: serverTimestamp(),
      });
    });
  } catch (error) {
    if (error instanceof Error && error.message.includes('already')) throw error;
    handleFirestoreError(error, OperationType.UPDATE, `tenants/${params.tenantId}/purchaseOrders/${params.po.id}`);
  }
}

export async function updateShipmentStatusRecord(params: {
  tenantId: string;
  uid: string;
  email: string;
  shipment: Shipment;
  status: ShipmentStatus;
}) {
  const batch = writeBatch(db);
  batch.update(doc(db, 'tenants', params.tenantId, 'shipments', params.shipment.id), {
    status: params.status,
    updatedAt: serverTimestamp(),
  });
  if (params.status === 'DELIVERED') {
    batch.update(doc(db, 'tenants', params.tenantId, 'orders', params.shipment.orderId), {
      internalStatus: 'DELIVERED',
      externalStatus: 'Delivered',
      updatedAt: serverTimestamp(),
    });
  }
  batch.set(doc(db, 'tenants', params.tenantId, 'auditLogs', generateId('aud')), {
    tenantId: params.tenantId,
    action: 'SHIPMENT_STATUS_UPDATED',
    entityType: 'shipment',
    entityId: params.shipment.id,
    summary: `Shipment ${params.shipment.trackingNumber} updated to ${params.status}`,
    actorUid: params.uid,
    actorEmail: params.email.slice(0, 200),
    createdAt: serverTimestamp(),
  });
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `tenants/${params.tenantId}/shipments/${params.shipment.id}`);
  }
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
  if (params.currentCount >= params.tenant.maxChannels) {
    throw new Error(
      `Subscription limit reached: ${params.tenant.planId.toUpperCase()} plan allows up to ${params.tenant.maxChannels} sales channels.`,
    );
  }
  const channelId = sanitizeId(`ch_${params.channelCode}_${Date.now().toString(36)}`);
  const batch = writeBatch(db);
  batch.set(doc(db, 'tenants', params.tenant.id, 'channels', channelId), {
    tenantId: params.tenant.id,
    channelCode: params.channelCode,
    storeName: params.storeName.trim().slice(0, 120),
    mode: params.mode,
    status: params.channelCode === 'meesho' && params.mode === 'csv_fallback' ? 'pending_approval' : 'connected',
    autoSyncOrders: params.mode !== 'csv_fallback',
    autoPushInventory: params.mode !== 'csv_fallback',
    mappedSkusCount: 0,
    lastSyncStatus: 'Adapter configured · Ready for sync',
    createdBy: params.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'tenants', params.tenant.id, 'auditLogs', generateId('aud')), {
    tenantId: params.tenant.id,
    action: 'CHANNEL_CONNECTED',
    entityType: 'channel',
    entityId: channelId,
    summary: `Connected ${params.channelCode.toUpperCase()} channel (${params.storeName})`,
    actorUid: params.uid,
    actorEmail: params.email.slice(0, 200),
    createdAt: serverTimestamp(),
  });
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `tenants/${params.tenant.id}/channels/${channelId}`);
  }
}

export async function triggerChannelSyncRecord(params: {
  tenantId: string;
  uid: string;
  email: string;
  channel: ChannelConnection;
  mappedCount: number;
}) {
  const ref = doc(db, 'tenants', params.tenantId, 'channels', params.channel.id);
  try {
    await updateDoc(ref, {
      mappedSkusCount: params.mappedCount,
      lastSyncStatus: `Synced ${params.mappedCount} SKUs at ${new Date().toLocaleTimeString()}`,
      updatedAt: serverTimestamp(),
    });
    await setDoc(doc(db, 'tenants', params.tenantId, 'auditLogs', generateId('aud')), {
      tenantId: params.tenantId,
      action: 'CHANNEL_SYNC_COMPLETED',
      entityType: 'channel',
      entityId: params.channel.id,
      summary: `Synchronized ${params.mappedCount} SKUs with ${params.channel.storeName}`,
      actorUid: params.uid,
      actorEmail: params.email.slice(0, 200),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `tenants/${params.tenantId}/channels/${params.channel.id}`);
  }
}

export async function processReturnDispositionAtomic(params: {
  tenantId: string;
  uid: string;
  email: string;
  rma: ReturnRequest;
  condition: Exclude<ReturnCondition, 'PENDING'>;
  warehouseName: string;
}) {
  const rmaRef = doc(db, 'tenants', params.tenantId, 'returns', params.rma.id);
  const balId = sanitizeId(`${params.rma.warehouseId}__${params.rma.productId}`);
  const balRef = doc(db, 'tenants', params.tenantId, 'inventory', balId);

  try {
    await runTransaction(db, async (tx) => {
      const balSnap = await tx.get(balRef);
      const prevOnHand = balSnap.exists() ? (balSnap.data() as InventoryBalance).onHand : 0;
      const prevDamaged = balSnap.exists() ? (balSnap.data() as InventoryBalance).damaged : 0;
      const isSellable = params.condition === 'SELLABLE';
      const nextOnHand = isSellable ? prevOnHand + params.rma.quantity : prevOnHand;
      const nextDamaged = isSellable ? prevDamaged : prevDamaged + params.rma.quantity;

      if (balSnap.exists()) {
        tx.update(balRef, {
          onHand: nextOnHand,
          damaged: nextDamaged,
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.set(balRef, {
          tenantId: params.tenantId,
          productId: params.rma.productId,
          sku: params.rma.sku,
          productName: params.rma.sku,
          warehouseId: params.rma.warehouseId,
          warehouseName: params.warehouseName,
          binLocation: 'RMA-INSP-1',
          onHand: nextOnHand,
          reserved: 0,
          hold: 0,
          safetyStock: 0,
          damaged: nextDamaged,
          incoming: 0,
          inTransit: 0,
          updatedAt: serverTimestamp(),
        });
      }

      tx.update(rmaRef, {
        condition: params.condition,
        status: isSellable ? 'RESTOCKED' : 'DAMAGED_DISPOSED',
        updatedAt: serverTimestamp(),
      });

      tx.set(doc(db, 'tenants', params.tenantId, 'ledger', generateId('led')), {
        tenantId: params.tenantId,
        productId: params.rma.productId,
        sku: params.rma.sku,
        warehouseId: params.rma.warehouseId,
        movementType: isSellable ? 'RETURN_RESTOCK' : 'DAMAGE',
        quantityDelta: isSellable ? params.rma.quantity : 0,
        balanceAfter: nextOnHand,
        referenceType: 'RMA_INSPECTION',
        referenceId: params.rma.id,
        note: `${params.rma.rmaNumber} inspected as ${params.condition}`,
        actorUid: params.uid,
        createdAt: serverTimestamp(),
      });

      tx.set(doc(db, 'tenants', params.tenantId, 'auditLogs', generateId('aud')), {
        tenantId: params.tenantId,
        action: 'RMA_DISPOSITIONED',
        entityType: 'return',
        entityId: params.rma.id,
        summary: `${params.rma.rmaNumber} marked ${params.condition} (${params.rma.quantity} x ${params.rma.sku})`,
        actorUid: params.uid,
        actorEmail: params.email.slice(0, 200),
        createdAt: serverTimestamp(),
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `tenants/${params.tenantId}/returns/${params.rma.id}`);
  }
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
  const jobId = generateId('job');
  try {
    await setDoc(doc(db, 'tenants', params.tenantId, 'dataJobs', jobId), {
      tenantId: params.tenantId,
      direction: params.direction,
      module: params.module.slice(0, 64),
      format: params.format,
      fileName: params.fileName.slice(0, 200),
      status: params.status,
      totalRows: params.totalRows,
      validRows: params.validRows,
      failedRows: params.failedRows,
      actorUid: params.uid,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `tenants/${params.tenantId}/dataJobs/${jobId}`);
  }
}

export async function updateTenantPlan(params: {
  tenantId: string;
  uid: string;
  email: string;
  planId: PlanId;
}) {
  const plan = PLAN_CATALOG[params.planId];
  const batch = writeBatch(db);
  batch.update(doc(db, 'tenants', params.tenantId), {
    planId: params.planId,
    maxUsers: plan.maxUsers,
    maxWarehouses: plan.maxWarehouses,
    maxChannels: plan.maxChannels,
    maxMonthlyOrders: plan.maxMonthlyOrders,
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'users', params.uid, 'workspaces', params.tenantId), {
    planId: params.planId,
  });
  batch.set(doc(db, 'tenants', params.tenantId, 'auditLogs', generateId('aud')), {
    tenantId: params.tenantId,
    action: 'SUBSCRIPTION_UPDATED',
    entityType: 'tenant',
    entityId: params.tenantId,
    summary: `Switched subscription plan to ${plan.label} ($${plan.monthlyPriceUsd}/mo)`,
    actorUid: params.uid,
    actorEmail: params.email.slice(0, 200),
    createdAt: serverTimestamp(),
  });
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `tenants/${params.tenantId}`);
  }
}

export async function updateMemberRoleRecord(params: {
  tenantId: string;
  actorUid: string;
  actorEmail: string;
  member: TenantMember;
  role: MemberRole;
}) {
  const batch = writeBatch(db);
  batch.update(doc(db, 'tenants', params.tenantId, 'members', params.member.id), {
    role: params.role,
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'tenants', params.tenantId, 'auditLogs', generateId('aud')), {
    tenantId: params.tenantId,
    action: 'MEMBER_ROLE_CHANGED',
    entityType: 'member',
    entityId: params.member.id,
    summary: `Updated ${params.member.email} role to ${params.role}`,
    actorUid: params.actorUid,
    actorEmail: params.actorEmail.slice(0, 200),
    createdAt: serverTimestamp(),
  });
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `tenants/${params.tenantId}/members/${params.member.id}`);
  }
}

export async function listAllTenantsSuperAdmin(): Promise<Tenant[]> {
  try {
    const snap = await getDocs(query(collection(db, 'tenants'), limit(50)));
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Tenant, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'tenants');
  }
}
