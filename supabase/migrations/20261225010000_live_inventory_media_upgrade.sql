-- ============================================================================
-- Amigos 3D Printing World — Live Inventory, Media, Printers & Single-Admin RBAC
-- Migration: 20261225010000_live_inventory_media_upgrade.sql
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Enforce STRICT Single-Admin Authorization: ONLY amigos3dworld@gmail.com
-- ----------------------------------------------------------------------------
DELETE FROM public.admins
WHERE lower(email) <> 'amigos3dworld@gmail.com';

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT auth.uid() IS NOT NULL
    AND lower(coalesce(auth.jwt() ->> 'email', '')) = 'amigos3dworld@gmail.com'
    AND EXISTS (
      SELECT 1
      FROM public.admins a
      WHERE a.user_id = auth.uid()
        AND lower(a.email) = 'amigos3dworld@gmail.com'
    );
$$;

-- Only bootstrap verified amigos3dworld@gmail.com; NEVER grant admin to other signups
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name, avatar_url)
  VALUES (
    NEW.id,
    lower(coalesce(NEW.email, '')),
    coalesce(NEW.raw_user_meta_data ->> 'full_name', NEW.raw_user_meta_data ->> 'name'),
    NEW.raw_user_meta_data ->> 'avatar_url'
  )
  ON CONFLICT (id) DO UPDATE
    SET email = EXCLUDED.email,
        full_name = coalesce(EXCLUDED.full_name, public.profiles.full_name),
        avatar_url = coalesce(EXCLUDED.avatar_url, public.profiles.avatar_url),
        updated_at = now();

  IF NEW.email_confirmed_at IS NOT NULL
     AND lower(coalesce(NEW.email, '')) = 'amigos3dworld@gmail.com' THEN
    INSERT INTO public.admins (user_id, email, display_name, role)
    VALUES (
      NEW.id,
      'amigos3dworld@gmail.com',
      coalesce(NEW.raw_user_meta_data ->> 'full_name', 'Amigos 3D Admin'),
      'owner'
    )
    ON CONFLICT (user_id) DO NOTHING;
  END IF;

  RETURN NEW;
END;
$$;

-- Ensure existing profile users cannot escalate privileges or edit protected admin columns
DROP POLICY IF EXISTS profiles_insert_own ON public.profiles;
CREATE POLICY profiles_insert_own ON public.profiles
  FOR INSERT WITH CHECK (auth.uid() = id);

-- ----------------------------------------------------------------------------
-- 2. Extend Products Table with SKU, Publishing, Tags, Videos & Specs
-- ----------------------------------------------------------------------------
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS sku text UNIQUE,
  ADD COLUMN IF NOT EXISTS tags text[] NOT NULL DEFAULT '{}'::text[],
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'published' CHECK (status IN ('draft', 'published', 'archived')),
  ADD COLUMN IF NOT EXISTS is_published boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS low_stock_threshold integer NOT NULL DEFAULT 5 CHECK (low_stock_threshold >= 0 AND low_stock_threshold <= 10000),
  ADD COLUMN IF NOT EXISTS reserved_stock integer NOT NULL DEFAULT 0 CHECK (reserved_stock >= 0),
  ADD COLUMN IF NOT EXISTS videos text[] NOT NULL DEFAULT '{}'::text[] CHECK (coalesce(array_length(videos, 1), 0) <= 6),
  ADD COLUMN IF NOT EXISTS specifications jsonb NOT NULL DEFAULT '{}'::jsonb;

CREATE INDEX IF NOT EXISTS idx_products_published ON public.products (is_published, status);

-- Update storefront product visibility RLS: customers NEVER see unpublished/draft products
DROP POLICY IF EXISTS products_select_public ON public.products;
CREATE POLICY products_select_public ON public.products
  FOR SELECT USING ((is_published = true AND status = 'published') OR public.is_admin());

-- ----------------------------------------------------------------------------
-- 3. Normalized Product Media Table (Metadata & References ONLY — NO binaries)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.product_media (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id text REFERENCES public.products(id) ON DELETE CASCADE,
  bucket_id text NOT NULL CHECK (bucket_id IN ('product-images', 'product-videos', 'printer-images', 'inventory-media', 'product-assets')),
  object_path text NOT NULL UNIQUE,
  public_url text NOT NULL,
  media_type text NOT NULL CHECK (media_type IN ('image', 'video', 'model')),
  mime_type text NOT NULL,
  file_name text NOT NULL DEFAULT '',
  file_size bigint NOT NULL CHECK (file_size > 0 AND file_size <= 52428800),
  is_primary boolean NOT NULL DEFAULT false,
  sort_order integer NOT NULL DEFAULT 0,
  uploaded_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_product_media_product_id ON public.product_media (product_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_product_media_bucket ON public.product_media (bucket_id, created_at DESC);

ALTER TABLE public.product_media ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS product_media_select_public ON public.product_media;
CREATE POLICY product_media_select_public ON public.product_media
  FOR SELECT USING (
    public.is_admin()
    OR (
      product_id IS NOT NULL
      AND bucket_id IN ('product-images', 'product-videos', 'product-assets')
      AND EXISTS (
        SELECT 1 FROM public.products p
        WHERE p.id = product_media.product_id
          AND p.is_published = true
          AND p.status = 'published'
      )
    )
  );
DROP POLICY IF EXISTS product_media_admin_all ON public.product_media;
CREATE POLICY product_media_admin_all ON public.product_media
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- ----------------------------------------------------------------------------
-- 4. Printer Inventory Table (Admin-Only Hardware Records)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.printer_inventory (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 120),
  model text NOT NULL DEFAULT '' CHECK (char_length(model) <= 120),
  serial_number text UNIQUE,
  build_volume text DEFAULT '' CHECK (char_length(coalesce(build_volume, '')) <= 80),
  status text NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Printing', 'Maintenance', 'Offline')),
  image_url text DEFAULT '' CHECK (char_length(coalesce(image_url, '')) <= 600),
  last_service_date date,
  notes text DEFAULT '' CHECK (char_length(coalesce(notes, '')) <= 1000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_printer_inventory_updated_at ON public.printer_inventory;
CREATE TRIGGER trg_printer_inventory_updated_at
  BEFORE UPDATE ON public.printer_inventory
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.printer_inventory ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS printer_inventory_admin_all ON public.printer_inventory;
CREATE POLICY printer_inventory_admin_all ON public.printer_inventory
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- ----------------------------------------------------------------------------
-- 5. Live Inventory & Immutable Stock Movement Audit Tables
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.inventory (
  product_id text PRIMARY KEY REFERENCES public.products(id) ON DELETE CASCADE,
  total_quantity integer NOT NULL DEFAULT 0 CHECK (total_quantity >= 0),
  available_quantity integer NOT NULL DEFAULT 0 CHECK (available_quantity >= 0),
  reserved_quantity integer NOT NULL DEFAULT 0 CHECK (reserved_quantity >= 0),
  min_threshold integer NOT NULL DEFAULT 5 CHECK (min_threshold >= 0),
  stock_status text NOT NULL DEFAULT 'In Stock' CHECK (stock_status IN ('In Stock', 'Low Stock', 'Out of Stock', 'Unavailable')),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.inventory_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id text NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  change_amount integer NOT NULL,
  previous_available integer NOT NULL CHECK (previous_available >= 0),
  new_available integer NOT NULL CHECK (new_available >= 0),
  movement_type text NOT NULL CHECK (movement_type IN ('restock', 'manual_adjustment', 'order_reserved', 'order_confirmed', 'order_cancelled', 'damage_loss')),
  reason text NOT NULL DEFAULT '' CHECK (char_length(reason) <= 400),
  order_id text REFERENCES public.orders(id) ON DELETE SET NULL,
  adjusted_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_inventory_movements_product ON public.inventory_movements (product_id, created_at DESC);

-- Auto-compute stock status trigger
CREATE OR REPLACE FUNCTION public.compute_inventory_status()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.stock_status <> 'Unavailable' THEN
    IF NEW.available_quantity <= 0 THEN
      NEW.stock_status := 'Out of Stock';
    ELSIF NEW.available_quantity <= NEW.min_threshold THEN
      NEW.stock_status := 'Low Stock';
    ELSE
      NEW.stock_status := 'In Stock';
    END IF;
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_inventory_status ON public.inventory;
CREATE TRIGGER trg_inventory_status
  BEFORE INSERT OR UPDATE ON public.inventory
  FOR EACH ROW EXECUTE FUNCTION public.compute_inventory_status();

-- Keep inventory row synced whenever admin creates or updates a product
CREATE OR REPLACE FUNCTION public.sync_product_to_inventory()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.inventory (product_id, total_quantity, available_quantity, reserved_quantity, min_threshold, stock_status)
  VALUES (
    NEW.id,
    greatest(0, coalesce(NEW.stock, 0) + coalesce(NEW.reserved_stock, 0)),
    greatest(0, coalesce(NEW.stock, 0)),
    greatest(0, coalesce(NEW.reserved_stock, 0)),
    greatest(0, coalesce(NEW.low_stock_threshold, 5)),
    CASE
      WHEN NEW.status = 'archived' THEN 'Unavailable'
      WHEN coalesce(NEW.stock, 0) <= 0 THEN 'Out of Stock'
      WHEN coalesce(NEW.stock, 0) <= coalesce(NEW.low_stock_threshold, 5) THEN 'Low Stock'
      ELSE 'In Stock'
    END
  )
  ON CONFLICT (product_id) DO UPDATE
    SET total_quantity = greatest(0, coalesce(NEW.stock, 0) + coalesce(NEW.reserved_stock, 0)),
        available_quantity = greatest(0, coalesce(NEW.stock, 0)),
        reserved_quantity = greatest(0, coalesce(NEW.reserved_stock, 0)),
        min_threshold = greatest(0, coalesce(NEW.low_stock_threshold, 5)),
        stock_status = CASE
          WHEN NEW.status = 'archived' THEN 'Unavailable'
          WHEN coalesce(NEW.stock, 0) <= 0 THEN 'Out of Stock'
          WHEN coalesce(NEW.stock, 0) <= coalesce(NEW.low_stock_threshold, 5) THEN 'Low Stock'
          ELSE 'In Stock'
        END;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_product_inventory ON public.products;
CREATE TRIGGER trg_sync_product_inventory
  AFTER INSERT OR UPDATE OF stock, reserved_stock, low_stock_threshold, status ON public.products
  FOR EACH ROW EXECUTE FUNCTION public.sync_product_to_inventory();

-- Backfill inventory rows for any existing products
INSERT INTO public.inventory (product_id, total_quantity, available_quantity, reserved_quantity, min_threshold)
SELECT id, greatest(0, stock + reserved_stock), greatest(0, stock), greatest(0, reserved_stock), greatest(0, low_stock_threshold)
FROM public.products
ON CONFLICT (product_id) DO NOTHING;

ALTER TABLE public.inventory ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_movements ENABLE ROW LEVEL SECURITY;

-- Internal inventory tables are strictly ADMIN ONLY (customers see only published products.stock / in_stock)
DROP POLICY IF EXISTS inventory_admin_all ON public.inventory;
CREATE POLICY inventory_admin_all ON public.inventory
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS inventory_movements_admin_select ON public.inventory_movements;
CREATE POLICY inventory_movements_admin_select ON public.inventory_movements
  FOR SELECT USING (public.is_admin());
DROP POLICY IF EXISTS inventory_movements_admin_insert ON public.inventory_movements;
CREATE POLICY inventory_movements_admin_insert ON public.inventory_movements
  FOR INSERT WITH CHECK (public.is_admin());

-- ----------------------------------------------------------------------------
-- 6. Extend Orders Statuses to Full Requested Lifecycle
-- ----------------------------------------------------------------------------
ALTER TABLE public.orders DROP CONSTRAINT IF EXISTS orders_status_check;
ALTER TABLE public.orders
  ADD CONSTRAINT orders_status_check CHECK (
    status IN (
      'New',
      'Pending',
      'Pending Confirmation',
      'Confirmed',
      'Processing',
      'Ready',
      'Shipped',
      'Delivered',
      'Completed',
      'Cancelled'
    )
  );

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS internal_notes text DEFAULT '' CHECK (char_length(coalesce(internal_notes, '')) <= 2000),
  ADD COLUMN IF NOT EXISTS inventory_deducted boolean NOT NULL DEFAULT false;

-- Atomic admin stock adjustment RPC (prevents negative stock via FOR UPDATE row lock)
CREATE OR REPLACE FUNCTION public.adjust_product_inventory(
  p_product_id text,
  p_delta integer,
  p_reason text,
  p_movement_type text DEFAULT 'manual_adjustment'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_prev integer;
  v_next integer;
  v_reserved integer;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Unauthorized: admin access required.';
  END IF;

  IF p_movement_type NOT IN ('restock', 'manual_adjustment', 'damage_loss') THEN
    RAISE EXCEPTION 'Invalid movement type.';
  END IF;

  SELECT stock, reserved_stock
  INTO v_prev, v_reserved
  FROM public.products
  WHERE id = p_product_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Product not found.';
  END IF;

  v_next := v_prev + p_delta;
  IF v_next < 0 THEN
    RAISE EXCEPTION 'Stock cannot be reduced below zero (available: %).', v_prev;
  END IF;

  UPDATE public.products
  SET stock = v_next,
      in_stock = (v_next > 0 AND status = 'published'),
      updated_at = now()
  WHERE id = p_product_id;

  INSERT INTO public.inventory_movements (
    product_id, change_amount, previous_available, new_available,
    movement_type, reason, adjusted_by
  ) VALUES (
    p_product_id,
    p_delta,
    v_prev,
    v_next,
    p_movement_type,
    coalesce(nullif(trim(p_reason), ''), 'Manual stock adjustment'),
    auth.uid()
  );

  RETURN jsonb_build_object(
    'product_id', p_product_id,
    'previous_available', v_prev,
    'new_available', v_next,
    'reserved', v_reserved
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.adjust_product_inventory(text, integer, text, text) TO authenticated;

-- Atomic order status update RPC (safely reserves/restores stock on Confirm / Cancel)
CREATE OR REPLACE FUNCTION public.update_order_status_atomic(
  p_order_id text,
  p_new_status text,
  p_internal_notes text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_item record;
  v_prev integer;
  v_next integer;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Unauthorized: admin access required.';
  END IF;

  IF p_new_status NOT IN ('New', 'Pending', 'Pending Confirmation', 'Confirmed', 'Processing', 'Ready', 'Shipped', 'Delivered', 'Completed', 'Cancelled') THEN
    RAISE EXCEPTION 'Invalid order status.';
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found.';
  END IF;

  -- Restore stock if cancelling an order whose stock was previously deducted
  IF p_new_status = 'Cancelled' AND v_order.inventory_deducted = true THEN
    FOR v_item IN SELECT product_id, quantity FROM public.order_items WHERE order_id = p_order_id AND product_id IS NOT NULL
    LOOP
      SELECT stock INTO v_prev FROM public.products WHERE id = v_item.product_id FOR UPDATE;
      IF FOUND THEN
        v_next := v_prev + v_item.quantity;
        UPDATE public.products
        SET stock = v_next,
            reserved_stock = greatest(0, reserved_stock - v_item.quantity),
            in_stock = (v_next > 0 AND status = 'published')
        WHERE id = v_item.product_id;

        INSERT INTO public.inventory_movements (
          product_id, change_amount, previous_available, new_available,
          movement_type, reason, order_id, adjusted_by
        ) VALUES (
          v_item.product_id, v_item.quantity, v_prev, v_next,
          'order_cancelled', 'Order ' || v_order.order_number || ' cancelled', p_order_id, auth.uid()
        );
      END IF;
    END LOOP;

    UPDATE public.orders
    SET status = p_new_status,
        inventory_deducted = false,
        internal_notes = coalesce(p_internal_notes, internal_notes),
        updated_at = now()
    WHERE id = p_order_id;
  -- Deduct stock if confirming an order whose stock has not yet been deducted
  ELSIF p_new_status IN ('Confirmed', 'Processing', 'Ready', 'Shipped', 'Delivered', 'Completed')
        AND v_order.inventory_deducted = false THEN
    FOR v_item IN SELECT product_id, quantity, product_name FROM public.order_items WHERE order_id = p_order_id AND product_id IS NOT NULL
    LOOP
      SELECT stock INTO v_prev FROM public.products WHERE id = v_item.product_id FOR UPDATE;
      IF FOUND THEN
        v_next := v_prev - v_item.quantity;
        IF v_next < 0 THEN
          RAISE EXCEPTION 'Insufficient stock for % (available: %, requested: %).', v_item.product_name, v_prev, v_item.quantity;
        END IF;
        UPDATE public.products
        SET stock = v_next,
            in_stock = (v_next > 0 AND status = 'published')
        WHERE id = v_item.product_id;

        INSERT INTO public.inventory_movements (
          product_id, change_amount, previous_available, new_available,
          movement_type, reason, order_id, adjusted_by
        ) VALUES (
          v_item.product_id, -v_item.quantity, v_prev, v_next,
          'order_confirmed', 'Order ' || v_order.order_number || ' confirmed', p_order_id, auth.uid()
        );
      END IF;
    END LOOP;

    UPDATE public.orders
    SET status = p_new_status,
        inventory_deducted = true,
        internal_notes = coalesce(p_internal_notes, internal_notes),
        updated_at = now()
    WHERE id = p_order_id;
  ELSE
    UPDATE public.orders
    SET status = p_new_status,
        internal_notes = coalesce(p_internal_notes, internal_notes),
        updated_at = now()
    WHERE id = p_order_id;
  END IF;

  RETURN jsonb_build_object('order_id', p_order_id, 'status', p_new_status);
END;
$$;

GRANT EXECUTE ON FUNCTION public.update_order_status_atomic(text, text, text) TO authenticated;

-- Upgrade create_order_with_items to enforce published status & atomic stock checks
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
  v_prod record;
  v_subtotal numeric(14, 2);
  v_shipping numeric(12, 2);
  v_total numeric(14, 2);
BEGIN
  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) < 1 OR jsonb_array_length(p_items) > 50 THEN
    RAISE EXCEPTION 'Order must contain between 1 and 50 items.';
  END IF;

  v_order_id := p_order ->> 'id';
  v_order_number := p_order ->> 'order_number';
  v_subtotal := greatest(1, coalesce((p_order ->> 'subtotal')::numeric, 1));
  v_shipping := greatest(0, coalesce((p_order ->> 'shipping_fee')::numeric, 0));
  v_total := greatest(1, coalesce((p_order ->> 'total_amount')::numeric, v_subtotal + v_shipping));

  -- Validate quantities and stock availability atomically
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_qty := (v_item ->> 'quantity')::integer;
    IF v_qty IS NULL OR v_qty < 1 OR v_qty > 200 THEN
      RAISE EXCEPTION 'Invalid item quantity.';
    END IF;
    v_prod_id := nullif(trim(coalesce(v_item ->> 'product_id', '')), '');
    IF v_prod_id IS NOT NULL THEN
      SELECT id, name, stock, is_published, status INTO v_prod
      FROM public.products
      WHERE id = v_prod_id
      FOR UPDATE;
      IF FOUND THEN
        IF NOT v_prod.is_published OR v_prod.status <> 'published' THEN
          RAISE EXCEPTION 'Product % is no longer available.', v_prod.name;
        END IF;
        IF v_prod.stock < v_qty THEN
          RAISE EXCEPTION 'Insufficient stock for % (available: %).', v_prod.name, v_prod.stock;
        END IF;
      END IF;
    END IF;
    v_item_count := v_item_count + v_qty;
  END LOOP;

  INSERT INTO public.orders (
    id, order_number, user_id, customer_name, mobile, whatsapp,
    address, city, state, pin_code, order_notes,
    subtotal, shipping_fee, total_amount, item_count, status, email_status, inventory_deducted
  ) VALUES (
    v_order_id,
    v_order_number,
    auth.uid(),
    trim(p_order ->> 'customer_name'),
    trim(p_order ->> 'mobile'),
    coalesce(trim(p_order ->> 'whatsapp'), ''),
    trim(p_order ->> 'address'),
    trim(p_order ->> 'city'),
    trim(p_order ->> 'state'),
    trim(p_order ->> 'pin_code'),
    coalesce(trim(p_order ->> 'order_notes'), ''),
    v_subtotal,
    v_shipping,
    v_total,
    v_item_count,
    'Pending Confirmation',
    'pending',
    true
  );

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_qty := (v_item ->> 'quantity')::integer;
    v_unit_price := greatest(0, coalesce((v_item ->> 'unit_price')::numeric, 1));
    v_line_total := v_unit_price * v_qty;
    v_prod_id := nullif(trim(coalesce(v_item ->> 'product_id', '')), '');

    IF v_prod_id IS NOT NULL THEN
      SELECT id, stock INTO v_prod FROM public.products WHERE id = v_prod_id FOR UPDATE;
      IF FOUND THEN
        UPDATE public.products
        SET stock = greatest(0, stock - v_qty),
            in_stock = ((stock - v_qty) > 0 AND status = 'published')
        WHERE id = v_prod_id;

        INSERT INTO public.inventory_movements (
          product_id, change_amount, previous_available, new_available,
          movement_type, reason, order_id, adjusted_by
        ) VALUES (
          v_prod_id, -v_qty, v_prod.stock, greatest(0, v_prod.stock - v_qty),
          'order_reserved', 'Customer order ' || v_order_number, v_order_id, auth.uid()
        );
      ELSE
        v_prod_id := NULL;
      END IF;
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
  END LOOP;

  RETURN jsonb_build_object(
    'order_id', v_order_id,
    'order_number', v_order_number,
    'item_count', v_item_count
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.create_order_with_items(jsonb, jsonb) TO anon, authenticated;

-- ----------------------------------------------------------------------------
-- 7. Dedicated Supabase Storage Buckets & Hardened Policies
-- ----------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('product-images', 'product-images', true, 8388608, ARRAY['image/jpeg', 'image/png', 'image/webp']),
  ('product-videos', 'product-videos', true, 52428800, ARRAY['video/webm']),
  ('printer-images', 'printer-images', true, 8388608, ARRAY['image/jpeg', 'image/png', 'image/webp']),
  ('inventory-media', 'inventory-media', true, 52428800, ARRAY['image/jpeg', 'image/png', 'image/webp', 'video/webm'])
ON CONFLICT (id) DO NOTHING;

-- Public read access for storefront media buckets; write/replace/delete strictly admin-only
DROP POLICY IF EXISTS media_buckets_public_read ON storage.objects;
CREATE POLICY media_buckets_public_read ON storage.objects
  FOR SELECT USING (bucket_id IN ('product-images', 'product-videos', 'printer-images', 'inventory-media'));

DROP POLICY IF EXISTS media_buckets_admin_insert ON storage.objects;
CREATE POLICY media_buckets_admin_insert ON storage.objects
  FOR INSERT WITH CHECK (
    bucket_id IN ('product-images', 'product-videos', 'printer-images', 'inventory-media')
    AND public.is_admin()
  );

DROP POLICY IF EXISTS media_buckets_admin_update ON storage.objects;
CREATE POLICY media_buckets_admin_update ON storage.objects
  FOR UPDATE USING (
    bucket_id IN ('product-images', 'product-videos', 'printer-images', 'inventory-media')
    AND public.is_admin()
  );

DROP POLICY IF EXISTS media_buckets_admin_delete ON storage.objects;
CREATE POLICY media_buckets_admin_delete ON storage.objects
  FOR DELETE USING (
    bucket_id IN ('product-images', 'product-videos', 'printer-images', 'inventory-media')
    AND public.is_admin()
  );

-- ----------------------------------------------------------------------------
-- 8. Enable Realtime on New Live Tables
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.product_media;
    ALTER PUBLICATION supabase_realtime ADD TABLE public.inventory;
    ALTER PUBLICATION supabase_realtime ADD TABLE public.printer_inventory;
  END IF;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
