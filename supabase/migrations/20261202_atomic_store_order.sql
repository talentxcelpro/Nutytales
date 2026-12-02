-- Atomic, idempotent order + line-item persistence for verified Razorpay payments.
-- Ensures store_orders, store_order_items, and order_audit_logs commit in a single transaction.

CREATE UNIQUE INDEX IF NOT EXISTS idx_store_orders_order_number_unique
  ON public.store_orders (order_number);

CREATE OR REPLACE FUNCTION public.persist_verified_store_order(
  p_order_number TEXT,
  p_customer_name TEXT,
  p_customer_email TEXT,
  p_customer_phone TEXT,
  p_shipping_address TEXT,
  p_city TEXT,
  p_state TEXT,
  p_pincode TEXT,
  p_total_amount NUMERIC,
  p_currency TEXT,
  p_payment_method TEXT,
  p_razorpay_payment_id TEXT,
  p_items JSONB
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_order_id UUID;
  v_item JSONB;
BEGIN
  -- Serialize concurrent requests for the same Razorpay order_number
  PERFORM pg_advisory_xact_lock(hashtext(p_order_number));

  -- Idempotency check: return existing order if already persisted
  SELECT id INTO v_order_id
  FROM public.store_orders
  WHERE order_number = p_order_number
  LIMIT 1;

  IF v_order_id IS NOT NULL THEN
    -- Recover missing line items if an earlier partial write left store_order_items empty
    IF p_items IS NOT NULL AND jsonb_array_length(p_items) > 0 AND NOT EXISTS (
      SELECT 1 FROM public.store_order_items WHERE order_id = v_order_id
    ) THEN
      FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
      LOOP
        INSERT INTO public.store_order_items (
          order_id, product_name, variant_label, quantity, unit_price, total_price
        ) VALUES (
          v_order_id,
          COALESCE(v_item->>'name', 'Product'),
          COALESCE(v_item->>'sizeLabel', v_item->>'variant', ''),
          GREATEST(1, COALESCE((v_item->>'quantity')::INT, 1)),
          COALESCE((v_item->>'unitPrice')::NUMERIC, (v_item->>'price')::NUMERIC, 0),
          COALESCE((v_item->>'totalPrice')::NUMERIC, (v_item->>'unitPrice')::NUMERIC, 0)
        );
      END LOOP;
    END IF;
    RETURN v_order_id;
  END IF;

  INSERT INTO public.store_orders (
    order_number,
    customer_name,
    customer_email,
    customer_phone,
    shipping_address,
    city,
    state,
    pincode,
    total_amount,
    currency,
    payment_method,
    payment_status,
    order_status,
    fulfillment_status
  ) VALUES (
    p_order_number,
    p_customer_name,
    p_customer_email,
    p_customer_phone,
    p_shipping_address,
    p_city,
    p_state,
    p_pincode,
    p_total_amount,
    COALESCE(NULLIF(p_currency, ''), 'INR'),
    COALESCE(NULLIF(p_payment_method, ''), 'razorpay_online'),
    'paid',
    'confirmed',
    'unfulfilled'
  )
  RETURNING id INTO v_order_id;

  IF p_items IS NOT NULL AND jsonb_array_length(p_items) > 0 THEN
    FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
    LOOP
      INSERT INTO public.store_order_items (
        order_id,
        product_name,
        variant_label,
        quantity,
        unit_price,
        total_price
      ) VALUES (
        v_order_id,
        COALESCE(v_item->>'name', 'Product'),
        COALESCE(v_item->>'sizeLabel', v_item->>'variant', ''),
        GREATEST(1, COALESCE((v_item->>'quantity')::INT, 1)),
        COALESCE((v_item->>'unitPrice')::NUMERIC, (v_item->>'price')::NUMERIC, 0),
        COALESCE((v_item->>'totalPrice')::NUMERIC, (v_item->>'unitPrice')::NUMERIC, 0)
      );
    END LOOP;
  END IF;

  INSERT INTO public.order_audit_logs (
    order_id,
    actor_id,
    action,
    details
  ) VALUES (
    v_order_id,
    'razorpay_verify',
    'order_created_verified_payment',
    jsonb_build_object(
      'razorpay_order_id', p_order_number,
      'razorpay_payment_id', p_razorpay_payment_id,
      'total_amount', p_total_amount
    )
  );

  RETURN v_order_id;
END;
$$;

REVOKE ALL ON FUNCTION public.persist_verified_store_order(
  TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, NUMERIC, TEXT, TEXT, TEXT, JSONB
) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.persist_verified_store_order(
  TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, NUMERIC, TEXT, TEXT, TEXT, JSONB
) TO service_role;
