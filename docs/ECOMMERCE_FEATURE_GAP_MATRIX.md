# NutyTales E-Commerce Feature Gap Matrix

**Classification Key:**
- **Implemented and verified**: Code present and verified by tests/build in this repo.
- **Implemented but unverified**: Code/migrations present; requires live staging E2E verification.
- **Partially implemented**: Core exists, but missing production-grade/Amazon-class depth.
- **Missing**: Not implemented.
- **Critical defect**: Blocking/unsafe issue (none remaining in Cashfree code after remediation; staging provisioning blocked on Supabase auth).

| Domain | Feature | Status | Evidence / Notes |
|---|---|---|---|
| **Catalogue** | Multi-category catalogue & variants | Partially implemented | Static `src/lib/products-data.ts`; no D2C DB CRUD |
| **Catalogue** | Search, filters, sorting | Partially implemented | Client-side filtering; no DB full-text search |
| **Catalogue** | Recommendations & recently viewed | Missing | No persistent recommendation/history engine |
| **Cart & Checkout** | Guest & auth cart persistence | Partially implemented | `localStorage` (`nt_cart`) only; not synced to DB |
| **Cart & Checkout** | Server-authoritative pricing & shipping | Implemented and verified | `src/lib/orders/pricing.ts` (`calculateShipping` tested) |
| **Cart & Checkout** | Coupon validation | Implemented and verified | `src/lib/coupons.ts` + `calculateShipping` (`FREESHIP`) |
| **Cart & Checkout** | Itemized GST / tax calculation | Missing | `tax_amount` hardcoded to `0` |
| **Inventory** | Multi-warehouse SKU inventory | Partially implemented | `LocationCode` in Prisma; no atomic D2C reservation |
| **Inventory** | Atomic stock reservation & expiry | Missing | No `reserve_stock` RPC or TTL release |
| **Payments** | Cashfree Sandbox order, verify, webhook | Implemented and verified (unit) / Unverified (E2E) | `cashfree.ts`, `create-order`, `verify`, `webhooks/cashfree` |
| **Payments** | Razorpay, COD, NEFT, WhatsApp | Implemented but unverified | Preserved in `checkout/page.tsx` & `/api/razorpay/*` |
| **Payments** | Durable idempotency (`payment_idempotency`) | Implemented and verified | `007_payment_idempotency.sql` + `idempotency.ts` |
| **Orders** | Atomic order + items + audit persistence | Implemented but unverified (staging) | `20261202_atomic_store_order.sql`, `20261203_atomic_cashfree_order.sql` |
| **Orders** | Invoice generation (GST PDF) | Missing | No PDF invoice generator |
| **Shipping** | Admin shipment & tracking | Partially implemented | `/api/admin/orders/[orderId]/shipments`, `/track-order` |
| **Shipping** | Live courier API, pincode serviceability, RTO | Missing | No Shiprocket/Delhivery integration |
| **Returns** | Seller returns & support APIs | Implemented but unverified | `/api/seller/returns`, `/api/seller/support` |
| **Returns** | D2C self-service return & refund API | Missing | Only webhook `REFUND_STATUS_WEBHOOK` handled |
| **Marketplace** | Seller Central (onboarding, orders, finance) | Implemented but unverified | `004_seller_central_platform.sql` + `/api/seller/*` |
| **Admin** | Admin orders, reconcile, RBAC | Implemented but unverified | `/api/admin/*`, `src/lib/auth/` |
