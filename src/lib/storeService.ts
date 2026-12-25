import {
  collection,
  doc,
  getDoc,
  getDocs,
  addDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  orderBy,
  limit,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import {
  db,
  authFetch,
  handleFirestoreError,
  OperationType,
  slugify,
} from './firebase';
import { DEFAULT_CATEGORIES, DEFAULT_PRODUCTS, DEFAULT_SITE_CONFIG } from '../data/catalog';
import type {
  CartItem,
  CategoryRecord,
  EmailStatus,
  InquiryRecord,
  OrderItemRecord,
  OrderRecord,
  OrderStatus,
  ProductRecord,
  SiteConfig,
} from '../types';

export async function fetchSiteConfig(): Promise<SiteConfig> {
  const path = 'siteConfig/store';
  try {
    const snap = await getDoc(doc(db, 'siteConfig', 'store'));
    if (snap.exists()) {
      return { ...DEFAULT_SITE_CONFIG, ...(snap.data() as Partial<SiteConfig>) };
    }
    return DEFAULT_SITE_CONFIG;
  } catch (err) {
    console.warn('Using default store config:', err instanceof Error ? err.message : err);
    return DEFAULT_SITE_CONFIG;
  }
}

export async function saveSiteConfig(config: SiteConfig): Promise<void> {
  const path = 'siteConfig/store';
  try {
    const payload = {
      announcementText: config.announcementText.trim().slice(0, 200),
      heroHeadline: config.heroHeadline.trim().slice(0, 140),
      heroSubtitle: config.heroSubtitle.trim().slice(0, 280),
      businessPhone: config.businessPhone.trim().slice(0, 30),
      whatsappNumber: config.whatsappNumber.replace(/[^0-9]/g, '').slice(0, 24),
      businessEmail: config.businessEmail.trim().slice(0, 160),
      businessAddress: config.businessAddress.trim().slice(0, 400),
      mapEmbedUrl: (config.mapEmbedUrl || '').trim().slice(0, 800),
      instagramUrl: (config.instagramUrl || '').trim().slice(0, 300),
      youtubeUrl: (config.youtubeUrl || '').trim().slice(0, 300),
      facebookUrl: (config.facebookUrl || '').trim().slice(0, 300),
      freeShippingThreshold: Number(config.freeShippingThreshold) || 0,
      flatShippingFee: Number(config.flatShippingFee) || 0,
      currencySymbol: config.currencySymbol.trim().slice(0, 8) || '₹',
      updatedAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'siteConfig', 'store'), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function fetchCategories(includeInactive = false): Promise<CategoryRecord[]> {
  const path = 'categories';
  try {
    const q = includeInactive
      ? query(collection(db, path), orderBy('sortOrder', 'asc'), limit(150))
      : query(collection(db, path), where('isActive', '==', true), limit(150));
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CategoryRecord, 'id'>) }));
    items.sort((a, b) => (a.sortOrder ?? 999) - (b.sortOrder ?? 999));
    return items;
  } catch (err) {
    console.warn('Could not load categories from Firestore:', err instanceof Error ? err.message : err);
    return [];
  }
}

export async function fetchProducts(): Promise<ProductRecord[]> {
  const path = 'products';
  try {
    const q = query(collection(db, path), limit(250));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ProductRecord, 'id'>) }));
  } catch (err) {
    console.warn('Could not load products from Firestore:', err instanceof Error ? err.message : err);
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
  const path = 'categories';
  const cleanName = data.name.trim().slice(0, 80);
  const slug = slugify(cleanName) || `category-${Date.now()}`;
  const docId = `cat-${slug}-${Math.random().toString(36).slice(2, 6)}`.slice(0, 120);
  try {
    await setDoc(doc(db, path, docId), {
      name: cleanName,
      slug,
      description: data.description.trim().slice(0, 400),
      imageUrl: (data.imageUrl || '').trim().slice(0, 500),
      sortOrder: Number(data.sortOrder) || 0,
      isActive: Boolean(data.isActive),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return docId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `${path}/${docId}`);
  }
}

export async function updateCategory(
  id: string,
  data: Partial<Pick<CategoryRecord, 'name' | 'description' | 'imageUrl' | 'sortOrder' | 'isActive'>>,
): Promise<void> {
  const path = `categories/${id}`;
  try {
    const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (data.name !== undefined) {
      payload.name = data.name.trim().slice(0, 80);
      payload.slug = slugify(data.name) || 'category';
    }
    if (data.description !== undefined) payload.description = data.description.trim().slice(0, 400);
    if (data.imageUrl !== undefined) payload.imageUrl = data.imageUrl.trim().slice(0, 500);
    if (data.sortOrder !== undefined) payload.sortOrder = Number(data.sortOrder) || 0;
    if (data.isActive !== undefined) payload.isActive = Boolean(data.isActive);
    await updateDoc(doc(db, 'categories', id), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteCategory(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'categories', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `categories/${id}`);
  }
}

export async function saveProduct(
  product: Omit<ProductRecord, 'id' | 'slug' | 'createdAt' | 'updatedAt' | 'isStarterPreview'>,
  existingId?: string,
): Promise<string> {
  const cleanName = product.name.trim().slice(0, 140);
  const slug = slugify(cleanName) || `product-${Date.now()}`;
  const docId = existingId || `prod-${slug}-${Math.random().toString(36).slice(2, 6)}`.slice(0, 120);

  const commonFields = {
    name: cleanName,
    slug,
    categoryId: product.categoryId.trim(),
    categoryName: product.categoryName.trim().slice(0, 80),
    description: product.description.trim().slice(0, 2500),
    price: Math.max(0, Number(product.price) || 0),
    compareAtPrice: product.compareAtPrice ? Math.max(0, Number(product.compareAtPrice)) : 0,
    stock: Math.max(0, Math.floor(Number(product.stock) || 0)),
    inStock: Boolean(product.inStock),
    featured: Boolean(product.featured),
    bestSeller: Boolean(product.bestSeller),
    newArrival: Boolean(product.newArrival),
    images: product.images.filter(Boolean).slice(0, 8),
    modelUrl: (product.modelUrl || '').trim().slice(0, 600),
    modelFormat: product.modelFormat || 'procedural',
    proceduralType: product.proceduralType || 'lotus',
    sizes: product.sizes.filter(Boolean).slice(0, 8),
    colors: product.colors.filter(Boolean).slice(0, 10),
    materials: product.materials.filter(Boolean).slice(0, 8),
    dimensions: (product.dimensions || '').trim().slice(0, 120),
    weightGrams: Number(product.weightGrams) || 0,
    leadTimeDays: (product.leadTimeDays || '4–6 business days').trim().slice(0, 60),
    updatedAt: serverTimestamp(),
  };

  try {
    if (existingId) {
      await updateDoc(doc(db, 'products', existingId), commonFields);
    } else {
      await setDoc(doc(db, 'products', docId), {
        ...commonFields,
        createdAt: serverTimestamp(),
      });
    }
    return docId;
  } catch (err) {
    handleFirestoreError(err, existingId ? OperationType.UPDATE : OperationType.CREATE, `products/${docId}`);
  }
}

export async function deleteProduct(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'products', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `products/${id}`);
  }
}

export async function seedStarterCatalog(): Promise<{ categoriesAdded: number; productsAdded: number }> {
  try {
    const batch = writeBatch(db);
    let categoriesAdded = 0;
    let productsAdded = 0;

    for (const cat of DEFAULT_CATEGORIES) {
      batch.set(doc(db, 'categories', cat.id), {
        name: cat.name,
        slug: cat.slug,
        description: cat.description,
        imageUrl: cat.imageUrl || '',
        sortOrder: cat.sortOrder,
        isActive: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      categoriesAdded += 1;
    }

    for (const prod of DEFAULT_PRODUCTS) {
      batch.set(doc(db, 'products', prod.id), {
        name: prod.name,
        slug: prod.slug,
        categoryId: prod.categoryId,
        categoryName: prod.categoryName,
        description: prod.description,
        price: prod.price,
        compareAtPrice: prod.compareAtPrice || 0,
        stock: prod.stock,
        inStock: prod.inStock,
        featured: prod.featured,
        bestSeller: prod.bestSeller,
        newArrival: prod.newArrival,
        images: prod.images,
        modelUrl: '',
        modelFormat: prod.modelFormat,
        proceduralType: prod.proceduralType || 'lotus',
        sizes: prod.sizes,
        colors: prod.colors,
        materials: prod.materials,
        dimensions: prod.dimensions || '',
        weightGrams: prod.weightGrams || 0,
        leadTimeDays: prod.leadTimeDays || '4–6 business days',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      productsAdded += 1;
    }

    batch.set(doc(db, 'siteConfig', 'store'), {
      ...DEFAULT_SITE_CONFIG,
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
    return { categoriesAdded, productsAdded };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'seedStarterCatalog');
  }
}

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
}): Promise<{ orderId: string; orderNumber: string; emailStatus: EmailStatus; emailMessage?: string }> {
  const orderId = `ord-${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
  const orderNumber = generateOrderNumber();
  const itemCount = input.items.reduce((sum, item) => sum + item.quantity, 0);

  try {
    const batch = writeBatch(db);
    const orderRef = doc(db, 'orders', orderId);
    batch.set(orderRef, {
      orderNumber,
      customerName: input.customerName.trim().slice(0, 120),
      mobile: input.mobile.trim().slice(0, 24),
      whatsapp: (input.whatsapp || '').trim().slice(0, 24),
      address: input.address.trim().slice(0, 400),
      city: input.city.trim().slice(0, 80),
      state: input.state.trim().slice(0, 80),
      pinCode: input.pinCode.trim().slice(0, 12),
      orderNotes: (input.orderNotes || '').trim().slice(0, 1000),
      subtotal: Number(input.subtotal),
      shippingFee: Number(input.shippingFee),
      totalAmount: Number(input.totalAmount),
      itemCount,
      status: 'Pending' as OrderStatus,
      emailStatus: 'pending' as EmailStatus,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    input.items.forEach((item, index) => {
      const itemId = `item-${index + 1}-${crypto.randomUUID().replace(/-/g, '').slice(0, 8)}`;
      const itemRef = doc(db, 'orders', orderId, 'items', itemId);
      batch.set(itemRef, {
        orderId,
        productId: item.productId.slice(0, 128),
        productName: item.productName.slice(0, 160),
        imageUrl: (item.imageUrl || '').slice(0, 600),
        unitPrice: Number(item.unitPrice),
        quantity: Number(item.quantity),
        lineTotal: Number(item.unitPrice) * Number(item.quantity),
        selectedSize: (item.selectedSize || '').slice(0, 60),
        selectedColor: (item.selectedColor || '').slice(0, 60),
        selectedMaterial: (item.selectedMaterial || '').slice(0, 80),
        customizationNotes: (item.customizationNotes || '').slice(0, 600),
        referenceFileUrl: (item.referenceFileUrl || '').slice(0, 600),
        createdAt: serverTimestamp(),
      });
    });

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `orders/${orderId}`);
  }

  // Trigger backend transactional email notification (non-fatal if email provider is not yet configured)
  let emailStatus: EmailStatus = 'unconfigured';
  let emailMessage: string | undefined;
  try {
    const resp = await fetch('/api/orders/notify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        orderNumber,
        customerName: input.customerName.trim(),
        mobile: input.mobile.trim(),
        whatsapp: (input.whatsapp || '').trim() || undefined,
        address: input.address.trim(),
        city: input.city.trim(),
        state: input.state.trim(),
        pinCode: input.pinCode.trim(),
        orderNotes: (input.orderNotes || '').trim() || undefined,
        currencySymbol: input.currencySymbol,
        subtotal: input.subtotal,
        shippingFee: input.shippingFee,
        totalAmount: input.totalAmount,
        items: input.items.map((item) => ({
          productName: item.productName,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          lineTotal: item.unitPrice * item.quantity,
          selectedSize: item.selectedSize,
          selectedColor: item.selectedColor,
          selectedMaterial: item.selectedMaterial,
          customizationNotes: item.customizationNotes,
          referenceFileUrl: item.referenceFileUrl,
        })),
      }),
    });
    const result = await resp.json();
    if (result.emailSent) {
      emailStatus = 'sent';
    } else if (result.status === 'unconfigured') {
      emailStatus = 'unconfigured';
      emailMessage = result.message;
    } else {
      emailStatus = 'failed';
      emailMessage = result.error;
    }
  } catch {
    emailStatus = 'failed';
    emailMessage = 'Order saved, but the email notification request could not be completed.';
  }

  return { orderId, orderNumber, emailStatus, emailMessage };
}

export async function fetchAllOrders(): Promise<OrderRecord[]> {
  try {
    const q = query(collection(db, 'orders'), orderBy('createdAt', 'desc'), limit(200));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<OrderRecord, 'id'>) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'orders');
  }
}

export async function fetchOrderItems(orderId: string): Promise<OrderItemRecord[]> {
  try {
    const q = query(collection(db, 'orders', orderId, 'items'), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<OrderItemRecord, 'id'>) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `orders/${orderId}/items`);
  }
}

export async function updateOrderStatus(orderId: string, status: OrderStatus): Promise<void> {
  try {
    await updateDoc(doc(db, 'orders', orderId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `orders/${orderId}`);
  }
}

export async function deleteOrderRecord(orderId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'orders', orderId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `orders/${orderId}`);
  }
}

export async function submitContactInquiry(input: {
  name: string;
  email: string;
  phone?: string;
  subject?: string;
  message: string;
}): Promise<{ saved: boolean; emailSent: boolean }> {
  const inquiryId = `inq-${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`;
  try {
    await setDoc(doc(db, 'inquiries', inquiryId), {
      name: input.name.trim().slice(0, 120),
      email: input.email.trim().slice(0, 160),
      phone: (input.phone || '').trim().slice(0, 24),
      subject: (input.subject || '').trim().slice(0, 160),
      message: input.message.trim().slice(0, 2000),
      status: 'New',
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `inquiries/${inquiryId}`);
  }

  let emailSent = false;
  try {
    const resp = await fetch('/api/contact/notify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    const data = await resp.json();
    emailSent = Boolean(data.emailSent);
  } catch {
    emailSent = false;
  }

  return { saved: true, emailSent };
}

export async function fetchAllInquiries(): Promise<InquiryRecord[]> {
  try {
    const q = query(collection(db, 'inquiries'), orderBy('createdAt', 'desc'), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<InquiryRecord, 'id'>) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'inquiries');
  }
}

export async function updateInquiryStatus(id: string, status: 'New' | 'Replied' | 'Closed'): Promise<void> {
  try {
    await updateDoc(doc(db, 'inquiries', id), { status });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `inquiries/${id}`);
  }
}

export async function uploadAdminAsset(file: File): Promise<{ url: string; format: string; size: number }> {
  const form = new FormData();
  form.append('file', file);
  const resp = await authFetch('/api/upload', {
    method: 'POST',
    body: form,
  });
  const data = await resp.json();
  if (!resp.ok) {
    throw new Error(data.error || 'Upload failed.');
  }
  return data;
}

export async function uploadCustomerReference(file: File): Promise<{ url: string; format: string; size: number }> {
  const form = new FormData();
  form.append('file', file);
  const resp = await fetch('/api/upload/custom', {
    method: 'POST',
    body: form,
  });
  const data = await resp.json();
  if (!resp.ok) {
    throw new Error(data.error || 'Upload failed.');
  }
  return data;
}

// Keep unused import check satisfied
export { addDoc };
