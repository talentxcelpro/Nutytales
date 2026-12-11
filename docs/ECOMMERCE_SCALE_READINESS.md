# NutyTales E-Commerce Scale & Reliability Readiness

**Note:** No load tests have been executed yet. Capacity assessments below are architectural evaluations, not measured benchmarks.

---

## 1. Traffic Tier Assessment

| Tier | Bottlenecks & Risks | Required Mitigations |
|---|---|---|
| **10,000 daily visitors** | Current architecture (Cloudflare Workers + Supabase) can handle this tier once staging E2E is verified. | Connection pooling (Supabase Supavisor), CDN caching for `/shop` & `/collections/*`. |
| **100,000 daily visitors** | Static `products-data.ts` bundle size; unindexed search/filter queries; synchronous Meta CAPI / WhatsApp calls in request path; no rate limiting on `/api/cashfree/create-order`. | Move catalogue to DB + KV/Cache API; offload Meta CAPI & notifications to Cloudflare Queues; add Cloudflare WAF / rate limiting. |
| **1,000,000 daily visitors** | Single-region Supabase PostgreSQL write contention on `store_orders` & `payment_idempotency`; lack of atomic SKU stock reservation; Worker CPU/wall-clock limits on heavy SSR. | Read replicas, Redis/KV idempotency & session cache, atomic SKU reservation with TTL, edge-cached RSC/ISR, dedicated search (Typesense/Meilisearch). |

---

## 2. Reliability & Security Posture
- **Cloudflare Workers:** `cashfreeFetch` enforces 10s `AbortSignal.timeout`; `idempotency.ts` fails closed (503) in production if Supabase is unavailable (no `fs` fallback).
- **Database Transactions:** Cashfree & Razorpay confirmations use PostgreSQL RPCs with `pg_advisory_xact_lock`.
- **Backup & Recovery:** Rely on Supabase automated daily backups + Point-in-Time Recovery (PITR) for production `qezkjbzmtfjjmqgzgili`.
