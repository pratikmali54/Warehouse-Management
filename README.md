# Meridian WMS — Multi-Tenant Warehouse, Order & Inventory SaaS

Meridian WMS is a multi-tenant Warehouse Management (WMS), Order Management (OMS), Procurement, Logistics, and Data Import/Export platform styled after Apple Design Resources with continuous squircle geometry, zero artificial glowing shadows, tabular numerals, and dual Light/Dark mode support.

## Architecture & Persistence
- **Frontend**: React 19, TypeScript, Tailwind CSS v4, Recharts, Zod, PapaParse, SheetJS (`xlsx`), Lucide Icons.
- **Database & Auth**: Firebase Firestore (configured via `firebase-applet-config.json`) with Google Sign-In authentication and hardened tenant-isolated security rules (`firestore.rules`).
- **Tenant Isolation**: All operational collections live under `/tenants/{tenantId}/...` gated by `/tenants/{tenantId}/members/{uid}` membership and role checks.

## Core Modules Implemented
1. **Multi-Tenant SaaS & RBAC**: Workspace creation, tenant switching, plan quotas (`Starter`, `Growth`, `Enterprise`), role assignments (`owner`, `admin`, `manager`, `operator`, `viewer`), and Super Admin tenant directory.
2. **Central Inventory Engine**: `Available = On Hand - Reserved - Hold - Safety Stock`, atomic stock adjustments, inter-warehouse transfers with separate `In-Transit` tracking, and an append-only immutable `ledger`.
3. **Unified OMS**: Multi-channel order normalization, `externalOrderId + channelCode` deduplication, atomic stock reservation preventing overselling, picking/packing stage transitions, partial & full shipment dispatch, and cancellation reservation release.
4. **Procurement & GRN**: Purchase Orders supporting partial and full Goods Receipt Notes (GRN) that atomically update warehouse stock and write `RECEIPT` ledger entries.
5. **Logistics & 3PL**: Courier AWB tracking, NDR/RTO handling, and segregated 3PL external warehouse stock reconciliation.
6. **Sales Channels**: Adapter configuration for Shopify, Amazon, Flipkart, WooCommerce, eBay, Meesho (with CSV fallback), and Custom REST API.
7. **Returns & Finance**: RMA quality inspection (`SELLABLE` restock vs `DAMAGED` disposition) and order contribution margin tracking.
8. **Data Import & Export Center**: Drag-and-drop CSV/XLSX/JSON upload, automatic column mapping, Zod + duplicate validation preview, downloadable failed-row CSV reports, and filtered multi-format exports.
9. **Handheld Scanner Mode**: Touch-optimized terminal supporting USB/Bluetooth keyboard-wedge barcode scanning and 1-tap cycle counts / picks.

## Local Development
```bash
npm install
npm run dev
npm run lint
npm run build
```
