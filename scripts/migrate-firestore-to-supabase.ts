/**
 * One-shot data migration utility: Firestore JSON export -> Supabase PostgreSQL.
 *
 * Usage:
 *   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... \
 *     npx tsx scripts/migrate-firestore-to-supabase.ts ./firestore-export.json
 *
 * Expected export shape:
 * {
 *   "siteConfig": { "store": { ... } },
 *   "categories": { "<id>": { ... } },
 *   "products": { "<id>": { ... } },
 *   "orders": { "<id>": { ... , "items": { "<itemId>": { ... } } } },
 *   "inquiries": { "<id>": { ... } },
 *   "users": [{ "email": "...", "fullName": "..." }]
 * }
 *
 * Note on user migration:
 *   Never attempt to copy raw password hashes blindly. Instead, invite existing users
 *   via Supabase Auth Admin (`inviteUserByEmail` or password reset email) so accounts
 *   re-verify securely with zero credential exposure.
 */
import fs from 'fs';
import path from 'path';
import { createClient } from '@supabase/supabase-js';

function toIso(val: unknown): string {
  if (!val) return new Date().toISOString();
  if (typeof val === 'string') return val;
  if (typeof val === 'object' && val !== null && '_seconds' in val) {
    const secs = Number((val as { _seconds: number })._seconds);
    return new Date(secs * 1000).toISOString();
  }
  return new Date().toISOString();
}

async function main() {
  const filePath = process.argv[2];
  if (!filePath) {
    console.error('Usage: npx tsx scripts/migrate-firestore-to-supabase.ts <path-to-firestore-export.json>');
    process.exit(1);
  }
  const url = process.env.SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) {
    console.error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY before running this migration script.');
    process.exit(1);
  }

  const raw = JSON.parse(fs.readFileSync(path.resolve(filePath), 'utf8')) as Record<string, Record<string, Record<string, unknown>>>;
  const supabase = createClient(url, key, { auth: { persistSession: false } });

  const categories = Object.entries(raw.categories || {}).map(([id, doc]) => ({
    id,
    name: String(doc.name || ''),
    slug: String(doc.slug || id),
    description: String(doc.description || ''),
    image_url: String(doc.imageUrl || ''),
    sort_order: Number(doc.sortOrder || 0),
    is_active: doc.isActive !== false,
    created_at: toIso(doc.createdAt),
    updated_at: toIso(doc.updatedAt),
  }));

  if (categories.length > 0) {
    const { error } = await supabase.from('categories').upsert(categories, { onConflict: 'id' });
    if (error) throw new Error(`Categories migration failed: ${error.message}`);
    console.log(`Migrated ${categories.length} categories.`);
  }

  const validCategoryIds = new Set(categories.map((c) => c.id));
  const products = Object.entries(raw.products || {}).map(([id, doc]) => ({
    id,
    name: String(doc.name || ''),
    slug: String(doc.slug || id),
    category_id: validCategoryIds.has(String(doc.categoryId || '')) ? String(doc.categoryId) : null,
    category_name: String(doc.categoryName || 'General'),
    description: String(doc.description || '3D Printed Creation'),
    price: Number(doc.price || 0),
    compare_at_price: Number(doc.compareAtPrice || 0),
    stock: Number(doc.stock || 0),
    in_stock: doc.inStock !== false,
    featured: Boolean(doc.featured),
    best_seller: Boolean(doc.bestSeller),
    new_arrival: Boolean(doc.newArrival),
    images: Array.isArray(doc.images) ? doc.images : [],
    model_url: String(doc.modelUrl || ''),
    model_format: String(doc.modelFormat || 'procedural'),
    procedural_type: String(doc.proceduralType || 'lotus'),
    sizes: Array.isArray(doc.sizes) ? doc.sizes : [],
    colors: Array.isArray(doc.colors) ? doc.colors : [],
    materials: Array.isArray(doc.materials) ? doc.materials : [],
    dimensions: String(doc.dimensions || ''),
    weight_grams: Number(doc.weightGrams || 0),
    lead_time_days: String(doc.leadTimeDays || '4–6 business days'),
    created_at: toIso(doc.createdAt),
    updated_at: toIso(doc.updatedAt),
  }));

  if (products.length > 0) {
    const { error } = await supabase.from('products').upsert(products, { onConflict: 'id' });
    if (error) throw new Error(`Products migration failed: ${error.message}`);
    console.log(`Migrated ${products.length} products.`);
  }

  const ordersEntries = Object.entries(raw.orders || {});
  if (ordersEntries.length > 0) {
    const orders = ordersEntries.map(([id, doc]) => ({
      id,
      order_number: String(doc.orderNumber || id.toUpperCase()),
      customer_name: String(doc.customerName || 'Customer'),
      mobile: String(doc.mobile || ''),
      whatsapp: String(doc.whatsapp || ''),
      address: String(doc.address || ''),
      city: String(doc.city || ''),
      state: String(doc.state || ''),
      pin_code: String(doc.pinCode || ''),
      order_notes: String(doc.orderNotes || ''),
      subtotal: Math.max(1, Number(doc.subtotal || 1)),
      shipping_fee: Math.max(0, Number(doc.shippingFee || 0)),
      total_amount: Math.max(1, Number(doc.totalAmount || 1)),
      item_count: Math.max(1, Number(doc.itemCount || 1)),
      status: String(doc.status || 'Pending'),
      email_status: String(doc.emailStatus || 'pending'),
      created_at: toIso(doc.createdAt),
      updated_at: toIso(doc.updatedAt),
    }));
    const { error: ordErr } = await supabase.from('orders').upsert(orders, { onConflict: 'id' });
    if (ordErr) throw new Error(`Orders migration failed: ${ordErr.message}`);
    console.log(`Migrated ${orders.length} orders.`);

    const validProductIds = new Set(products.map((p) => p.id));
    const items: Record<string, unknown>[] = [];
    for (const [orderId, doc] of ordersEntries) {
      const subItems = (doc.items || {}) as Record<string, Record<string, unknown>>;
      for (const [itemId, item] of Object.entries(subItems)) {
        const pid = String(item.productId || '');
        items.push({
          id: itemId,
          order_id: orderId,
          product_id: validProductIds.has(pid) ? pid : null,
          product_name: String(item.productName || '3D Item'),
          image_url: String(item.imageUrl || ''),
          unit_price: Number(item.unitPrice || 1),
          quantity: Math.max(1, Number(item.quantity || 1)),
          line_total: Number(item.lineTotal || 1),
          selected_size: String(item.selectedSize || ''),
          selected_color: String(item.selectedColor || ''),
          selected_material: String(item.selectedMaterial || ''),
          customization_notes: String(item.customizationNotes || ''),
          reference_file_url: String(item.referenceFileUrl || ''),
          created_at: toIso(item.createdAt),
        });
      }
    }
    if (items.length > 0) {
      const { error: itemErr } = await supabase.from('order_items').upsert(items, { onConflict: 'id' });
      if (itemErr) throw new Error(`Order items migration failed: ${itemErr.message}`);
      console.log(`Migrated ${items.length} order items.`);
    }
  }

  const inquiries = Object.entries(raw.inquiries || {}).map(([id, doc]) => ({
    id,
    name: String(doc.name || 'Visitor'),
    email: String(doc.email || 'unknown@example.com'),
    phone: String(doc.phone || ''),
    subject: String(doc.subject || ''),
    message: String(doc.message || ''),
    status: String(doc.status || 'New'),
    created_at: toIso(doc.createdAt),
  }));
  if (inquiries.length > 0) {
    const { error } = await supabase.from('inquiries').upsert(inquiries, { onConflict: 'id' });
    if (error) throw new Error(`Inquiries migration failed: ${error.message}`);
    console.log(`Migrated ${inquiries.length} inquiries.`);
  }

  console.log('Migration complete. Verify row counts in Supabase Dashboard -> Table Editor.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
