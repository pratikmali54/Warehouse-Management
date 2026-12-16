# Security Specification — Meridian WMS Multi-Tenant Platform

## 1. Data Invariants
1. **Strict Tenant Isolation**: Every operational record resides under `/tenants/{tenantId}/...` and requires active membership at `/tenants/{tenantId}/members/{request.auth.uid}` plus `resource.data.tenantId == tenantId`. Tenant A can never read, list, create, update, or delete Tenant B's records.
2. **PII Isolation**: `/users/{userId}` stores email and displayName and is strictly readable/writable only by `request.auth.uid == userId` or the verified platform Super Admin (`malipratik533@gmail.com` with `email_verified == true`).
3. **Immutable Stock Ledger & Audit Trail**: `/tenants/{tenantId}/ledger/{entryId}` and `/tenants/{tenantId}/auditLogs/{logId}` cannot be updated or deleted (`allow update, delete: if false`) to preserve financial and inventory auditability.
4. **Role-Based Access Control (RBAC) & No Self-Escalation**: Users cannot assign themselves an elevated role inside an existing tenant without an `owner` or `admin` member record, and only `owner` or `admin` can modify `members` or `tenant` subscription settings.
5. **Server Timestamp & ID Integrity**: All document IDs are validated with `isValidId()` (`^[a-zA-Z0-9_-]+$`, max 128 chars), and `createdAt`/`updatedAt` must match `request.time`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Cross-Tenant Read**: User A (member of `tenant_alpha`) attempts `get(/tenants/tenant_beta/orders/ord_1)` -> `PERMISSION_DENIED`.
2. **Cross-Tenant List Scraping**: User A queries `collection('/tenants/tenant_beta/products')` -> `PERMISSION_DENIED`.
3. **Shadow Field Injection on Create**: Member creates a product with `{ ..., isPlatformVerified: true }` -> `PERMISSION_DENIED` (blocked by `keys().hasOnly(...)`).
4. **Email Spoofing**: Unverified token (`email_verified: false`) with email `malipratik533@gmail.com` attempts Super Admin list on `/tenants` -> `PERMISSION_DENIED`.
5. **PII Blanket Read**: User A attempts `get(/users/user_b_uid)` -> `PERMISSION_DENIED`.
6. **Self-Role Escalation**: Member with `role: 'operator'` attempts `update(/tenants/t1/members/uid, { role: 'owner' })` -> `PERMISSION_DENIED`.
7. **Ledger Tampering**: Owner attempts `update(/tenants/t1/ledger/led_1, { quantityDelta: 9999 })` or `delete` -> `PERMISSION_DENIED`.
8. **ID Poisoning**: Attacker attempts `setDoc(doc(db, 'tenants/t1/products', 'A'.repeat(500)), ...)` -> `PERMISSION_DENIED` (`isValidId` blocks `> 128` chars).
9. **Value Poisoning**: Operator updates `orders/ord_1` setting `totalAmount: "999999"` (wrong type) or `internalStatus: "HACKED"` -> `PERMISSION_DENIED`.
10. **Immutable Field Overwrite**: Admin updates `products/p1` changing `tenantId` or `createdAt` -> `PERMISSION_DENIED`.
11. **Terminal State Bypass**: Operator updates an order whose `internalStatus == 'DELIVERED'` or `'CANCELLED'` -> `PERMISSION_DENIED` (only tenant `admin`/`owner` override allowed).
12. **Client Timestamp Forgery**: Member creates a warehouse with `createdAt: new Date('2020-01-01')` instead of `serverTimestamp()` -> `PERMISSION_DENIED` (`createdAt == request.time`).
