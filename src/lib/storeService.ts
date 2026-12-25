import {
  supabase,
  requireSupabase,
  authFetch,
  slugify,
  STORAGE_BUCKETS,
} from './supabase';
import { DEFAULT_CATEGORIES, DEFAULT_PRODUCTS, DEFAULT_SITE_CONFIG } from '../data/catalog';
import type {
  CartItem,
  CategoryRecord,
  EmailStatus,
  InquiryRecord,
  InventoryMovementRecord,
  InventoryRecord,
  ModelFormat,
  OrderItemRecord,
  OrderRecord,
  OrderStatus,
  PrinterRecord,
  PrinterStatus,
  ProceduralSculptureType,
  ProductMediaRecord,
  ProductPublishStatus,
  ProductRecord,
  SiteConfig,
  StockStatusLabel,
  StorageBucketName,
} from '../types';

const LEGACY_PLACEHOLDER_EMAILS = new Set(['studio@amigos3d.com']);
const LEGACY_PLACEHOLDER_ADDRESS_PREFIX = 'Studio 14, Artisan Craft District, Mumbai';
const LEGACY_PLACEHOLDER_PHONES = new Set(['+91 98200 00000', '98200 00000', '9820000000', '919820000000']);
const LEGACY_PLACEHOLDER_WHATSAPP = new Set(['919820000000', '9820000000']);

async function safeReadJson<T extends Record<string, unknown>>(
  resp: Response,
  fallbackError: string,
): Promise<{ ok: boolean; data: T | null; rawError?: string }> {
  const contentType = resp.headers.get('content-type') || '';
  const text = await resp.text();
  if (contentType.includes('application/json') || text.trim().startsWith('{')) {
    try {
      return { ok: true, data: JSON.parse(text) as T };
    } catch {
      return { ok: false, data: null, rawError: fallbackError };
    }
  }
  if (resp.status === 404) {
    return {
      ok: false,
      data: null,
      rawError:
        'Backend API endpoint not found (404). Make sure serverless API routes are deployed and configured on your host.',
    };
  }
  return {
    ok: false,
    data: null,
    rawError: text.trim().slice(0, 140) || fallbackError,
  };
}

// ----------------------------------------------------------------------------
// Row mappers (PostgreSQL snake_case <-> TypeScript camelCase)
// ----------------------------------------------------------------------------
function mapSiteConfig(row: Record<string, unknown>): SiteConfig {
  const merged: SiteConfig = {
    ...DEFAULT_SITE_CONFIG,
    announcementText: String(row.announcement_text ?? DEFAULT_SITE_CONFIG.announcementText),
    heroHeadline: String(row.hero_headline ?? DEFAULT_SITE_CONFIG.heroHeadline),
    heroSubtitle: String(row.hero_subtitle ?? DEFAULT_SITE_CONFIG.heroSubtitle),
    businessPhone: String(row.business_phone ?? DEFAULT_SITE_CONFIG.businessPhone),
    whatsappNumber: String(row.whatsapp_number ?? DEFAULT_SITE_CONFIG.whatsappNumber),
    businessEmail: String(row.business_email ?? DEFAULT_SITE_CONFIG.businessEmail),
    businessAddress: String(row.business_address ?? DEFAULT_SITE_CONFIG.businessAddress),
    mapEmbedUrl: String(row.map_embed_url ?? ''),
    instagramUrl: String(row.instagram_url ?? DEFAULT_SITE_CONFIG.instagramUrl),
    youtubeUrl: String(row.youtube_url ?? ''),
    facebookUrl: String(row.facebook_url ?? ''),
    freeShippingThreshold: Number(row.free_shipping_threshold ?? 0),
    flatShippingFee: Number(row.flat_shipping_fee ?? 0),
    currencySymbol: String(row.currency_symbol ?? '₹'),
    updatedAt: row.updated_at,
  };
  if (!merged.businessPhone || LEGACY_PLACEHOLDER_PHONES.has(merged.businessPhone.trim())) {
    merged.businessPhone = DEFAULT_SITE_CONFIG.businessPhone;
  }
  const waClean = merged.whatsappNumber.replace(/[^0-9]/g, '');
  if (!waClean || LEGACY_PLACEHOLDER_WHATSAPP.has(waClean)) {
    merged.whatsappNumber = DEFAULT_SITE_CONFIG.whatsappNumber;
  } else {
    merged.whatsappNumber = waClean.length === 10 ? `91${waClean}` : waClean;
  }
  if (!merged.businessEmail || LEGACY_PLACEHOLDER_EMAILS.has(merged.businessEmail.trim().toLowerCase())) {
    merged.businessEmail = DEFAULT_SITE_CONFIG.businessEmail;
  }
  if (!merged.businessAddress || merged.businessAddress.startsWith(LEGACY_PLACEHOLDER_ADDRESS_PREFIX)) {
    merged.businessAddress = DEFAULT_SITE_CONFIG.businessAddress;
  }
  if (!merged.instagramUrl || !merged.instagramUrl.trim()) {
    merged.instagramUrl = DEFAULT_SITE_CONFIG.instagramUrl;
  }
  return merged;
}

function mapCategory(row: Record<string, unknown>): CategoryRecord {
  return {
    id: String(row.id),
    name: String(row.name),
    slug: String(row.slug),
    description: String(row.description ?? ''),
    imageUrl: String(row.image_url ?? ''),
    sortOrder: Number(row.sort_order ?? 0),
    isActive: Boolean(row.is_active),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapProduct(row: Record<string, unknown>): ProductRecord {
  const stock = Number(row.stock ?? 0);
  const status = (row.status as ProductPublishStatus) || 'published';
  const isPublished = row.is_published !== false && status === 'published';
  return {
    id: String(row.id),
    name: String(row.name),
    slug: String(row.slug),
    sku: row.sku ? String(row.sku) : '',
    categoryId: String(row.category_id ?? ''),
    categoryName: String(row.category_name ?? ''),
    description: String(row.description ?? ''),
    price: Number(row.price ?? 0),
    compareAtPrice: Number(row.compare_at_price ?? 0),
    stock,
    reservedStock: Number(row.reserved_stock ?? 0),
    lowStockThreshold: Number(row.low_stock_threshold ?? 5),
    inStock: Boolean(row.in_stock) && stock > 0 && status !== 'archived',
    isPublished,
    status,
    tags: Array.isArray(row.tags) ? (row.tags as string[]) : [],
    specifications:
      row.specifications && typeof row.specifications === 'object'
        ? (row.specifications as Record<string, string>)
        : {},
    featured: Boolean(row.featured),
    bestSeller: Boolean(row.best_seller),
    newArrival: Boolean(row.new_arrival),
    images: Array.isArray(row.images) ? (row.images as string[]) : [],
    videos: Array.isArray(row.videos) ? (row.videos as string[]) : [],
    modelUrl: String(row.model_url ?? ''),
    modelFormat: (row.model_format as ModelFormat) || 'procedural',
    proceduralType: (row.procedural_type as ProceduralSculptureType) || 'lotus',
    sizes: Array.isArray(row.sizes) ? (row.sizes as string[]) : [],
    colors: Array.isArray(row.colors) ? (row.colors as string[]) : [],
    materials: Array.isArray(row.materials) ? (row.materials as string[]) : [],
    dimensions: String(row.dimensions ?? ''),
    weightGrams: Number(row.weight_grams ?? 0),
    leadTimeDays: String(row.lead_time_days ?? '4–6 business days'),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapMedia(row: Record<string, unknown>): ProductMediaRecord {
  return {
    id: String(row.id),
    productId: row.product_id ? String(row.product_id) : null,
    bucketId: (row.bucket_id as StorageBucketName) || 'product-images',
    objectPath: String(row.object_path),
    publicUrl: String(row.public_url),
    mediaType: (row.media_type as 'image' | 'video' | 'model') || 'image',
    mimeType: String(row.mime_type || ''),
    fileName: String(row.file_name || ''),
    fileSize: Number(row.file_size || 0),
    isPrimary: Boolean(row.is_primary),
    sortOrder: Number(row.sort_order || 0),
    createdAt: row.created_at,
  };
}

function mapPrinter(row: Record<string, unknown>): PrinterRecord {
  return {
    id: String(row.id),
    name: String(row.name),
    model: String(row.model ?? ''),
    serialNumber: row.serial_number ? String(row.serial_number) : '',
    buildVolume: String(row.build_volume ?? ''),
    status: (row.status as PrinterStatus) || 'Active',
    imageUrl: String(row.image_url ?? ''),
    lastServiceDate: row.last_service_date ? String(row.last_service_date) : '',
    notes: String(row.notes ?? ''),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapInventory(row: Record<string, unknown>): InventoryRecord {
  return {
    productId: String(row.product_id),
    totalQuantity: Number(row.total_quantity ?? 0),
    availableQuantity: Number(row.available_quantity ?? 0),
    reservedQuantity: Number(row.reserved_quantity ?? 0),
    minThreshold: Number(row.min_threshold ?? 5),
    stockStatus: (row.stock_status as StockStatusLabel) || 'In Stock',
    updatedAt: row.updated_at ? String(row.updated_at) : undefined,
  };
}

function mapMovement(row: Record<string, unknown>): InventoryMovementRecord {
  return {
    id: String(row.id),
    productId: String(row.product_id),
    changeAmount: Number(row.change_amount ?? 0),
    previousAvailable: Number(row.previous_available ?? 0),
    newAvailable: Number(row.new_available ?? 0),
    movementType: (row.movement_type as InventoryMovementRecord['movementType']) || 'manual_adjustment',
    reason: String(row.reason ?? ''),
    orderId: row.order_id ? String(row.order_id) : null,
    createdAt: row.created_at ? String(row.created_at) : undefined,
  };
}

function mapOrder(row: Record<string, unknown>): OrderRecord {
  return {
    id: String(row.id),
    orderNumber: String(row.order_number),
    customerName: String(row.customer_name),
    customerEmail: String(row.customer_email ?? ''),
    mobile: String(row.mobile),
    whatsapp: String(row.whatsapp ?? ''),
    address: String(row.address),
    city: String(row.city),
    state: String(row.state),
    pinCode: String(row.pin_code),
    orderNotes: String(row.order_notes ?? ''),
    internalNotes: String(row.internal_notes ?? ''),
    paymentMethod: String(row.payment_method ?? 'Studio Confirmation / COD'),
    paymentStatus: String(row.payment_status ?? 'Pending'),
    inventoryDeducted: Boolean(row.inventory_deducted),
    subtotal: Number(row.subtotal ?? 0),
    shippingFee: Number(row.shipping_fee ?? 0),
    totalAmount: Number(row.total_amount ?? 0),
    itemCount: Number(row.item_count ?? 1),
    status: (row.status as OrderStatus) || 'Pending Confirmation',
    emailStatus: (row.email_status as EmailStatus) || 'pending',
    emailError: String(row.email_error ?? ''),
    emailAttempts: Number(row.email_attempts ?? 0),
    emailSentAt: row.email_sent_at ? String(row.email_sent_at) : undefined,
    resendMessageId: row.resend_message_id ? String(row.resend_message_id) : undefined,
    customerEmailStatus: (row.customer_email_status as OrderRecord['customerEmailStatus']) || 'skipped',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapOrderItem(row: Record<string, unknown>): OrderItemRecord {
  return {
    id: String(row.id),
    orderId: String(row.order_id),
    productId: String(row.product_id ?? ''),
    productName: String(row.product_name),
    imageUrl: String(row.image_url ?? ''),
    unitPrice: Number(row.unit_price ?? 0),
    quantity: Number(row.quantity ?? 1),
    lineTotal: Number(row.line_total ?? 0),
    selectedSize: String(row.selected_size ?? ''),
    selectedColor: String(row.selected_color ?? ''),
    selectedMaterial: String(row.selected_material ?? ''),
    customizationNotes: String(row.customization_notes ?? ''),
    referenceFileUrl: String(row.reference_file_url ?? ''),
    createdAt: row.created_at,
  };
}

function mapInquiry(row: Record<string, unknown>): InquiryRecord {
  return {
    id: String(row.id),
    name: String(row.name),
    email: String(row.email),
    phone: String(row.phone ?? ''),
    subject: String(row.subject ?? ''),
    message: String(row.message),
    status: (row.status as 'New' | 'Replied' | 'Closed') || 'New',
    createdAt: row.created_at,
  };
}

// ----------------------------------------------------------------------------
// Store Configuration
// ----------------------------------------------------------------------------
export async function fetchSiteConfig(): Promise<SiteConfig> {
  if (!supabase) return DEFAULT_SITE_CONFIG;
  try {
    const { data, error } = await supabase
      .from('site_config')
      .select('*')
      .eq('id', 'store')
      .maybeSingle();
    if (error || !data) return DEFAULT_SITE_CONFIG;
    return mapSiteConfig(data as Record<string, unknown>);
  } catch {
    return DEFAULT_SITE_CONFIG;
  }
}

export async function saveSiteConfig(config: SiteConfig): Promise<void> {
  const client = requireSupabase();
  const payload = {
    id: 'store',
    announcement_text: config.announcementText.trim().slice(0, 200),
    hero_headline: config.heroHeadline.trim().slice(0, 140),
    hero_subtitle: config.heroSubtitle.trim().slice(0, 280),
    business_phone: config.businessPhone.trim().slice(0, 30),
    whatsapp_number: config.whatsappNumber.replace(/[^0-9]/g, '').slice(0, 24),
    business_email: config.businessEmail.trim().slice(0, 160),
    business_address: config.businessAddress.trim().slice(0, 400),
    map_embed_url: (config.mapEmbedUrl || '').trim().slice(0, 800),
    instagram_url: (config.instagramUrl || '').trim().slice(0, 300),
    youtube_url: (config.youtubeUrl || '').trim().slice(0, 300),
    facebook_url: (config.facebookUrl || '').trim().slice(0, 300),
    free_shipping_threshold: Number(config.freeShippingThreshold) || 0,
    flat_shipping_fee: Number(config.flatShippingFee) || 0,
    currency_symbol: config.currencySymbol.trim().slice(0, 8) || '₹',
  };
  const { error } = await client.from('site_config').upsert(payload, { onConflict: 'id' });
  if (error) throw new Error(error.message);
}

// ----------------------------------------------------------------------------
// Categories
// ----------------------------------------------------------------------------
export async function fetchCategories(includeInactive = false): Promise<CategoryRecord[]> {
  if (!supabase) return [];
  try {
    let q = supabase.from('categories').select('*').order('sort_order', { ascending: true }).limit(150);
    if (!includeInactive) {
      q = q.eq('is_active', true);
    }
    const { data, error } = await q;
    if (error || !data) return [];
    return data.map((row) => mapCategory(row as Record<string, unknown>));
  } catch {
    return [];
  }
}

export async function createCategory(data: {
  name: string;
  description: string;
  imageUrl?: string;
  sortOrder: number;
  isActive: boolean;
}): Promise<string> {
  const client = requireSupabase();
  const cleanName = data.name.trim().slice(0, 80);
  const slug = slugify(cleanName) || `category-${Date.now()}`;
  const suffix = Math.random().toString(36).slice(2, 6);
  const docId = `cat-${slug}-${suffix}`.slice(0, 120);
  const { error } = await client.from('categories').insert({
    id: docId,
    name: cleanName,
    slug: `${slug}-${suffix}`.slice(0, 90),
    description: data.description.trim().slice(0, 400),
    image_url: (data.imageUrl || '').trim().slice(0, 500),
    sort_order: Number(data.sortOrder) || 0,
    is_active: Boolean(data.isActive),
  });
  if (error) throw new Error(error.message);
  return docId;
}

export async function updateCategory(
  id: string,
  data: Partial<Pick<CategoryRecord, 'name' | 'description' | 'imageUrl' | 'sortOrder' | 'isActive'>>,
): Promise<void> {
  const client = requireSupabase();
  const payload: Record<string, unknown> = {};
  if (data.name !== undefined) {
    payload.name = data.name.trim().slice(0, 80);
    payload.slug = `${slugify(data.name) || 'category'}-${id.slice(-4)}`.slice(0, 90);
  }
  if (data.description !== undefined) payload.description = data.description.trim().slice(0, 400);
  if (data.imageUrl !== undefined) payload.image_url = data.imageUrl.trim().slice(0, 500);
  if (data.sortOrder !== undefined) payload.sort_order = Number(data.sortOrder) || 0;
  if (data.isActive !== undefined) payload.is_active = Boolean(data.isActive);
  const { error } = await client.from('categories').update(payload).eq('id', id);
  if (error) throw new Error(error.message);
}

export async function deleteCategory(id: string): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.from('categories').delete().eq('id', id);
  if (error) throw new Error(error.message);
}

// ----------------------------------------------------------------------------
// Products
// ----------------------------------------------------------------------------
export async function fetchProducts(includeUnpublished = false): Promise<ProductRecord[]> {
  if (!supabase) return [];
  try {
    let q = supabase.from('products').select('*').order('created_at', { ascending: false }).limit(300);
    if (!includeUnpublished) {
      q = q.eq('is_published', true).eq('status', 'published');
    }
    const { data, error } = await q;
    if (error || !data) return [];
    return data.map((row) => mapProduct(row as Record<string, unknown>));
  } catch {
    return [];
  }
}

export async function saveProduct(
  product: Omit<ProductRecord, 'id' | 'slug' | 'createdAt' | 'updatedAt' | 'isStarterPreview'>,
  existingId?: string,
): Promise<string> {
  const client = requireSupabase();
  const cleanName = product.name.trim().slice(0, 140);
  const baseSlug = slugify(cleanName) || `product-${Date.now()}`;
  const suffix = Math.random().toString(36).slice(2, 6);
  const docId = existingId || `prod-${baseSlug}-${suffix}`.slice(0, 120);
  const slug = existingId ? `${baseSlug}-${existingId.slice(-4)}`.slice(0, 150) : `${baseSlug}-${suffix}`.slice(0, 150);

  const publishStatus: ProductPublishStatus = product.status || (product.isPublished === false ? 'draft' : 'published');
  const isPublished = publishStatus === 'published';
  const stockQty = Math.max(0, Math.floor(Number(product.stock) || 0));

  const commonFields = {
    name: cleanName,
    slug,
    sku: product.sku?.trim() || null,
    category_id: product.categoryId.trim() || null,
    category_name: product.categoryName.trim().slice(0, 80),
    description: product.description.trim().slice(0, 2500),
    price: Math.max(0, Number(product.price) || 0),
    compare_at_price: product.compareAtPrice ? Math.max(0, Number(product.compareAtPrice)) : 0,
    stock: stockQty,
    low_stock_threshold: Math.max(0, Math.floor(Number(product.lowStockThreshold ?? 5))),
    in_stock: stockQty > 0 && publishStatus === 'published' && product.inStock !== false,
    is_published: isPublished,
    status: publishStatus,
    tags: (product.tags || []).filter(Boolean).slice(0, 15),
    specifications: product.specifications || {},
    featured: Boolean(product.featured),
    best_seller: Boolean(product.bestSeller),
    new_arrival: Boolean(product.newArrival),
    images: product.images.filter(Boolean).slice(0, 8),
    videos: (product.videos || []).filter(Boolean).slice(0, 6),
    model_url: (product.modelUrl || '').trim().slice(0, 600),
    model_format: product.modelFormat || 'procedural',
    procedural_type: product.proceduralType || 'lotus',
    sizes: product.sizes.filter(Boolean).slice(0, 8),
    colors: product.colors.filter(Boolean).slice(0, 10),
    materials: product.materials.filter(Boolean).slice(0, 8),
    dimensions: (product.dimensions || '').trim().slice(0, 120),
    weight_grams: Number(product.weightGrams) || 0,
    lead_time_days: (product.leadTimeDays || '4–6 business days').trim().slice(0, 60),
  };

  if (existingId) {
    const { error } = await client.from('products').update(commonFields).eq('id', existingId);
    if (error) throw new Error(error.message);
  } else {
    const { error } = await client.from('products').insert({ id: docId, ...commonFields });
    if (error) throw new Error(error.message);
  }
  return docId;
}

export async function duplicateProduct(source: ProductRecord): Promise<string> {
  return saveProduct({
    ...source,
    name: `${source.name} (Copy)`,
    sku: source.sku ? `${source.sku}-COPY-${Math.random().toString(36).slice(2, 5).toUpperCase()}` : '',
    isPublished: false,
    status: 'draft',
  });
}

export async function toggleProductPublished(id: string, publish: boolean): Promise<void> {
  const client = requireSupabase();
  const { error } = await client
    .from('products')
    .update({
      is_published: publish,
      status: publish ? 'published' : 'draft',
    })
    .eq('id', id);
  if (error) throw new Error(error.message);
}

export async function deleteProduct(id: string): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.from('products').delete().eq('id', id);
  if (error) throw new Error(error.message);
}

export async function seedStarterCatalog(): Promise<{ categoriesAdded: number; productsAdded: number }> {
  const client = requireSupabase();

  const categoryRows = DEFAULT_CATEGORIES.map((cat) => ({
    id: cat.id,
    name: cat.name,
    slug: cat.slug,
    description: cat.description,
    image_url: cat.imageUrl || '',
    sort_order: cat.sortOrder,
    is_active: true,
  }));

  const { error: catErr } = await client.from('categories').upsert(categoryRows, { onConflict: 'id' });
  if (catErr) throw new Error(catErr.message);

  const productRows = DEFAULT_PRODUCTS.map((prod) => ({
    id: prod.id,
    name: prod.name,
    slug: prod.slug,
    sku: prod.id.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 28),
    category_id: prod.categoryId,
    category_name: prod.categoryName,
    description: prod.description,
    price: prod.price,
    compare_at_price: prod.compareAtPrice || 0,
    stock: prod.stock,
    low_stock_threshold: 5,
    in_stock: prod.inStock,
    is_published: true,
    status: 'published',
    featured: prod.featured,
    best_seller: prod.bestSeller,
    new_arrival: prod.newArrival,
    images: prod.images,
    videos: [],
    model_url: '',
    model_format: prod.modelFormat,
    procedural_type: prod.proceduralType || 'lotus',
    sizes: prod.sizes,
    colors: prod.colors,
    materials: prod.materials,
    dimensions: prod.dimensions || '',
    weight_grams: prod.weightGrams || 0,
    lead_time_days: prod.leadTimeDays || '4–6 business days',
  }));

  const { error: prodErr } = await client.from('products').upsert(productRows, { onConflict: 'id' });
  if (prodErr) throw new Error(prodErr.message);

  await saveSiteConfig(DEFAULT_SITE_CONFIG);

  return {
    categoriesAdded: categoryRows.length,
    productsAdded: productRows.length,
  };
}

// ----------------------------------------------------------------------------
// Live Inventory & Movements (Atomic RPC)
// ----------------------------------------------------------------------------
export async function fetchInventory(): Promise<InventoryRecord[]> {
  const client = requireSupabase();
  const { data, error } = await client.from('inventory').select('*').order('updated_at', { ascending: false });
  if (error) throw new Error(error.message);
  return (data || []).map((row) => mapInventory(row as Record<string, unknown>));
}

export async function fetchInventoryMovements(limitCount = 100): Promise<InventoryMovementRecord[]> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('inventory_movements')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(limitCount);
  if (error) throw new Error(error.message);
  return (data || []).map((row) => mapMovement(row as Record<string, unknown>));
}

export async function adjustProductInventory(input: {
  productId: string;
  delta: number;
  reason: string;
  movementType: 'restock' | 'manual_adjustment' | 'damage_loss';
}): Promise<{ previousAvailable: number; newAvailable: number }> {
  const client = requireSupabase();
  const { data, error } = await client.rpc('adjust_product_inventory', {
    p_product_id: input.productId,
    p_delta: Math.trunc(input.delta),
    p_reason: input.reason.trim().slice(0, 400),
    p_movement_type: input.movementType,
  });
  if (error) throw new Error(error.message);
  const res = (data || {}) as { previous_available?: number; new_available?: number };
  return {
    previousAvailable: Number(res.previous_available ?? 0),
    newAvailable: Number(res.new_available ?? 0),
  };
}

// ----------------------------------------------------------------------------
// 3D Printer Inventory CRUD
// ----------------------------------------------------------------------------
export async function fetchPrinters(): Promise<PrinterRecord[]> {
  const client = requireSupabase();
  const { data, error } = await client.from('printer_inventory').select('*').order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  return (data || []).map((row) => mapPrinter(row as Record<string, unknown>));
}

export async function savePrinter(
  input: Omit<PrinterRecord, 'id' | 'createdAt' | 'updatedAt'>,
  existingId?: string,
): Promise<string> {
  const client = requireSupabase();
  const payload = {
    name: input.name.trim().slice(0, 120),
    model: input.model.trim().slice(0, 120),
    serial_number: input.serialNumber?.trim() || null,
    build_volume: (input.buildVolume || '').trim().slice(0, 80),
    status: (input.status || 'Active') as PrinterStatus,
    image_url: (input.imageUrl || '').trim().slice(0, 600),
    last_service_date: input.lastServiceDate || null,
    notes: (input.notes || '').trim().slice(0, 1000),
  };

  if (existingId) {
    const { error } = await client.from('printer_inventory').update(payload).eq('id', existingId);
    if (error) throw new Error(error.message);
    return existingId;
  }
  const { data, error } = await client.from('printer_inventory').insert(payload).select('id').single();
  if (error) throw new Error(error.message);
  return String(data.id);
}

export async function deletePrinter(id: string): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.from('printer_inventory').delete().eq('id', id);
  if (error) throw new Error(error.message);
}

// ----------------------------------------------------------------------------
// Orders (Transaction-safe RPC + Email Notification)
// ----------------------------------------------------------------------------
export function generateOrderNumber(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const rand = crypto.randomUUID().replace(/-/g, '').slice(0, 6).toUpperCase();
  return `AM3D-${y}${m}${d}-${rand}`;
}

export async function submitOrderToDatabase(input: {
  customerName: string;
  customerEmail?: string;
  mobile: string;
  whatsapp?: string;
  address: string;
  city: string;
  state: string;
  pinCode: string;
  orderNotes?: string;
  items: CartItem[];
  subtotal: number;
  shippingFee: number;
  totalAmount: number;
  currencySymbol: string;
}): Promise<{
  orderId: string;
  orderNumber: string;
  emailStatus: EmailStatus;
  customerEmailStatus: 'skipped' | 'pending' | 'sent' | 'failed' | 'unconfigured';
  emailMessage?: string;
}> {
  const orderId = `ord-${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
  const orderNumber = generateOrderNumber();
  const cleanEmail = (input.customerEmail || '').trim().toLowerCase().slice(0, 160);

  if (supabase) {
    const orderPayload = {
      id: orderId,
      order_number: orderNumber,
      customer_name: input.customerName.trim().slice(0, 120),
      customer_email: cleanEmail,
      mobile: input.mobile.trim().slice(0, 24),
      whatsapp: (input.whatsapp || '').trim().slice(0, 24),
      address: input.address.trim().slice(0, 400),
      city: input.city.trim().slice(0, 80),
      state: input.state.trim().slice(0, 80),
      pin_code: input.pinCode.trim().slice(0, 12),
      order_notes: (input.orderNotes || '').trim().slice(0, 1000),
      payment_method: 'Studio Confirmation / COD',
      payment_status: 'Pending',
      subtotal: Math.max(1, Number(input.subtotal) || 1),
      shipping_fee: Math.max(0, Number(input.shippingFee) || 0),
      total_amount: Math.max(1, Number(input.totalAmount) || 1),
    };

    const itemPayloads = input.items.map((item, index) => ({
      id: `item-${index + 1}-${crypto.randomUUID().replace(/-/g, '').slice(0, 8)}`,
      product_id: item.productId.slice(0, 128),
      product_name: item.productName.slice(0, 160),
      image_url: (item.imageUrl || '').slice(0, 600),
      unit_price: Math.max(1, Number(item.unitPrice) || 1),
      quantity: Number(item.quantity),
      selected_size: (item.selectedSize || '').slice(0, 60),
      selected_color: (item.selectedColor || '').slice(0, 60),
      selected_material: (item.selectedMaterial || '').slice(0, 80),
      customization_notes: (item.customizationNotes || '').slice(0, 600),
      reference_file_url: (item.referenceFileUrl || '').slice(0, 600),
    }));

    const { error } = await supabase.rpc('create_order_with_items', {
      p_order: orderPayload,
      p_items: itemPayloads,
    });
    if (error) {
      throw new Error(error.message);
    }
  }

  let emailStatus: EmailStatus = 'unconfigured';
  let customerEmailStatus: 'skipped' | 'pending' | 'sent' | 'failed' | 'unconfigured' = cleanEmail
    ? 'pending'
    : 'skipped';
  let emailMessage: string | undefined;
  try {
    const resp = await fetch('/api/orders/notify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        orderId,
        orderNumber,
        customerName: input.customerName.trim(),
        customerEmail: cleanEmail || undefined,
        mobile: input.mobile.trim(),
        whatsapp: (input.whatsapp || '').trim() || undefined,
        address: input.address.trim(),
        city: input.city.trim(),
        state: input.state.trim(),
        pinCode: input.pinCode.trim(),
        orderNotes: (input.orderNotes || '').trim() || undefined,
        paymentMethod: 'Studio Confirmation / COD',
        paymentStatus: 'Pending',
        orderStatus: 'Pending Confirmation',
        subtotal: input.subtotal,
        shippingFee: input.shippingFee,
        totalAmount: input.totalAmount,
        createdAt: new Date().toISOString(),
        items: input.items.map((item) => ({
          productName: item.productName,
          quantity: item.quantity,
          imageUrl: item.imageUrl || undefined,
          unitPrice: item.unitPrice > 1 ? item.unitPrice : undefined,
          lineTotal: item.unitPrice > 1 ? item.unitPrice * item.quantity : undefined,
          selectedSize: item.selectedSize,
          selectedColor: item.selectedColor,
          selectedMaterial: item.selectedMaterial,
          customizationNotes: item.customizationNotes,
          referenceFileUrl: item.referenceFileUrl,
        })),
      }),
    });
    const parsed = await safeReadJson<{
      emailSent?: boolean;
      status?: string;
      customerEmailStatus?: 'skipped' | 'pending' | 'sent' | 'failed' | 'unconfigured';
      message?: string;
      error?: string;
    }>(resp, 'Unable to read email notification response.');
    if (!parsed.ok || !parsed.data) {
      emailStatus = 'failed';
      customerEmailStatus = cleanEmail ? 'failed' : 'skipped';
      emailMessage = parsed.rawError || 'Order saved, but the email notification endpoint could not be reached.';
    } else if (parsed.data.emailSent) {
      emailStatus = 'sent';
      customerEmailStatus = parsed.data.customerEmailStatus || (cleanEmail ? 'sent' : 'skipped');
    } else if (parsed.data.status === 'unconfigured') {
      emailStatus = 'unconfigured';
      customerEmailStatus = cleanEmail ? 'unconfigured' : 'skipped';
      emailMessage = parsed.data.message;
    } else {
      emailStatus = 'failed';
      customerEmailStatus = parsed.data.customerEmailStatus || (cleanEmail ? 'failed' : 'skipped');
      emailMessage = parsed.data.error || parsed.data.message;
    }
  } catch {
    emailStatus = 'failed';
    customerEmailStatus = cleanEmail ? 'failed' : 'skipped';
    emailMessage = 'Order saved, but the email notification request could not be completed.';
  }

  return { orderId, orderNumber, emailStatus, customerEmailStatus, emailMessage };
}

export async function retryOrderEmail(orderNumber: string): Promise<{
  emailSent: boolean;
  status: 'sent' | 'failed' | 'unconfigured';
  error?: string;
  message?: string;
}> {
  const resp = await authFetch('/api/orders/retry-email', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ orderNumber }),
  });
  const parsed = await safeReadJson<{
    emailSent?: boolean;
    status?: 'sent' | 'failed' | 'unconfigured';
    error?: string;
    message?: string;
  }>(resp, 'Unable to read retry response.');
  if (!parsed.ok || !parsed.data) {
    throw new Error(parsed.rawError || 'Failed to retry email notification.');
  }
  if (!resp.ok) {
    throw new Error(parsed.data.error || 'Failed to retry email notification.');
  }
  return {
    emailSent: Boolean(parsed.data.emailSent),
    status: parsed.data.status || (parsed.data.emailSent ? 'sent' : 'failed'),
    error: parsed.data.error,
    message: parsed.data.message,
  };
}

export async function fetchAllOrders(): Promise<OrderRecord[]> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('orders')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(200);
  if (error) throw new Error(error.message);
  return (data || []).map((row) => mapOrder(row as Record<string, unknown>));
}

export async function fetchOrderItems(orderId: string): Promise<OrderItemRecord[]> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('order_items')
    .select('*')
    .eq('order_id', orderId)
    .limit(100);
  if (error) throw new Error(error.message);
  return (data || []).map((row) => mapOrderItem(row as Record<string, unknown>));
}

export async function updateOrderStatus(
  orderId: string,
  status: OrderStatus,
  internalNotes?: string,
): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.rpc('update_order_status_atomic', {
    p_order_id: orderId,
    p_new_status: status,
    p_internal_notes: internalNotes ?? null,
  });
  if (error) throw new Error(error.message);
}

export async function deleteOrderRecord(orderId: string): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.from('orders').delete().eq('id', orderId);
  if (error) throw new Error(error.message);
}

// ----------------------------------------------------------------------------
// Contact Inquiries
// ----------------------------------------------------------------------------
export async function submitContactInquiry(input: {
  name: string;
  email: string;
  phone?: string;
  subject?: string;
  message: string;
}): Promise<{ saved: boolean; emailSent: boolean }> {
  const inquiryId = `inq-${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`;
  if (supabase) {
    const { error } = await supabase.from('inquiries').insert({
      id: inquiryId,
      name: input.name.trim().slice(0, 120),
      email: input.email.trim().slice(0, 160),
      phone: (input.phone || '').trim().slice(0, 24),
      subject: (input.subject || '').trim().slice(0, 160),
      message: input.message.trim().slice(0, 2000),
      status: 'New',
    });
    if (error) throw new Error(error.message);
  }

  let emailSent = false;
  try {
    const resp = await fetch('/api/contact/notify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    const parsed = await safeReadJson<{ emailSent?: boolean }>(resp, 'Contact notification failed.');
    emailSent = Boolean(parsed.ok && parsed.data?.emailSent);
  } catch {
    emailSent = false;
  }

  return { saved: true, emailSent };
}

export async function fetchAllInquiries(): Promise<InquiryRecord[]> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('inquiries')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(100);
  if (error) throw new Error(error.message);
  return (data || []).map((row) => mapInquiry(row as Record<string, unknown>));
}

export async function updateInquiryStatus(id: string, status: 'New' | 'Replied' | 'Closed'): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.from('inquiries').update({ status }).eq('id', id);
  if (error) throw new Error(error.message);
}

// ----------------------------------------------------------------------------
// Media Library & Supabase Storage Upload System (Images + WEBM Videos + 3D)
// ----------------------------------------------------------------------------
const IMAGE_EXTS = new Set(['jpg', 'jpeg', 'png', 'webp']);
const VIDEO_EXTS = new Set(['webm']);
const MODEL_EXTS = new Set(['glb', 'gltf', 'stl']);

export function validateUploadFile(file: File): { ext: string; mediaType: 'image' | 'video' | 'model'; mimeType: string } {
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  if (IMAGE_EXTS.has(ext)) {
    if (file.size > 8 * 1024 * 1024) {
      throw new Error('Images must be 8 MB or smaller.');
    }
    return {
      ext,
      mediaType: 'image',
      mimeType: ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : `image/${ext}`,
    };
  }
  if (VIDEO_EXTS.has(ext)) {
    if (file.size > 50 * 1024 * 1024) {
      throw new Error('WEBM videos must be 50 MB or smaller.');
    }
    return { ext, mediaType: 'video', mimeType: 'video/webm' };
  }
  if (MODEL_EXTS.has(ext)) {
    if (file.size > 25 * 1024 * 1024) {
      throw new Error('3D model files must be 25 MB or smaller.');
    }
    return {
      ext,
      mediaType: 'model',
      mimeType: ext === 'glb' ? 'model/gltf-binary' : ext === 'gltf' ? 'model/gltf+json' : 'application/octet-stream',
    };
  }
  throw new Error('Unsupported file type. Allowed: JPG, JPEG, PNG, WebP, WEBM, GLB, GLTF, STL.');
}

export async function uploadMediaToBucket(
  file: File,
  bucket: StorageBucketName,
  productId?: string | null,
  onProgress?: (pct: number) => void,
): Promise<{ url: string; format: string; size: number; objectPath: string; mediaType: 'image' | 'video' | 'model'; mediaRecord?: ProductMediaRecord }> {
  const { ext, mediaType, mimeType } = validateUploadFile(file);
  onProgress?.(15);

  const objectPath = `${mediaType}s/${crypto.randomUUID()}.${ext}`;

  // Prefer direct Supabase Storage upload under admin RLS
  if (supabase) {
    onProgress?.(40);
    const { error: uploadErr } = await supabase.storage.from(bucket).upload(objectPath, file, {
      cacheControl: '86400',
      contentType: mimeType,
      upsert: false,
    });

    if (!uploadErr) {
      onProgress?.(80);
      const { data: pubData } = supabase.storage.from(bucket).getPublicUrl(objectPath);
      if (pubData?.publicUrl) {
        let mediaRecord: ProductMediaRecord | undefined;
        const { data: rowData } = await supabase
          .from('product_media')
          .insert({
            product_id: productId || null,
            bucket_id: bucket,
            object_path: objectPath,
            public_url: pubData.publicUrl,
            media_type: mediaType,
            mime_type: mimeType,
            file_name: file.name.slice(0, 180),
            file_size: file.size,
            is_primary: false,
            sort_order: 0,
          })
          .select('*')
          .maybeSingle();

        if (rowData) {
          mediaRecord = mapMedia(rowData as Record<string, unknown>);
        }

        onProgress?.(100);
        return {
          url: pubData.publicUrl,
          format: ext,
          size: file.size,
          objectPath,
          mediaType,
          mediaRecord,
        };
      }
    }
  }

  // Fallback to authenticated server-side /api/upload endpoint (also validates magic bytes)
  onProgress?.(55);
  const form = new FormData();
  form.append('file', file);
  const resp = await authFetch(`/api/upload?bucket=${encodeURIComponent(bucket)}`, {
    method: 'POST',
    body: form,
  });
  const parsed = await safeReadJson<{
    url?: string;
    format?: string;
    size?: number;
    path?: string;
    error?: string;
  }>(resp, 'Upload failed. Please try again.');
  if (!parsed.ok || !parsed.data) {
    throw new Error(parsed.rawError || 'Upload failed.');
  }
  if (!resp.ok || !parsed.data.url) {
    throw new Error(parsed.data.error || 'Upload failed.');
  }
  onProgress?.(100);
  return {
    url: parsed.data.url,
    format: parsed.data.format || ext,
    size: parsed.data.size || file.size,
    objectPath: parsed.data.path || objectPath,
    mediaType,
  };
}

export async function uploadAdminAsset(
  file: File,
  bucket: StorageBucketName = STORAGE_BUCKETS.productImages,
): Promise<{ url: string; format: string; size: number }> {
  const res = await uploadMediaToBucket(file, bucket);
  return { url: res.url, format: res.format, size: res.size };
}

export async function fetchAllMedia(bucketFilter?: StorageBucketName | 'all'): Promise<ProductMediaRecord[]> {
  const client = requireSupabase();
  let q = client.from('product_media').select('*').order('created_at', { ascending: false }).limit(200);
  if (bucketFilter && bucketFilter !== 'all') {
    q = q.eq('bucket_id', bucketFilter);
  }
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return (data || []).map((row) => mapMedia(row as Record<string, unknown>));
}

export async function deleteMediaItem(item: ProductMediaRecord): Promise<void> {
  const client = requireSupabase();
  await client.storage.from(item.bucketId).remove([item.objectPath]);
  const { error } = await client.from('product_media').delete().eq('id', item.id);
  if (error) throw new Error(error.message);
}

export async function uploadCustomerReference(file: File): Promise<{ url: string; format: string; size: number }> {
  const { ext } = validateUploadFile(file);
  const form = new FormData();
  form.append('file', file);
  const resp = await fetch('/api/upload/custom', {
    method: 'POST',
    body: form,
  });
  const parsed = await safeReadJson<{ url?: string; format?: string; size?: number; error?: string }>(
    resp,
    'Upload failed. Please try again.',
  );
  if (!parsed.ok || !parsed.data) {
    throw new Error(parsed.rawError || 'Upload failed.');
  }
  if (!resp.ok || !parsed.data.url) {
    throw new Error(parsed.data.error || 'Upload failed.');
  }
  return {
    url: parsed.data.url,
    format: parsed.data.format || ext,
    size: parsed.data.size || file.size,
  };
}

// ----------------------------------------------------------------------------
// Supabase Realtime Subscriptions
// ----------------------------------------------------------------------------
export function subscribeToCatalogChanges(onChange: () => void): () => void {
  if (!supabase) return () => {};
  const channel = supabase
    .channel('store-catalog-realtime')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'products' }, onChange)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'categories' }, onChange)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'product_media' }, onChange)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'site_config' }, onChange)
    .subscribe();

  return () => {
    supabase?.removeChannel(channel);
  };
}

export function subscribeToAdminChanges(onChange: () => void): () => void {
  if (!supabase) return () => {};
  const channel = supabase
    .channel('admin-records-realtime')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, onChange)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'inquiries' }, onChange)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'inventory' }, onChange)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'printer_inventory' }, onChange)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'products' }, onChange)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'product_media' }, onChange)
    .subscribe();

  return () => {
    supabase?.removeChannel(channel);
  };
}
