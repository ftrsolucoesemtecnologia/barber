# Security Specification — FSena Barber App

## 1. Data Invariants
1. **Admin Authority & Multi-Tenant Isolation**: Only verified Google users (`request.auth.token.email_verified == true`) matching the Master owner (`ftrsolucoesemtecnologia@gmail.com`) or explicitly authorized in `/access_users/{emailKey}` may read or mutate business data. Non-Master users are strictly confined to their assigned `/companies/{companyId}/...` subtree (or root if `companyId == 'individual'`).
2. **Role Hierarchy Enforcement**: Only the Master owner can create, update, or delete `/companies/{companyId}`, see or assign `'principal'` roles across companies, or access `'individual'`. A company `'principal'` can only list and manage `'secundario'` users within their own `companyId` and cannot view Master entries.
3. **PII Isolation**: Customer names, phone numbers, financial balances, and local admin credentials (`adminUser`/`adminPass`) are never exposed to unauthenticated or non-admin reads. The public portal only reads `shop_public/info`, `services`, `barbers`, `barber_absences`, and non-PII `busy_slots` scoped to the active tenant.
4. **Slot Integrity**: Every `busy_slots/{slotId}` record only contains allowed fields, requires an existing barber document inside the same tenant, and cannot be overwritten or deleted by non-admins without a valid atomic cancellation.
5. **Strict Schema & Bounds**: Every document enforces `keys().hasAll(...)` and `keys().hasOnly(...)`, `.size()` bounds on all strings and lists, ID regex `^[a-zA-Z0-9_\-]+$`, email doc ID regex for `access_users`, and server timestamps (`request.time`).

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated read of `/clients/c1`**: Non-admin attempts to read customer PII.
2. **Unauthenticated list of `/appointments`**: Non-admin attempts to scrape appointment history.
3. **Unauthenticated read of `/shop_private/config`**: Attacker attempts to read `adminUser` / `adminPass`.
4. **Email spoofing without verification**: Token with `email: 'ftrsolucoesemtecnologia@gmail.com'` and `email_verified: false` attempts to write `/services/s1`.
5. **Shadow / ghost field injection**: Authenticated admin sends `{ ...validService, isAdminBypass: true }` to `/services/s1`.
6. **Oversized ID poisoning**: Write to `/expenses/${'a'.repeat(200)}` (exceeds 128 chars).
7. **Invalid ID characters**: Write to `/services/bad.id$1` (fails `^[a-zA-Z0-9_\-]+$`).
8. **Fake client-provided timestamp**: Write to `/bank_accounts/bk1` with `updatedAt: new Date(0)` instead of `serverTimestamp()`.
9. **Public booking with nonexistent service/barber**: Unauthenticated client posts `/public_bookings/pb1` referencing `serviceId: 'nonexistent'`.
10. **Cross-tenant read/write escalation**: Company A Principal attempts to read `/companies/company_b/clients/c1` or create `/access_users/other@gmail.com` with `role: 'principal'`.
11. **Overwrite existing `/busy_slots` lock**: Non-admin tries to `update` or `delete` `/busy_slots/b1_2026-12-10_10-00`.
12. **Self-escalation to `/admins/{uid}` or `/companies/{id}`**: Non-Master authenticated user tries to create `/companies/emp_evil` or `/access_users/ftrsolucoesemtecnologia@gmail.com`.
