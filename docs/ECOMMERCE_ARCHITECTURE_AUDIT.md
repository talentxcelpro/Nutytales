# NutyTales E-Commerce Architecture Audit

**Date:** 2026-12-04  
**Stack:** Next.js 16.4.6 · OpenNext Cloudflare 1.20.19 · Cloudflare Workers · Supabase PostgreSQL · Prisma 6.19.3  
**Scope:** End-to-end commerce lifecycle audit (Catalogue → Cart/Checkout → Inventory → Payments → Orders → Shipping → Returns → Seller Central → Customer UX → Admin/Analytics).

---

## Executive Summary

NutyTales has a broad multi-vertical codebase (D2C dry fruits/gourmet, B2B wholesale, Seller Central, Weddings, Stays, Travel, WhatsApp Commerce OS). The **D2C payment & order persistence core** (Razorpay + Cashfree Sandbox) has been hardened with server-side authoritative pricing, HMAC webhook verification, timestamp freshness, durable idempotency (`payment_idempotency`), and atomic PostgreSQL RPCs (`persist_verified_store_order`, `persist_verified_cashfree_order`).

However, several **Amazon-class marketplace capabilities** are either **Partially Implemented** (catalogue in static TS files rather than DB-backed, localStorage-only cart/addresses/wishlist, basic shipping/tracking) or **Missing** (atomic SKU stock reservation with TTL, automated courier API integration, self-service returns/refunds workflow, and load-tested caching/rate-limiting).

---

## Domain-by-Domain Findings

### A. Catalogue & Product Management
- **Status:** Partially Implemented
- **Observed:** Products, categories, variants, and pricing are defined statically in `src/lib/products-data.ts` (and vertical files like `b2b-data.ts`, `crafts-data.ts`).
- **Gaps:** No dynamic DB-backed SKU/variant CRUD for D2C storefront, no DB-backed faceted search/filtering, and no persistent recently-viewed/recommendation engine.

### B. Cart & Checkout
- **Status:** Partially Implemented
- **Observed:** `src/app/checkout/page.tsx` manages cart (`nt_cart`), saved addresses (`nt_saved_address`, `nt_saved_addresses_*`), and order history (`nt_order_history`) in `localStorage`. Server-side authoritative pricing is enforced in `src/lib/orders/pricing.ts` (`calculateAuthoritativeOrderTotal`, `calculateShipping`) and `src/lib/coupons.ts`.
- **Gaps:** Cart and address book are not synced to Supabase for cross-device persistence; no abandoned-cart recovery job; tax is currently `"Included in total"` (`tax_amount: 0` in order inserts) rather than itemized GST.

### C. Inventory
- **Status:** Partially Implemented / Missing (for D2C concurrency)
- **Observed:** `src/lib/inventory-data.ts` and `src/app/api/seller/inventory/` exist; `prisma/schema.prisma` defines `LocationCode` (`NOIDA`, `SRINAGAR`, `PATNA`).
- **Gaps:** No atomic stock reservation (`SELECT ... FOR UPDATE` or conditional `UPDATE ... WHERE stock >= qty`) during checkout, no reservation expiry/release on payment failure, and no automated low-stock alerts.

### D. Payments
- **Status:** Implemented and Verified (Cashfree unit/helper tests + build) / Implemented but Unverified (live staging E2E pending)
- **Observed:**
  - **Cashfree:** `src/lib/payments/cashfree.ts` (10s `AbortSignal.timeout`, HMAC-SHA256 + ±300s timestamp freshness), `src/app/api/cashfree/create-order/route.ts`, `src/app/api/cashfree/verify/route.ts`, `src/app/api/webhooks/cashfree/route.ts`, and `20261203_atomic_cashfree_order.sql`.
  - **Razorpay:** `src/app/api/razorpay/{create-order,payment-link,verify,webhook}/route.ts` + `20261202_atomic_store_order.sql`.
  - **Offline/Assisted:** COD, NEFT, and WhatsApp (`src/app/checkout/page.tsx`) preserved.
- **Gaps:** Live Cashfree Sandbox E2E on `nutytales-staging` is pending staging Supabase provisioning.

### E. Order Management
- **Status:** Implemented (core) / Partially Implemented (lifecycle)
- **Observed:** `store_orders`, `store_order_items`, `order_audit_logs` in Supabase; `/api/orders`, `/api/orders/track`, `/api/admin/orders`, `/api/admin/orders/reconcile`.
- **Gaps:** No automated GST invoice PDF generation; partial cancellation and item-level state machine are not enforced at DB level.

### F. Shipping & Logistics
- **Status:** Partially Implemented
- **Observed:** `src/app/api/admin/orders/[orderId]/shipments/route.ts` and `/track-order` exist; shipping fee calculation unified in `calculateShipping`.
- **Gaps:** No live courier API integration (e.g. Shiprocket/Delhivery) for pincode serviceability, AWB generation, webhook tracking updates, or RTO handling.

### G. Returns, Refunds & Customer Support
- **Status:** Partially Implemented
- **Observed:** `REFUND_STATUS_WEBHOOK` handled in `webhooks/cashfree/route.ts`; `src/app/api/seller/returns/route.ts` and `src/app/api/seller/support/route.ts` exist for Seller Central.
- **Gaps:** No self-service D2C customer return/replacement initiation flow or automated Cashfree/Razorpay refund initiation API.

### H. Marketplace & Seller Management
- **Status:** Implemented (Schema & APIs) / Unverified in Staging
- **Observed:** `004_seller_central_platform.sql` + `src/app/api/seller/*` (`register`, `products`, `orders`, `inventory`, `finance`, `returns`, `reviews`, `support`, `admin`).

### I. Customer Experience
- **Status:** Partially Implemented
- **Observed:** Firebase Auth (`src/context/AuthContext.tsx`, `001_firebase_auth_profiles.sql`), `/account/orders`, `/account/profile`, `/track-order`, WhatsApp notifications (`src/lib/whatsapp.ts`).
- **Gaps:** Wishlist and reviews are not backed by a unified D2C Supabase flow; email transactional notifications are not wired to a dedicated provider.

### J. Administration & Analytics
- **Status:** Implemented (APIs & Dashboards) / Unverified in Staging
- **Observed:** `/admin/orders`, `/admin/command-center`, `/admin/revenue-os`, `/api/admin/*`, `src/lib/auth/` (admin JWT/RBAC).
