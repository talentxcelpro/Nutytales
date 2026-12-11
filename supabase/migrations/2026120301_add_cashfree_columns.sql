-- Migration: Add Cashfree payment reference columns to store_orders
-- Reversible: Yes (see ROLLBACK section below)
-- Preserves all existing store_orders and Razorpay payment references.

-- UP
ALTER TABLE public.store_orders
  ADD COLUMN IF NOT EXISTS cashfree_order_id text NULL,
  ADD COLUMN IF NOT EXISTS cashfree_payment_id text NULL;

CREATE INDEX IF NOT EXISTS idx_store_orders_cashfree_order_id
  ON public.store_orders (cashfree_order_id)
  WHERE cashfree_order_id IS NOT NULL;

-- ROLLBACK (run manually if reverting)
-- DROP INDEX IF EXISTS public.idx_store_orders_cashfree_order_id;
-- ALTER TABLE public.store_orders
--   DROP COLUMN IF EXISTS cashfree_payment_id,
--   DROP COLUMN IF EXISTS cashfree_order_id;
