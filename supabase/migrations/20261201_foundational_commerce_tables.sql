-- Foundational commerce tables required by 006_leads_rls_security.sql,
-- 20261202_atomic_store_order.sql, 2026120301_add_cashfree_columns.sql,
-- and 2026120302_atomic_cashfree_order.sql on a fresh database.
-- Safe: uses CREATE TABLE IF NOT EXISTS and never drops existing data.

-- 1. Leads table (hardened in 006_leads_rls_security.sql)
CREATE TABLE IF NOT EXISTS public.leads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT,
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  email TEXT,
  message TEXT,
  source TEXT,
  metadata JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 2. Store Orders table
CREATE TABLE IF NOT EXISTS public.store_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_number TEXT UNIQUE NOT NULL,
  customer_name TEXT NOT NULL,
  customer_email TEXT DEFAULT '',
  customer_phone TEXT DEFAULT '',
  shipping_address TEXT DEFAULT '',
  city TEXT DEFAULT '',
  state TEXT DEFAULT '',
  pincode TEXT DEFAULT '',
  subtotal NUMERIC DEFAULT 0,
  discount_amount NUMERIC DEFAULT 0,
  shipping_amount NUMERIC DEFAULT 0,
  tax_amount NUMERIC DEFAULT 0,
  total_amount NUMERIC NOT NULL,
  currency TEXT NOT NULL DEFAULT 'INR',
  payment_method TEXT NOT NULL,
  payment_status TEXT NOT NULL DEFAULT 'pending',
  order_status TEXT NOT NULL DEFAULT 'pending',
  fulfillment_status TEXT NOT NULL DEFAULT 'unfulfilled',
  confirmed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_store_orders_payment_status
  ON public.store_orders (payment_status);

-- 3. Store Order Items table
CREATE TABLE IF NOT EXISTS public.store_order_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES public.store_orders(id) ON DELETE CASCADE,
  product_id TEXT,
  product_name TEXT NOT NULL,
  variant_label TEXT DEFAULT '',
  quantity INTEGER NOT NULL DEFAULT 1,
  unit_price NUMERIC NOT NULL DEFAULT 0,
  total_price NUMERIC NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_store_order_items_order_id
  ON public.store_order_items (order_id);

-- 4. Order Audit Logs table
CREATE TABLE IF NOT EXISTS public.order_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES public.store_orders(id) ON DELETE CASCADE,
  actor_id TEXT NOT NULL,
  action TEXT NOT NULL,
  details JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_order_audit_logs_order_id
  ON public.order_audit_logs (order_id);

-- 5. RLS for store_orders, store_order_items, order_audit_logs
ALTER TABLE public.store_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.store_order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_audit_logs ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.store_orders FROM anon, authenticated;
REVOKE ALL ON public.store_order_items FROM anon, authenticated;
REVOKE ALL ON public.order_audit_logs FROM anon, authenticated;

GRANT ALL ON public.store_orders TO service_role;
GRANT ALL ON public.store_order_items TO service_role;
GRANT ALL ON public.order_audit_logs TO service_role;

DROP POLICY IF EXISTS "store_orders_service_role" ON public.store_orders;
CREATE POLICY "store_orders_service_role"
  ON public.store_orders FOR ALL TO service_role
  USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "store_order_items_service_role" ON public.store_order_items;
CREATE POLICY "store_order_items_service_role"
  ON public.store_order_items FOR ALL TO service_role
  USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "order_audit_logs_service_role" ON public.order_audit_logs;
CREATE POLICY "order_audit_logs_service_role"
  ON public.order_audit_logs FOR ALL TO service_role
  USING (true) WITH CHECK (true);
