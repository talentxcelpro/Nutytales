-- ============================================================================
-- NutyTales Autonomous WhatsApp Commerce OS — Indexes, RLS Policies & RPCs
-- Migration: 2026123002_whatsapp_os_rpcs_and_indexes.sql
-- Additive to 20261230_autonomous_whatsapp_commerce_os.sql
-- ============================================================================

-- 1. Performance & Queue Indexes
CREATE INDEX IF NOT EXISTS idx_whatsapp_carts_updated
  ON public.whatsapp_carts (brand_id, checkout_step, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_sku_inventory_low_stock
  ON public.sku_inventory (brand_id, (stock_on_hand - stock_reserved));

CREATE INDEX IF NOT EXISTS idx_inventory_reservations_order
  ON public.inventory_reservations (brand_id, order_id, status);

CREATE INDEX IF NOT EXISTS idx_inventory_reservations_expiry
  ON public.inventory_reservations (status, expires_at)
  WHERE status = 'RESERVED';

CREATE INDEX IF NOT EXISTS idx_ops_incidents_open
  ON public.ops_incidents (brand_id, status, severity, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_ops_job_queue_claim
  ON public.ops_job_queue (brand_id, status, next_run_at ASC)
  WHERE status = 'PENDING';

-- 2. Explicit Deny-All Policies for anon/authenticated (service_role bypasses RLS)
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'commerce_brands',
    'whatsapp_carts',
    'sku_inventory',
    'inventory_reservations',
    'ops_incidents',
    'ops_job_queue'
  ]
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('DROP POLICY IF EXISTS deny_public_all ON public.%I', tbl);
    EXECUTE format(
      'CREATE POLICY deny_public_all ON public.%I FOR ALL TO anon, authenticated USING (false) WITH CHECK (false)',
      tbl
    );
  END LOOP;
END $$;

-- 3. Atomic SKU Inventory Reservation (prevents overselling under concurrency)
CREATE OR REPLACE FUNCTION public.reserve_sku_inventory(
  p_brand_id TEXT,
  p_sku TEXT,
  p_order_id TEXT,
  p_quantity INTEGER,
  p_ttl_minutes INTEGER DEFAULT 30
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_available INTEGER;
  v_existing UUID;
  v_reservation_id UUID;
BEGIN
  IF p_quantity IS NULL OR p_quantity <= 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_quantity');
  END IF;

  -- Idempotency: return existing active reservation for same order + SKU
  SELECT id INTO v_existing
  FROM public.inventory_reservations
  WHERE brand_id = p_brand_id AND order_id = p_order_id AND sku = p_sku AND status = 'RESERVED'
  LIMIT 1;

  IF v_existing IS NOT NULL THEN
    RETURN jsonb_build_object('success', true, 'duplicate', true, 'reservation_id', v_existing);
  END IF;

  -- Lock SKU row
  SELECT (stock_on_hand - stock_reserved) INTO v_available
  FROM public.sku_inventory
  WHERE brand_id = p_brand_id AND sku = p_sku
  FOR UPDATE;

  IF v_available IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'sku_not_found');
  END IF;

  IF v_available < p_quantity THEN
    RETURN jsonb_build_object('success', false, 'error', 'insufficient_stock', 'available', v_available);
  END IF;

  UPDATE public.sku_inventory
  SET stock_reserved = stock_reserved + p_quantity,
      updated_at = now()
  WHERE brand_id = p_brand_id AND sku = p_sku;

  INSERT INTO public.inventory_reservations (brand_id, sku, order_id, quantity, status, expires_at)
  VALUES (p_brand_id, p_sku, p_order_id, p_quantity, 'RESERVED', now() + make_interval(mins => p_ttl_minutes))
  RETURNING id INTO v_reservation_id;

  RETURN jsonb_build_object('success', true, 'duplicate', false, 'reservation_id', v_reservation_id);
END;
$$;

-- 4. Atomic Release of Reservations for an Order
CREATE OR REPLACE FUNCTION public.release_sku_inventory(
  p_brand_id TEXT,
  p_order_id TEXT
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_rec RECORD;
  v_released INTEGER := 0;
BEGIN
  FOR v_rec IN
    SELECT id, sku, quantity
    FROM public.inventory_reservations
    WHERE brand_id = p_brand_id AND order_id = p_order_id AND status = 'RESERVED'
    FOR UPDATE
  LOOP
    UPDATE public.sku_inventory
    SET stock_reserved = GREATEST(0, stock_reserved - v_rec.quantity),
        updated_at = now()
    WHERE brand_id = p_brand_id AND sku = v_rec.sku;

    UPDATE public.inventory_reservations
    SET status = 'RELEASED'
    WHERE id = v_rec.id;

    v_released := v_released + 1;
  END LOOP;

  RETURN v_released;
END;
$$;

-- 5. Release Expired Reservations (scheduled job)
CREATE OR REPLACE FUNCTION public.release_expired_inventory_reservations()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_rec RECORD;
  v_expired INTEGER := 0;
BEGIN
  FOR v_rec IN
    SELECT id, brand_id, sku, quantity
    FROM public.inventory_reservations
    WHERE status = 'RESERVED' AND expires_at < now()
    FOR UPDATE SKIP LOCKED
  LOOP
    UPDATE public.sku_inventory
    SET stock_reserved = GREATEST(0, stock_reserved - v_rec.quantity),
        updated_at = now()
    WHERE brand_id = v_rec.brand_id AND sku = v_rec.sku;

    UPDATE public.inventory_reservations
    SET status = 'EXPIRED'
    WHERE id = v_rec.id;

    v_expired := v_expired + 1;
  END LOOP;

  RETURN v_expired;
END;
$$;

-- 6. Atomic Job Claiming for Concurrent Cloudflare Workers (SKIP LOCKED)
CREATE OR REPLACE FUNCTION public.claim_ops_jobs(
  p_brand_id TEXT DEFAULT 'nutytales',
  p_limit INTEGER DEFAULT 10
)
RETURNS SETOF public.ops_job_queue
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  RETURN QUERY
  WITH next_jobs AS (
    SELECT id
    FROM public.ops_job_queue
    WHERE brand_id = p_brand_id
      AND status = 'PENDING'
      AND next_run_at <= now()
    ORDER BY next_run_at ASC
    LIMIT GREATEST(1, LEAST(p_limit, 50))
    FOR UPDATE SKIP LOCKED
  )
  UPDATE public.ops_job_queue q
  SET status = 'PROCESSING',
      attempts = q.attempts + 1,
      updated_at = now()
  FROM next_jobs
  WHERE q.id = next_jobs.id
  RETURNING q.*;
END;
$$;
