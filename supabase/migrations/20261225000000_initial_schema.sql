-- ============================================================================
-- Amigos 3D Printing World — Complete Supabase PostgreSQL Schema & RLS Policy
-- Migration: 20261225000000_initial_schema.sql
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- Shared trigger helper for updated_at timestamps
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- ----------------------------------------------------------------------------
-- 1. User Profiles (linked to Supabase Auth users)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL UNIQUE,
  full_name text,
  phone text,
  avatar_url text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 2. Admin Registry (database-enforced RBAC; never rely on frontend alone)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.admins (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL UNIQUE,
  display_name text,
  role text NOT NULL DEFAULT 'admin' CHECK (role IN ('owner', 'admin')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_admins_email ON public.admins (lower(email));

-- Check whether the current authenticated user is a verified admin
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.admins a
    WHERE a.user_id = auth.uid()
  );
$$;

-- Automatically create profile (and bootstrap initial owner admin if matching email)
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
    coalesce(NEW.email, ''),
    coalesce(NEW.raw_user_meta_data ->> 'full_name', NEW.raw_user_meta_data ->> 'name'),
    NEW.raw_user_meta_data ->> 'avatar_url'
  )
  ON CONFLICT (id) DO UPDATE
    SET email = EXCLUDED.email,
        full_name = coalesce(EXCLUDED.full_name, public.profiles.full_name),
        avatar_url = coalesce(EXCLUDED.avatar_url, public.profiles.avatar_url),
        updated_at = now();

  -- Bootstrap verified initial studio owners into admins table
  IF NEW.email_confirmed_at IS NOT NULL
     AND lower(coalesce(NEW.email, '')) IN ('iamayyubansari@gmail.com', 'amigos3dworld@gmail.com') THEN
    INSERT INTO public.admins (user_id, email, display_name, role)
    VALUES (
      NEW.id,
      lower(NEW.email),
      coalesce(NEW.raw_user_meta_data ->> 'full_name', 'Studio Owner'),
      'owner'
    )
    ON CONFLICT (user_id) DO NOTHING;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT OR UPDATE OF email_confirmed_at ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ----------------------------------------------------------------------------
-- 3. Storefront Configuration (single public record id = 'store')
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.site_config (
  id text PRIMARY KEY CHECK (id = 'store'),
  announcement_text text NOT NULL DEFAULT '' CHECK (char_length(announcement_text) <= 200),
  hero_headline text NOT NULL CHECK (char_length(hero_headline) BETWEEN 3 AND 140),
  hero_subtitle text NOT NULL DEFAULT '' CHECK (char_length(hero_subtitle) <= 280),
  business_phone text NOT NULL DEFAULT '' CHECK (char_length(business_phone) <= 30),
  whatsapp_number text NOT NULL DEFAULT '' CHECK (char_length(whatsapp_number) <= 24),
  business_email text NOT NULL DEFAULT 'amigos3dworld@gmail.com' CHECK (char_length(business_email) <= 160),
  business_address text NOT NULL DEFAULT 'Yemmiganur, Andhra Pradesh, India' CHECK (char_length(business_address) <= 400),
  map_embed_url text DEFAULT '' CHECK (char_length(coalesce(map_embed_url, '')) <= 800),
  instagram_url text DEFAULT 'https://www.instagram.com/amigos_3d_printer/' CHECK (char_length(coalesce(instagram_url, '')) <= 300),
  youtube_url text DEFAULT '' CHECK (char_length(coalesce(youtube_url, '')) <= 300),
  facebook_url text DEFAULT '' CHECK (char_length(coalesce(facebook_url, '')) <= 300),
  free_shipping_threshold numeric(12, 2) NOT NULL DEFAULT 0 CHECK (free_shipping_threshold >= 0 AND free_shipping_threshold <= 1000000),
  flat_shipping_fee numeric(12, 2) NOT NULL DEFAULT 0 CHECK (flat_shipping_fee >= 0 AND flat_shipping_fee <= 100000),
  currency_symbol text NOT NULL DEFAULT '₹' CHECK (char_length(currency_symbol) BETWEEN 1 AND 8),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_site_config_updated_at
  BEFORE UPDATE ON public.site_config
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 4. Product Categories
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.categories (
  id text PRIMARY KEY CHECK (id ~ '^[a-zA-Z0-9_-]{1,128}$'),
  name text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 80),
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9-]{2,90}$'),
  description text NOT NULL DEFAULT '' CHECK (char_length(description) <= 400),
  image_url text NOT NULL DEFAULT '' CHECK (char_length(image_url) <= 500),
  sort_order integer NOT NULL DEFAULT 0 CHECK (sort_order >= 0 AND sort_order <= 10000),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_categories_active_order ON public.categories (is_active, sort_order ASC);

CREATE TRIGGER trg_categories_updated_at
  BEFORE UPDATE ON public.categories
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 5. Products
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.products (
  id text PRIMARY KEY CHECK (id ~ '^[a-zA-Z0-9_-]{1,128}$'),
  name text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 140),
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9-]{2,150}$'),
  category_id text REFERENCES public.categories(id) ON DELETE SET NULL,
  category_name text NOT NULL CHECK (char_length(category_name) BETWEEN 1 AND 80),
  description text NOT NULL CHECK (char_length(description) BETWEEN 5 AND 2500),
  price numeric(12, 2) NOT NULL DEFAULT 0 CHECK (price >= 0 AND price <= 10000000),
  compare_at_price numeric(12, 2) DEFAULT 0 CHECK (coalesce(compare_at_price, 0) >= 0 AND coalesce(compare_at_price, 0) <= 10000000),
  stock integer NOT NULL DEFAULT 0 CHECK (stock >= 0 AND stock <= 100000),
  in_stock boolean NOT NULL DEFAULT true,
  featured boolean NOT NULL DEFAULT false,
  best_seller boolean NOT NULL DEFAULT false,
  new_arrival boolean NOT NULL DEFAULT false,
  images text[] NOT NULL DEFAULT '{}'::text[] CHECK (coalesce(array_length(images, 1), 0) <= 8),
  model_url text NOT NULL DEFAULT '' CHECK (char_length(model_url) <= 600),
  model_format text NOT NULL DEFAULT 'procedural' CHECK (model_format IN ('glb', 'gltf', 'stl', 'procedural')),
  procedural_type text DEFAULT 'lotus' CHECK (char_length(coalesce(procedural_type, '')) <= 40),
  sizes text[] NOT NULL DEFAULT '{}'::text[] CHECK (coalesce(array_length(sizes, 1), 0) <= 8),
  colors text[] NOT NULL DEFAULT '{}'::text[] CHECK (coalesce(array_length(colors, 1), 0) <= 10),
  materials text[] NOT NULL DEFAULT '{}'::text[] CHECK (coalesce(array_length(materials, 1), 0) <= 8),
  dimensions text DEFAULT '' CHECK (char_length(coalesce(dimensions, '')) <= 120),
  weight_grams integer DEFAULT 0 CHECK (coalesce(weight_grams, 0) >= 0 AND coalesce(weight_grams, 0) <= 500000),
  lead_time_days text DEFAULT '4–6 business days' CHECK (char_length(coalesce(lead_time_days, '')) <= 60),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_products_category_id ON public.products (category_id);
CREATE INDEX IF NOT EXISTS idx_products_showcase ON public.products (featured, best_seller, new_arrival);
CREATE INDEX IF NOT EXISTS idx_products_created_at ON public.products (created_at DESC);

CREATE TRIGGER trg_products_updated_at
  BEFORE UPDATE ON public.products
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 6. Orders & Order Items (Normalized, Transaction-Safe Creation via RPC)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.orders (
  id text PRIMARY KEY CHECK (id ~ '^[a-zA-Z0-9_-]{1,128}$'),
  order_number text NOT NULL UNIQUE CHECK (order_number ~ '^[A-Z0-9-]{6,40}$'),
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  customer_name text NOT NULL CHECK (char_length(customer_name) BETWEEN 2 AND 120),
  mobile text NOT NULL CHECK (char_length(mobile) BETWEEN 7 AND 24),
  whatsapp text DEFAULT '' CHECK (char_length(coalesce(whatsapp, '')) <= 24),
  address text NOT NULL CHECK (char_length(address) BETWEEN 8 AND 400),
  city text NOT NULL CHECK (char_length(city) BETWEEN 2 AND 80),
  state text NOT NULL CHECK (char_length(state) BETWEEN 2 AND 80),
  pin_code text NOT NULL CHECK (char_length(pin_code) BETWEEN 4 AND 12),
  order_notes text DEFAULT '' CHECK (char_length(coalesce(order_notes, '')) <= 1000),
  subtotal numeric(14, 2) NOT NULL CHECK (subtotal > 0 AND subtotal <= 100000000),
  shipping_fee numeric(12, 2) NOT NULL DEFAULT 0 CHECK (shipping_fee >= 0 AND shipping_fee <= 100000),
  total_amount numeric(14, 2) NOT NULL CHECK (total_amount > 0 AND total_amount <= 100000000),
  item_count integer NOT NULL CHECK (item_count BETWEEN 1 AND 500),
  status text NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'Confirmed', 'Processing', 'Shipped', 'Delivered', 'Cancelled')),
  email_status text NOT NULL DEFAULT 'pending' CHECK (email_status IN ('pending', 'sent', 'unconfigured', 'failed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_orders_created_at ON public.orders (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_status ON public.orders (status);
CREATE INDEX IF NOT EXISTS idx_orders_user_id ON public.orders (user_id);

CREATE TRIGGER trg_orders_updated_at
  BEFORE UPDATE ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.order_items (
  id text PRIMARY KEY CHECK (id ~ '^[a-zA-Z0-9_-]{1,128}$'),
  order_id text NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  product_id text REFERENCES public.products(id) ON DELETE SET NULL,
  product_name text NOT NULL CHECK (char_length(product_name) BETWEEN 1 AND 160),
  image_url text DEFAULT '' CHECK (char_length(coalesce(image_url, '')) <= 600),
  unit_price numeric(12, 2) NOT NULL CHECK (unit_price >= 0 AND unit_price <= 10000000),
  quantity integer NOT NULL CHECK (quantity BETWEEN 1 AND 200),
  line_total numeric(14, 2) NOT NULL CHECK (line_total >= 0 AND line_total <= 100000000),
  selected_size text DEFAULT '' CHECK (char_length(coalesce(selected_size, '')) <= 60),
  selected_color text DEFAULT '' CHECK (char_length(coalesce(selected_color, '')) <= 60),
  selected_material text DEFAULT '' CHECK (char_length(coalesce(selected_material, '')) <= 80),
  customization_notes text DEFAULT '' CHECK (char_length(coalesce(customization_notes, '')) <= 600),
  reference_file_url text DEFAULT '' CHECK (char_length(coalesce(reference_file_url, '')) <= 600),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_order_items_order_id ON public.order_items (order_id);

-- Atomic guest/authenticated order creation RPC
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
BEGIN
  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) < 1 OR jsonb_array_length(p_items) > 50 THEN
    RAISE EXCEPTION 'Order must contain between 1 and 50 items.';
  END IF;

  v_order_id := p_order ->> 'id';
  v_order_number := p_order ->> 'order_number';
  v_subtotal := greatest(1, coalesce((p_order ->> 'subtotal')::numeric, 1));
  v_shipping := greatest(0, coalesce((p_order ->> 'shipping_fee')::numeric, 0));
  v_total := greatest(1, coalesce((p_order ->> 'total_amount')::numeric, v_subtotal + v_shipping));

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_qty := (v_item ->> 'quantity')::integer;
    IF v_qty IS NULL OR v_qty < 1 OR v_qty > 200 THEN
      RAISE EXCEPTION 'Invalid item quantity.';
    END IF;
    v_item_count := v_item_count + v_qty;
  END LOOP;

  INSERT INTO public.orders (
    id, order_number, user_id, customer_name, mobile, whatsapp,
    address, city, state, pin_code, order_notes,
    subtotal, shipping_fee, total_amount, item_count, status, email_status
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
    'Pending',
    'pending'
  );

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_qty := (v_item ->> 'quantity')::integer;
    v_unit_price := greatest(0, coalesce((v_item ->> 'unit_price')::numeric, 1));
    v_line_total := v_unit_price * v_qty;
    v_prod_id := nullif(trim(coalesce(v_item ->> 'product_id', '')), '');

    -- Only retain foreign key when product exists in catalog (supports custom commissions)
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
-- 7. Customer Contact Inquiries
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.inquiries (
  id text PRIMARY KEY CHECK (id ~ '^[a-zA-Z0-9_-]{1,128}$'),
  name text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 120),
  email text NOT NULL CHECK (char_length(email) BETWEEN 5 AND 160),
  phone text DEFAULT '' CHECK (char_length(coalesce(phone, '')) <= 24),
  subject text DEFAULT '' CHECK (char_length(coalesce(subject, '')) <= 160),
  message text NOT NULL CHECK (char_length(message) BETWEEN 5 AND 2000),
  status text NOT NULL DEFAULT 'New' CHECK (status IN ('New', 'Replied', 'Closed')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_inquiries_created_at ON public.inquiries (created_at DESC);

-- ----------------------------------------------------------------------------
-- 8. Storage File Metadata Audit Table
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.storage_files (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bucket_id text NOT NULL,
  object_path text NOT NULL UNIQUE,
  original_name text NOT NULL,
  mime_type text NOT NULL,
  size_bytes bigint NOT NULL CHECK (size_bytes > 0 AND size_bytes <= 26214400),
  is_public boolean NOT NULL DEFAULT false,
  uploaded_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ============================================================================
-- ROW LEVEL SECURITY (RLS) — Enabled on EVERY application table
-- ============================================================================

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admins ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.site_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inquiries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.storage_files ENABLE ROW LEVEL SECURITY;

-- Profiles: users read/update own profile; admins read all
CREATE POLICY profiles_select_own_or_admin ON public.profiles
  FOR SELECT USING (auth.uid() = id OR public.is_admin());
CREATE POLICY profiles_update_own ON public.profiles
  FOR UPDATE USING (auth.uid() = id) WITH CHECK (auth.uid() = id);
CREATE POLICY profiles_insert_own ON public.profiles
  FOR INSERT WITH CHECK (auth.uid() = id);

-- Admins: user can check own membership; full management only by existing admins
CREATE POLICY admins_select_own_or_admin ON public.admins
  FOR SELECT USING (auth.uid() = user_id OR public.is_admin());
CREATE POLICY admins_insert_admin ON public.admins
  FOR INSERT WITH CHECK (public.is_admin());
CREATE POLICY admins_update_admin ON public.admins
  FOR UPDATE USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY admins_delete_admin ON public.admins
  FOR DELETE USING (public.is_admin());

-- Site config: public read, admin write
CREATE POLICY site_config_select_public ON public.site_config
  FOR SELECT USING (true);
CREATE POLICY site_config_insert_admin ON public.site_config
  FOR INSERT WITH CHECK (public.is_admin());
CREATE POLICY site_config_update_admin ON public.site_config
  FOR UPDATE USING (public.is_admin()) WITH CHECK (public.is_admin());

-- Categories: active public read, admins see & manage all
CREATE POLICY categories_select_active_or_admin ON public.categories
  FOR SELECT USING (is_active = true OR public.is_admin());
CREATE POLICY categories_insert_admin ON public.categories
  FOR INSERT WITH CHECK (public.is_admin());
CREATE POLICY categories_update_admin ON public.categories
  FOR UPDATE USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY categories_delete_admin ON public.categories
  FOR DELETE USING (public.is_admin());

-- Products: public read, admin write/delete
CREATE POLICY products_select_public ON public.products
  FOR SELECT USING (true);
CREATE POLICY products_insert_admin ON public.products
  FOR INSERT WITH CHECK (public.is_admin());
CREATE POLICY products_update_admin ON public.products
  FOR UPDATE USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY products_delete_admin ON public.products
  FOR DELETE USING (public.is_admin());

-- Orders: guests insert ONLY via create_order_with_items() RPC; admins manage all
-- Authenticated users may read only their own orders (if signed in during checkout)
CREATE POLICY orders_select_own_or_admin ON public.orders
  FOR SELECT USING (public.is_admin() OR (auth.uid() IS NOT NULL AND auth.uid() = user_id));
CREATE POLICY orders_update_admin ON public.orders
  FOR UPDATE USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY orders_delete_admin ON public.orders
  FOR DELETE USING (public.is_admin());

-- Order items: mirror parent order visibility; admin-only delete
CREATE POLICY order_items_select_own_or_admin ON public.order_items
  FOR SELECT USING (
    public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.orders o
      WHERE o.id = order_items.order_id
        AND auth.uid() IS NOT NULL
        AND o.user_id = auth.uid()
    )
  );
CREATE POLICY order_items_delete_admin ON public.order_items
  FOR DELETE USING (public.is_admin());

-- Inquiries: public insert with status = 'New', admin-only select/update/delete
CREATE POLICY inquiries_insert_public ON public.inquiries
  FOR INSERT WITH CHECK (status = 'New');
CREATE POLICY inquiries_select_admin ON public.inquiries
  FOR SELECT USING (public.is_admin());
CREATE POLICY inquiries_update_admin ON public.inquiries
  FOR UPDATE USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY inquiries_delete_admin ON public.inquiries
  FOR DELETE USING (public.is_admin());

-- Storage metadata: admin only (private records)
CREATE POLICY storage_files_select_admin ON public.storage_files
  FOR SELECT USING (public.is_admin());
CREATE POLICY storage_files_insert_admin ON public.storage_files
  FOR INSERT WITH CHECK (public.is_admin());
CREATE POLICY storage_files_delete_admin ON public.storage_files
  FOR DELETE USING (public.is_admin());

-- ============================================================================
-- SUPABASE STORAGE BUCKETS & POLICIES
-- ============================================================================

-- Public catalog images and 3D models (read by everyone, modified by admins only)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'product-assets',
  'product-assets',
  true,
  26214400,
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'model/gltf-binary', 'model/gltf+json', 'application/octet-stream']
)
ON CONFLICT (id) DO NOTHING;

-- Private customer custom-print reference uploads (signed URLs via server only)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'custom-references',
  'custom-references',
  false,
  26214400,
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'model/gltf-binary', 'model/gltf+json', 'application/octet-stream']
)
ON CONFLICT (id) DO NOTHING;

-- Storage RLS policies
CREATE POLICY product_assets_public_read ON storage.objects
  FOR SELECT USING (bucket_id = 'product-assets');
CREATE POLICY product_assets_admin_insert ON storage.objects
  FOR INSERT WITH CHECK (bucket_id = 'product-assets' AND public.is_admin());
CREATE POLICY product_assets_admin_update ON storage.objects
  FOR UPDATE USING (bucket_id = 'product-assets' AND public.is_admin());
CREATE POLICY product_assets_admin_delete ON storage.objects
  FOR DELETE USING (bucket_id = 'product-assets' AND public.is_admin());

-- Private customer files: strictly admins can read/delete directly; uploads handled securely by server API
CREATE POLICY custom_references_admin_read ON storage.objects
  FOR SELECT USING (bucket_id = 'custom-references' AND public.is_admin());
CREATE POLICY custom_references_admin_delete ON storage.objects
  FOR DELETE USING (bucket_id = 'custom-references' AND public.is_admin());

-- ============================================================================
-- SUPABASE REALTIME
-- ============================================================================
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.categories;
    ALTER PUBLICATION supabase_realtime ADD TABLE public.products;
    ALTER PUBLICATION supabase_realtime ADD TABLE public.site_config;
    ALTER PUBLICATION supabase_realtime ADD TABLE public.orders;
    ALTER PUBLICATION supabase_realtime ADD TABLE public.inquiries;
  END IF;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
