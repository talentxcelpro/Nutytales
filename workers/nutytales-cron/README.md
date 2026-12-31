# `nutytales-cron` (Isolated Cloudflare Cron Worker)

Phase 1 artifact — **production scheduling is NOT activated yet** (`"crons": []`).

## Isolation Guarantee
- Completely separate from the main `nutytales` OpenNext Worker.
- Does **not** modify `.open-next/worker.js`, root `wrangler.jsonc`, DNS, SSL, checkout, payments, or Supabase schema.

## Planned Phase 3 Schedules (after Phase 2 validation & owner approval)
- `*/5 * * * *` → `POST /api/cron/ops-jobs` (inventory reservation expiry + WhatsApp retry queue)
- `0 2 * * *` → `GET /api/cron/merchant-daily`, `POST /api/cron/indexnow`
- `reorder-reminders` remains **disabled** (`ENABLE_REORDER_REMINDERS="false"`) until legacy `orders` vs `store_orders` mismatch is resolved.

## Required Secret (Phase 3 only — do not commit)
- `CRON_SECRET` set on both `nutytales` and `nutytales-cron`.
