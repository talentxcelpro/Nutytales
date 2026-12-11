# NutyTales E-Commerce Database Readiness

**Production Supabase:** `qezkjbzmtfjjmqgzgili` (Read-Only)  
**Staging Supabase:** `owxipynhfvypjvterjec` (Pending CLI auth & migration execution)

---

## 1. Migration Inventory & Dependency Order

All 11 migrations in `supabase/migrations/` must be applied to `owxipynhfvypjvterjec` in strict chronological order:

1. `001_firebase_auth_profiles.sql` — Base user profiles & Firebase UID mapping
2. `002_weddings_platform_schema.sql` — Weddings vertical tables
3. `003_stays_platform_schema.sql` — Stays vertical tables
4. `004_seller_central_platform.sql` — Seller Central tables, finance, returns, support
5. `005_whatsapp_commerce_os.sql` — WhatsApp Commerce OS tables
6. `006_leads_rls_security.sql` — Leads RLS hardening
7. `007_payment_idempotency.sql` — `public.payment_idempotency` (`key`, `response_data`, `state`, `expires_at`, RLS `service_role` only)
8. `008_plie_evidence_storage.sql` — Storage/evidence policies
9. `20261202_atomic_store_order.sql` — `idx_store_orders_order_number_unique` + `public.persist_verified_store_order(...)`
10. `20261203_add_cashfree_columns.sql` — `cashfree_order_id`, `cashfree_payment_id`, partial index `idx_store_orders_cashfree_order_id`
11. `20261203_atomic_cashfree_order.sql` — `public.persist_verified_cashfree_order(...)` (14 params, `pg_advisory_xact_lock`, terminal-state protection)

> **Note on Duplicate Prefixes:** `001`–`008` use 3-digit sequential prefixes; `20261202`–`20261203` use `YYYYMMDD` date prefixes. Both `20261203_*` files share the same date prefix (`20261203`), but `20261203_add_cashfree_columns.sql` **must** run before `20261203_atomic_cashfree_order.sql` because the RPC references `cashfree_order_id` and `cashfree_payment_id`.

---

## 2. Schema Verification Checklist (For Staging `owxipynhfvypjvterjec`)

- [ ] `public.payment_idempotency` has columns `key` (UNIQUE) and `response_data` (JSONB), with RLS enabled and restricted to `service_role`.
- [ ] `public.store_orders` has `cashfree_order_id`, `cashfree_payment_id`, and unique index on `order_number`.
- [ ] `public.store_order_items` and `public.order_audit_logs` exist.
- [ ] `public.persist_verified_cashfree_order` exists with 14-parameter signature and `EXECUTE` granted only to `service_role`.

---

## 3. Missing Database Capabilities for Full Amazon-Class Scale

- **Atomic Inventory Reservation:** `reserve_sku_stock(sku_id, qty, ttl)` and `release_expired_reservations()` RPCs.
- **DB-Backed Cart & Wishlist:** `carts`, `cart_items`, `wishlists` tables with RLS for authenticated users.
- **Logistics & Returns:** `shipments` tracking events table and `return_requests` / `refund_ledger` tables for D2C.
