-- ============================================================================
-- NutyTales Autonomous WhatsApp Commerce OS — Multi-Brand & Operations Schema
-- Migration: 20261230_autonomous_whatsapp_commerce_os.sql
-- ============================================================================

-- 1. Multi-Brand Configuration (V1: only 'nutytales' is active)
CREATE TABLE IF NOT EXISTS public.commerce_brands (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL,
  display_name TEXT NOT NULL,
  domain TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT false,
  whatsapp_phone_number_id TEXT,
  waba_id TEXT,
  free_shipping_threshold_inr NUMERIC(10,2) NOT NULL DEFAULT 1500.00,
  default_shipping_fee_inr NUMERIC(10,2) NOT NULL DEFAULT 99.00,
  ai_system_prompt TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO public.commerce_brands (id, business_id, display_name, domain, is_active, free_shipping_threshold_inr, default_shipping_fee_inr, ai_system_prompt)
VALUES
  ('nutytales', 'biz_nutytales_01', 'NutyTales', 'nutytales.com', true, 1500.00, 99.00, 'You are the NutyTales WhatsApp shopping assistant. Recommend only live catalogue items, never invent prices or medical claims.'),
  ('talentxcel', 'biz_talentxcel_01', 'TalentXcel', 'talentxcel.in', false, 0.00, 0.00, 'TalentXcel career services assistant (inactive in V1).'),
  ('chatr', 'biz_chatr_01', 'CHATR', 'chatr.in', false, 0.00, 0.00, 'CHATR social commerce assistant (inactive in V1).')
ON CONFLICT (id) DO NOTHING;

-- 2. Persistent WhatsApp Carts & Conversational Checkout State
CREATE TABLE IF NOT EXISTS public.whatsapp_carts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  brand_id TEXT NOT NULL REFERENCES public.commerce_brands(id) DEFAULT 'nutytales',
  phone TEXT NOT NULL,
  language TEXT NOT NULL DEFAULT 'en',
  items JSONB NOT NULL DEFAULT '[]'::jsonb,
  coupon_code TEXT,
  checkout_step TEXT NOT NULL DEFAULT 'browsing', -- browsing | collect_name | collect_address | collect_pincode | confirm_summary | payment_pending
  customer_name TEXT,
  delivery_address JSONB,
  pincode TEXT,
  last_order_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (brand_id, phone)
);

-- 3. SKU-Level Inventory & Atomic Reservations
CREATE TABLE IF NOT EXISTS public.sku_inventory (
  sku TEXT PRIMARY KEY,
  brand_id TEXT NOT NULL REFERENCES public.commerce_brands(id) DEFAULT 'nutytales',
  product_id TEXT NOT NULL,
  variant_label TEXT NOT NULL,
  stock_on_hand INTEGER NOT NULL DEFAULT 100,
  stock_reserved INTEGER NOT NULL DEFAULT 0,
  low_stock_threshold INTEGER NOT NULL DEFAULT 10,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.inventory_reservations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  brand_id TEXT NOT NULL REFERENCES public.commerce_brands(id) DEFAULT 'nutytales',
  sku TEXT NOT NULL REFERENCES public.sku_inventory(sku),
  order_id TEXT NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  status TEXT NOT NULL DEFAULT 'RESERVED', -- RESERVED | COMMITTED | RELEASED | EXPIRED
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (now() + interval '30 minutes'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 4. Autonomous Operations Controller: Incidents & Retry Job Queue
CREATE TABLE IF NOT EXISTS public.ops_incidents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  brand_id TEXT NOT NULL REFERENCES public.commerce_brands(id) DEFAULT 'nutytales',
  component TEXT NOT NULL, -- whatsapp_webhook | payment_webhook | inventory | shadowfax | ai_assistant
  severity TEXT NOT NULL DEFAULT 'MEDIUM', -- LOW | MEDIUM | HIGH | CRITICAL
  title TEXT NOT NULL,
  diagnostic JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'OPEN', -- OPEN | RETRYING | RESOLVED | ESCALATED
  retry_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  resolved_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS public.ops_job_queue (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  brand_id TEXT NOT NULL REFERENCES public.commerce_brands(id) DEFAULT 'nutytales',
  job_type TEXT NOT NULL, -- send_whatsapp | sync_shadowfax | release_expired_reservations | send_cart_reminder
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  idempotency_key TEXT UNIQUE,
  status TEXT NOT NULL DEFAULT 'PENDING', -- PENDING | PROCESSING | COMPLETED | FAILED
  attempts INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 5,
  next_run_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 5. Enable Row Level Security (Service Role bypasses RLS; public has no direct access)
ALTER TABLE public.commerce_brands ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.whatsapp_carts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sku_inventory ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_reservations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ops_incidents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ops_job_queue ENABLE ROW LEVEL SECURITY;
