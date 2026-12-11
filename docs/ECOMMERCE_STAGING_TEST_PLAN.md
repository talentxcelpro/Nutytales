# NutyTales E-Commerce Staging Test Plan

**Target Environment:**
- **Worker:** `nutytales-staging` (`wrangler.staging.jsonc`, `CASHFREE_ENVIRONMENT=sandbox`)
- **Database:** Staging Supabase `owxipynhfvypjvterjec` (synthetic data only)

---

## 1. Prerequisites
1. Complete `supabase login` with the NutyTales account and apply all 11 migrations to `owxipynhfvypjvterjec`.
2. Deploy `nutytales-staging` from WSL/Linux (`pnpm exec opennextjs-cloudflare build && pnpm exec wrangler deploy --config wrangler.staging.jsonc`).
3. Set staging secrets via `wrangler secret put <NAME> --config wrangler.staging.jsonc`:
   - `NEXT_PUBLIC_SUPABASE_URL` (staging)
   - `SUPABASE_SERVICE_ROLE_KEY` (staging)
   - `CASHFREE_APP_ID` (Sandbox)
   - `CASHFREE_SECRET_KEY` (Sandbox)
4. Register Cashfree Sandbox webhook: `https://<staging-worker>.workers.dev/api/webhooks/cashfree`.

---

## 2. End-to-End Test Cases

| # | Scenario | Expected Result |
|---|---|---|
| 1 | Product discovery & cart | Add item, update quantity, apply `FREESHIP` (≥ ₹499) & `NUTY10`, verify UI total matches `/api/cashfree/create-order` |
| 2 | Shipping boundary check | Subtotal ₹999 → ₹99 shipping; ₹1,000 → ₹0 shipping; `FREESHIP` at ₹498 → ₹99; at ₹499 → ₹0 |
| 3 | Cashfree Sandbox success (modal) | `create-order` → `cashfree.checkout` → `/api/cashfree/verify` → `persist_verified_cashfree_order` → `store_orders` + `store_order_items` + `order_audit_logs` created; `localStorage` records `paymentMethod: 'cashfree'` |
| 4 | Cashfree redirect return (`?cf_order_id=`) | Redirect back to `/checkout?cf_order_id=...` triggers `/api/cashfree/verify`, confirms order, cleans URL |
| 5 | Duplicate `create-order` | Same `idempotencyKey` returns cached response; already-paid `existingOrderNumber` returns `409` |
| 6 | Webhook signature & replay | Invalid signature → `401`; timestamp > 300s old → `401`; duplicate webhook → `{ success: true, deduplicated: true }` |
| 7 | Failed payment & late webhook | `PAYMENT_FAILED_WEBHOOK` marks pending order `failed`, never overwrites `paid` or `refunded` |
| 8 | Refund webhook | `REFUND_STATUS_WEBHOOK` (`SUCCESS`) marks order `refunded` |
| 9 | Razorpay / COD / NEFT / WhatsApp | All 4 preserved payment options remain selectable and functional |
