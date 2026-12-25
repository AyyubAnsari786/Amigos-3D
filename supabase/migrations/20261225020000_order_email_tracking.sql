-- ============================================================================
-- Amigos 3D Printing World — Order Email Tracking & Customer Confirmation
-- Migration: 20261225020000_order_email_tracking.sql
-- ============================================================================

-- 1. Extend public.orders with email delivery telemetry, customer email & payment metadata
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS customer_email text DEFAULT '' CHECK (char_length(coalesce(customer_email, '')) <= 160),
  ADD COLUMN IF NOT EXISTS payment_method text NOT NULL DEFAULT 'Studio Confirmation / COD' CHECK (char_length(payment_method) <= 80),
  ADD COLUMN IF NOT EXISTS payment_status text NOT NULL DEFAULT 'Pending' CHECK (payment_status IN ('Pending', 'Paid', 'Partially Paid', 'Failed', 'Refunded')),
  ADD COLUMN IF NOT EXISTS email_error text DEFAULT '' CHECK (char_length(coalesce(email_error, '')) <= 1000),
  ADD COLUMN IF NOT EXISTS email_attempts integer NOT NULL DEFAULT 0 CHECK (email_attempts >= 0),
  ADD COLUMN IF NOT EXISTS email_sent_at timestamptz,
  ADD COLUMN IF NOT EXISTS resend_message_id text DEFAULT '' CHECK (char_length(coalesce(resend_message_id, '')) <= 120),
  ADD COLUMN IF NOT EXISTS customer_email_status text NOT NULL DEFAULT 'skipped' CHECK (customer_email_status IN ('skipped', 'pending', 'sent', 'failed', 'unconfigured'));

CREATE INDEX IF NOT EXISTS idx_orders_email_status ON public.orders (email_status);

-- 2. Upgrade create_order_with_items RPC to persist customer_email, payment_method, payment_status
CREATE OR REPLACE FUNCTION public.create_order_with_items(
  p_order jsonb,
  p_items jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order_id text;
  v_order_number text;
  v_item_count integer := 0;
  v_item jsonb;
  v_qty integer;
  v_unit_price numeric(12, 2);
  v_line_total numeric(14, 2);
  v_prod_id text;
  v_subtotal numeric(14, 2);
  v_shipping numeric(12, 2);
  v_total numeric(14, 2);
  v_customer_email text;
  v_payment_method text;
  v_payment_status text;
  v_avail integer;
  v_is_pub boolean;
BEGIN
  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) < 1 OR jsonb_array_length(p_items) > 50 THEN
    RAISE EXCEPTION 'Order must contain between 1 and 50 items.';
  END IF;

  v_order_id := p_order ->> 'id';
  v_order_number := p_order ->> 'order_number';
  v_subtotal := greatest(1, coalesce((p_order ->> 'subtotal')::numeric, 1));
  v_shipping := greatest(0, coalesce((p_order ->> 'shipping_fee')::numeric, 0));
  v_total := greatest(1, coalesce((p_order ->> 'total_amount')::numeric, v_subtotal + v_shipping));
  v_customer_email := left(lower(coalesce(trim(p_order ->> 'customer_email'), '')), 160);
  v_payment_method := left(coalesce(nullif(trim(p_order ->> 'payment_method'), ''), 'Studio Confirmation / COD'), 80);
  v_payment_status := coalesce(nullif(trim(p_order ->> 'payment_status'), ''), 'Pending');
  IF v_payment_status NOT IN ('Pending', 'Paid', 'Partially Paid', 'Failed', 'Refunded') THEN
    v_payment_status := 'Pending';
  END IF;

  -- Validate quantities and stock availability atomically
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_qty := (v_item ->> 'quantity')::integer;
    IF v_qty IS NULL OR v_qty < 1 OR v_qty > 200 THEN
      RAISE EXCEPTION 'Invalid item quantity.';
    END IF;
    v_prod_id := nullif(trim(coalesce(v_item ->> 'product_id', '')), '');
    IF v_prod_id IS NOT NULL THEN
      SELECT p.stock, (p.is_published AND p.status = 'published')
        INTO v_avail, v_is_pub
        FROM public.products p
        WHERE p.id = v_prod_id
        FOR UPDATE;
      IF FOUND THEN
        IF NOT v_is_pub THEN
          RAISE EXCEPTION 'Product % is no longer available.', coalesce(v_item ->> 'product_name', v_prod_id);
        END IF;
        IF v_avail < v_qty THEN
          RAISE EXCEPTION 'Insufficient stock for %. Available: %.', coalesce(v_item ->> 'product_name', v_prod_id), v_avail;
        END IF;
      END IF;
    END IF;
    v_item_count := v_item_count + v_qty;
  END LOOP;

  INSERT INTO public.orders (
    id, order_number, user_id, customer_name, customer_email, mobile, whatsapp,
    address, city, state, pin_code, order_notes,
    payment_method, payment_status,
    subtotal, shipping_fee, total_amount, item_count, status, email_status,
    customer_email_status, inventory_deducted
  ) VALUES (
    v_order_id,
    v_order_number,
    auth.uid(),
    trim(p_order ->> 'customer_name'),
    v_customer_email,
    trim(p_order ->> 'mobile'),
    coalesce(trim(p_order ->> 'whatsapp'), ''),
    trim(p_order ->> 'address'),
    trim(p_order ->> 'city'),
    trim(p_order ->> 'state'),
    trim(p_order ->> 'pin_code'),
    coalesce(trim(p_order ->> 'order_notes'), ''),
    v_payment_method,
    v_payment_status,
    v_subtotal,
    v_shipping,
    v_total,
    v_item_count,
    'Pending Confirmation',
    'pending',
    CASE WHEN v_customer_email <> '' THEN 'pending' ELSE 'skipped' END,
    true
  );

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_qty := (v_item ->> 'quantity')::integer;
    v_unit_price := greatest(0, coalesce((v_item ->> 'unit_price')::numeric, 1));
    v_line_total := v_unit_price * v_qty;
    v_prod_id := nullif(trim(coalesce(v_item ->> 'product_id', '')), '');

    IF v_prod_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.products WHERE id = v_prod_id) THEN
      v_prod_id := NULL;
    END IF;

    INSERT INTO public.order_items (
      id, order_id, product_id, product_name, image_url,
      unit_price, quantity, line_total,
      selected_size, selected_color, selected_material,
      customization_notes, reference_file_url
    ) VALUES (
      v_item ->> 'id',
      v_order_id,
      v_prod_id,
      left(trim(v_item ->> 'product_name'), 160),
      left(coalesce(trim(v_item ->> 'image_url'), ''), 600),
      v_unit_price,
      v_qty,
      v_line_total,
      left(coalesce(trim(v_item ->> 'selected_size'), ''), 60),
      left(coalesce(trim(v_item ->> 'selected_color'), ''), 60),
      left(coalesce(trim(v_item ->> 'selected_material'), ''), 80),
      left(coalesce(trim(v_item ->> 'customization_notes'), ''), 600),
      left(coalesce(trim(v_item ->> 'reference_file_url'), ''), 600)
    );

    -- Deduct stock atomically and log audit movement when linked to a catalog product
    IF v_prod_id IS NOT NULL THEN
      SELECT stock INTO v_avail FROM public.products WHERE id = v_prod_id FOR UPDATE;
      IF FOUND THEN
        UPDATE public.products
          SET stock = greatest(0, stock - v_qty),
              in_stock = (greatest(0, stock - v_qty) > 0 AND status = 'published')
          WHERE id = v_prod_id;

        IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'inventory') THEN
          UPDATE public.inventory
            SET available_quantity = greatest(0, available_quantity - v_qty),
                total_quantity = greatest(0, total_quantity - v_qty)
            WHERE product_id = v_prod_id;
        END IF;

        IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'inventory_movements') THEN
          INSERT INTO public.inventory_movements (
            product_id, change_amount, previous_available, new_available,
            movement_type, reason, order_id
          ) VALUES (
            v_prod_id,
            -v_qty,
            v_avail,
            greatest(0, v_avail - v_qty),
            'order_confirmed',
            'Automatic deduction for order ' || v_order_number,
            v_order_id
          );
        END IF;
      END IF;
    END IF;
  END LOOP;

  RETURN jsonb_build_object(
    'order_id', v_order_id,
    'order_number', v_order_number,
    'item_count', v_item_count
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.create_order_with_items(jsonb, jsonb) TO anon, authenticated;
