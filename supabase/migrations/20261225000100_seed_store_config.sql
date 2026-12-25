-- ============================================================================
-- Amigos 3D Printing World — Default Storefront Seed
-- Migration: 20261225000100_seed_store_config.sql
-- ============================================================================

INSERT INTO public.site_config (
  id,
  announcement_text,
  hero_headline,
  hero_subtitle,
  business_phone,
  whatsapp_number,
  business_email,
  business_address,
  map_embed_url,
  instagram_url,
  youtube_url,
  facebook_url,
  free_shipping_threshold,
  flat_shipping_fee,
  currency_symbol
) VALUES (
  'store',
  'Custom-made 3D creations with insured doorstep delivery across India',
  'Bring Your Imagination to Life in 3D',
  'Discover, Customize and Order Unique 3D Printed Creations.',
  '8341646378',
  '918341646378',
  'amigos3dworld@gmail.com',
  'Yemmiganur, Andhra Pradesh, India',
  '',
  'https://www.instagram.com/amigos_3d_printer/',
  '',
  '',
  0,
  0,
  '₹'
)
ON CONFLICT (id) DO UPDATE
SET
  business_phone = EXCLUDED.business_phone,
  whatsapp_number = EXCLUDED.whatsapp_number,
  business_email = EXCLUDED.business_email,
  business_address = EXCLUDED.business_address,
  instagram_url = EXCLUDED.instagram_url,
  updated_at = now();
