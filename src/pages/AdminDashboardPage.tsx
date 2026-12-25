import { useCallback, useEffect, useMemo, useState } from 'react';
import { type User } from '@supabase/supabase-js';
import {
  LayoutDashboard,
  Package,
  Layers,
  Printer,
  Boxes,
  Image as ImageIcon,
  ShoppingCart,
  MessageSquare,
  Settings,
  LogOut,
  Plus,
  Trash2,
  Edit3,
  Copy,
  Eye,
  EyeOff,
  Loader2,
  Search,
  Database,
  X,
  Mail,
  Upload,
  Check,
  AlertTriangle,
  Film,
  ArrowUpDown,
  ShieldAlert,
  Home,
  ExternalLink,
  Menu,
  RefreshCw,
} from 'lucide-react';
import {
  AUTHORIZED_ADMIN_EMAIL,
  STORAGE_BUCKETS,
  computeStockStatus,
  formatCurrency,
  isAuthorizedAdminEmail,
  isCurrentUserAdmin,
  isSupabaseConfigured,
  logOutUser,
  signInWithGoogle,
} from '../lib/supabase';
import {
  adjustProductInventory,
  createCategory,
  deleteCategory,
  deleteMediaItem,
  deleteOrderRecord,
  deletePrinter,
  deleteProduct,
  duplicateProduct,
  fetchAllInquiries,
  fetchAllMedia,
  fetchAllOrders,
  fetchCategories,
  fetchInventory,
  fetchInventoryMovements,
  fetchOrderItems,
  fetchPrinters,
  fetchProducts,
  retryOrderEmail,
  savePrinter,
  saveProduct,
  saveSiteConfig,
  seedStarterCatalog,
  subscribeToAdminChanges,
  toggleProductPublished,
  updateCategory,
  updateInquiryStatus,
  updateOrderStatus,
  uploadMediaToBucket,
} from '../lib/storeService';
import { MediaUploadZone } from '../components/MediaUploadZone';
import type {
  CategoryRecord,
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
  StorageBucketName,
} from '../types';

interface AdminDashboardPageProps {
  authReady: boolean;
  user: User | null;
  categories: CategoryRecord[];
  products: ProductRecord[];
  config: SiteConfig;
  dbHasProducts: boolean;
  onRefreshStoreData: () => Promise<void>;
  onNavigateHome: () => void;
}

type AdminTab =
  | 'overview'
  | 'products'
  | 'categories'
  | 'printers'
  | 'inventory'
  | 'media'
  | 'orders'
  | 'inquiries'
  | 'settings';

const ORDER_STATUSES: OrderStatus[] = [
  'New',
  'Pending Confirmation',
  'Confirmed',
  'Processing',
  'Ready',
  'Shipped',
  'Delivered',
  'Completed',
  'Cancelled',
];

const PRINTER_STATUSES: PrinterStatus[] = ['Active', 'Printing', 'Maintenance', 'Offline'];

const MEDIA_BUCKET_OPTIONS: { id: StorageBucketName; label: string; kind: 'image' | 'video' }[] = [
  { id: STORAGE_BUCKETS.productImages, label: 'Product Images', kind: 'image' },
  { id: STORAGE_BUCKETS.productVideos, label: 'Product Videos (WEBM)', kind: 'video' },
  { id: STORAGE_BUCKETS.printerImages, label: 'Printer Images', kind: 'image' },
  { id: STORAGE_BUCKETS.inventoryMedia, label: 'Inventory Media', kind: 'image' },
];

const EMPTY_PRODUCT_FORM = {
  id: '',
  name: '',
  sku: '',
  categoryId: '',
  description: '',
  price: 0,
  compareAtPrice: 0,
  stock: 10,
  lowStockThreshold: 5,
  inStock: true,
  status: 'published' as ProductPublishStatus,
  featured: false,
  bestSeller: false,
  newArrival: true,
  tagsText: '',
  specsText: '',
  images: [] as string[],
  videos: [] as string[],
  modelUrl: '',
  modelFormat: 'procedural' as ModelFormat,
  proceduralType: 'lotus' as ProceduralSculptureType,
  sizesText: '6 Inch, 9 Inch, 12 Inch',
  colorsText: 'Antique Gold, Obsidian Matte',
  materialsText: 'SLA Resin, Silk Metallic PLA+',
  dimensions: '',
  weightGrams: 350,
  leadTimeDays: '4–6 business days',
};

const EMPTY_PRINTER_FORM = {
  id: '',
  name: '',
  model: '',
  serialNumber: '',
  buildVolume: '256 × 256 × 256 mm',
  status: 'Active' as PrinterStatus,
  imageUrls: [] as string[],
  lastServiceDate: '',
  notes: '',
};

const EMPTY_CATEGORY_FORM = {
  id: '',
  name: '',
  description: '',
  sortOrder: 1,
  isActive: true,
  imageUrls: [] as string[],
};

function parseSpecsText(raw: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of raw.split('\n')) {
    const idx = line.indexOf(':');
    if (idx === -1) continue;
    const key = line.slice(0, idx).trim();
    const val = line.slice(idx + 1).trim();
    if (key && val) out[key] = val;
  }
  return out;
}

function formatSpecsText(specs?: Record<string, string>): string {
  if (!specs) return '';
  return Object.entries(specs)
    .map(([k, v]) => `${k}: ${v}`)
    .join('\n');
}

function stockBadgeClass(status: string): string {
  if (status === 'In Stock') return 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300';
  if (status === 'Low Stock') return 'border-amber-500/30 bg-amber-500/10 text-amber-300';
  return 'border-rose-500/30 bg-rose-500/10 text-rose-300';
}

function emailStatusBadgeClass(status: string): string {
  if (status === 'sent') return 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300';
  if (status === 'failed') return 'border-rose-500/30 bg-rose-500/10 text-rose-300';
  if (status === 'unconfigured') return 'border-amber-500/30 bg-amber-500/10 text-amber-300';
  return 'border-zinc-500/30 bg-zinc-500/10 text-zinc-300';
}

function formatFileSize(bytes: number): string {
  if (!bytes) return '—';
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function AdminDashboardPage({
  authReady,
  user,
  categories: storeCategories,
  products: storeProducts,
  config,
  dbHasProducts,
  onRefreshStoreData,
  onNavigateHome,
}: AdminDashboardPageProps) {
  const [isAdminVerified, setIsAdminVerified] = useState(false);
  const [checkingRole, setCheckingRole] = useState(true);
  const [tab, setTab] = useState<AdminTab>('overview');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Admin datasets (include unpublished products & inactive categories)
  const [allProducts, setAllProducts] = useState<ProductRecord[]>(storeProducts);
  const [allCategories, setAllCategories] = useState<CategoryRecord[]>(storeCategories);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [inquiries, setInquiries] = useState<InquiryRecord[]>([]);
  const [printers, setPrinters] = useState<PrinterRecord[]>([]);
  const [inventoryRows, setInventoryRows] = useState<InventoryRecord[]>([]);
  const [movements, setMovements] = useState<InventoryMovementRecord[]>([]);
  const [mediaItems, setMediaItems] = useState<ProductMediaRecord[]>([]);
  const [loadingAdminData, setLoadingAdminData] = useState(false);
  const [emailConfigured, setEmailConfigured] = useState<boolean | null>(null);
  const [emailSenderConfigured, setEmailSenderConfigured] = useState<boolean | null>(null);

  // Products filters & modal
  const [productSearch, setProductSearch] = useState('');
  const [productCategoryFilter, setProductCategoryFilter] = useState('all');
  const [productStatusFilter, setProductStatusFilter] = useState<'all' | ProductPublishStatus>('all');
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [productForm, setProductForm] = useState(EMPTY_PRODUCT_FORM);
  const [savingProduct, setSavingProduct] = useState(false);
  const [uploadingModel, setUploadingModel] = useState(false);

  // Categories modal/form
  const [categoryModalOpen, setCategoryModalOpen] = useState(false);
  const [categoryForm, setCategoryForm] = useState(EMPTY_CATEGORY_FORM);
  const [savingCat, setSavingCat] = useState(false);

  // Printers modal/form
  const [printerModalOpen, setPrinterModalOpen] = useState(false);
  const [printerForm, setPrinterForm] = useState(EMPTY_PRINTER_FORM);
  const [savingPrinter, setSavingPrinter] = useState(false);

  // Inventory adjustment modal
  const [adjustTarget, setAdjustTarget] = useState<ProductRecord | null>(null);
  const [adjustDelta, setAdjustDelta] = useState<number>(5);
  const [adjustType, setAdjustType] = useState<'restock' | 'manual_adjustment' | 'damage_loss'>('restock');
  const [adjustReason, setAdjustReason] = useState('');
  const [savingAdjust, setSavingAdjust] = useState(false);

  // Media library filters & upload
  const [mediaBucketFilter, setMediaBucketFilter] = useState<StorageBucketName | 'all'>('all');
  const [uploadBucket, setUploadBucket] = useState<StorageBucketName>(STORAGE_BUCKETS.productImages);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Orders filters & detail modal
  const [orderSearch, setOrderSearch] = useState('');
  const [orderStatusFilter, setOrderStatusFilter] = useState<'All' | OrderStatus>('All');
  const [selectedOrder, setSelectedOrder] = useState<OrderRecord | null>(null);
  const [selectedOrderItems, setSelectedOrderItems] = useState<OrderItemRecord[]>([]);
  const [orderInternalNotes, setOrderInternalNotes] = useState('');
  const [orderStatusDraft, setOrderStatusDraft] = useState<OrderStatus>('Pending Confirmation');
  const [savingOrderUpdate, setSavingOrderUpdate] = useState(false);
  const [loadingOrderItems, setLoadingOrderItems] = useState(false);
  const [retryingEmailOrderNumber, setRetryingEmailOrderNumber] = useState<string | null>(null);

  // Settings form
  const [settingsForm, setSettingsForm] = useState<SiteConfig>(config);
  const [savingSettings, setSavingSettings] = useState(false);
  const [seeding, setSeeding] = useState(false);

  // In-app confirmation modal (avoids iframe-blocked native window.confirm)
  const [confirmState, setConfirmState] = useState<{
    title: string;
    message: string;
    onConfirm: () => Promise<void>;
  } | null>(null);
  const [confirmingAction, setConfirmingAction] = useState(false);

  useEffect(() => {
    setSettingsForm(config);
  }, [config]);

  useEffect(() => {
    fetch('/api/status')
      .then(async (r) => {
        const ct = r.headers.get('content-type') || '';
        if (!r.ok || !ct.includes('application/json')) return null;
        return r.json();
      })
      .then((d) => {
        setEmailConfigured(d ? Boolean(d.emailConfigured) : null);
        setEmailSenderConfigured(d ? Boolean(d.emailSenderConfigured) : null);
      })
      .catch(() => {
        setEmailConfigured(null);
        setEmailSenderConfigured(null);
      });
  }, []);

  // Verify Google OAuth account strictly matches amigos3dworld@gmail.com + RLS admins table
  useEffect(() => {
    if (!authReady) return;
    if (!user) {
      setIsAdminVerified(false);
      setCheckingRole(false);
      return;
    }
    let cancelled = false;
    setCheckingRole(true);
    const verify = async () => {
      if (!user.email_confirmed_at || !isAuthorizedAdminEmail(user.email)) {
        if (!cancelled) {
          setIsAdminVerified(false);
          setCheckingRole(false);
        }
        return;
      }
      try {
        const verified = await isCurrentUserAdmin(user);
        if (!cancelled) setIsAdminVerified(verified);
      } catch {
        if (!cancelled) setIsAdminVerified(false);
      } finally {
        if (!cancelled) setCheckingRole(false);
      }
    };
    verify();
    return () => {
      cancelled = true;
    };
  }, [authReady, user]);

  const loadAdminRecords = useCallback(async () => {
    setLoadingAdminData(true);
    try {
      const [
        prodsRes,
        catsRes,
        ordRes,
        inqRes,
        printRes,
        invRes,
        movRes,
        medRes,
      ] = await Promise.allSettled([
        fetchProducts(true),
        fetchCategories(true),
        fetchAllOrders(),
        fetchAllInquiries(),
        fetchPrinters(),
        fetchInventory(),
        fetchInventoryMovements(100),
        fetchAllMedia('all'),
      ]);

      if (prodsRes.status === 'fulfilled' && prodsRes.value.length > 0) setAllProducts(prodsRes.value);
      if (catsRes.status === 'fulfilled' && catsRes.value.length > 0) setAllCategories(catsRes.value);
      if (ordRes.status === 'fulfilled') setOrders(ordRes.value);
      if (inqRes.status === 'fulfilled') setInquiries(inqRes.value);
      if (printRes.status === 'fulfilled') setPrinters(printRes.value);
      if (invRes.status === 'fulfilled') setInventoryRows(invRes.value);
      if (movRes.status === 'fulfilled') setMovements(movRes.value);
      if (medRes.status === 'fulfilled') setMediaItems(medRes.value);
    } catch {
      setNotice({ type: 'err', text: 'Could not refresh live dashboard data. Please check your connection.' });
    } finally {
      setLoadingAdminData(false);
    }
  }, []);

  useEffect(() => {
    if (!isAdminVerified) return;
    loadAdminRecords();
    const unsub = subscribeToAdminChanges(() => {
      loadAdminRecords();
      onRefreshStoreData();
    });
    return unsub;
  }, [isAdminVerified, loadAdminRecords, onRefreshStoreData]);

  const refreshAll = async () => {
    await Promise.all([loadAdminRecords(), onRefreshStoreData()]);
  };

  const handleGoogleSignIn = async () => {
    setAuthError(null);
    setAuthSubmitting(true);
    try {
      const { error } = await signInWithGoogle();
      if (error) setAuthError(error.message);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Google sign-in could not be started.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleSignOutAndReturn = async (returnHome = false) => {
    await logOutUser();
    if (returnHome) onNavigateHome();
  };

  const handleSeedCatalog = async () => {
    setSeeding(true);
    setNotice(null);
    try {
      const res = await seedStarterCatalog();
      await refreshAll();
      setNotice({
        type: 'ok',
        text: `Loaded ${res.categoriesAdded} categories and ${res.productsAdded} flagship products into Supabase.`,
      });
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Failed to seed catalog.' });
    } finally {
      setSeeding(false);
    }
  };

  // Inventory lookup map by product_id
  const inventoryByProduct = useMemo(() => {
    const map = new Map<string, InventoryRecord>();
    for (const row of inventoryRows) map.set(row.productId, row);
    return map;
  }, [inventoryRows]);

  const productNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of allProducts) map.set(p.id, p.name);
    return map;
  }, [allProducts]);

  // Real-time KPI calculations (never hardcoded)
  const kpis = useMemo(() => {
    const totalProducts = allProducts.length;
    const activeProducts = allProducts.filter((p) => p.isPublished !== false && p.status !== 'archived').length;
    const totalUnits = allProducts.reduce((sum, p) => {
      const inv = inventoryByProduct.get(p.id);
      return sum + (inv ? inv.availableQuantity : p.stock);
    }, 0);
    const lowStockProducts = allProducts.filter((p) => {
      const inv = inventoryByProduct.get(p.id);
      const avail = inv ? inv.availableQuantity : p.stock;
      const thresh = inv ? inv.minThreshold : (p.lowStockThreshold ?? 5);
      return computeStockStatus(avail, thresh) === 'Low Stock';
    });
    const outOfStockProducts = allProducts.filter((p) => {
      const inv = inventoryByProduct.get(p.id);
      const avail = inv ? inv.availableQuantity : p.stock;
      return avail <= 0;
    });
    const pendingOrders = orders.filter((o) =>
      ['New', 'Pending', 'Pending Confirmation', 'Confirmed', 'Processing', 'Ready'].includes(o.status),
    ).length;
    const revenue = orders
      .filter((o) => o.status !== 'Cancelled' && o.totalAmount > 1)
      .reduce((sum, o) => sum + o.totalAmount, 0);

    return {
      totalProducts,
      activeProducts,
      totalUnits,
      lowStockProducts,
      outOfStockProducts,
      totalOrders: orders.length,
      pendingOrders,
      revenue,
      printerCount: printers.length,
    };
  }, [allProducts, inventoryByProduct, orders, printers]);

  const filteredProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    return allProducts.filter((p) => {
      if (productCategoryFilter !== 'all' && p.categoryId !== productCategoryFilter) return false;
      const st = p.status || (p.isPublished === false ? 'draft' : 'published');
      if (productStatusFilter !== 'all' && st !== productStatusFilter) return false;
      if (
        q &&
        !p.name.toLowerCase().includes(q) &&
        !(p.sku || '').toLowerCase().includes(q) &&
        !p.categoryName.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [allProducts, productSearch, productCategoryFilter, productStatusFilter]);

  const filteredOrders = useMemo(() => {
    const q = orderSearch.trim().toLowerCase();
    return orders.filter((o) => {
      if (orderStatusFilter !== 'All' && o.status !== orderStatusFilter) return false;
      if (
        q &&
        !o.orderNumber.toLowerCase().includes(q) &&
        !o.customerName.toLowerCase().includes(q) &&
        !o.mobile.toLowerCase().includes(q) &&
        !o.city.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [orders, orderSearch, orderStatusFilter]);

  const filteredMedia = useMemo(() => {
    if (mediaBucketFilter === 'all') return mediaItems;
    return mediaItems.filter((m) => m.bucketId === mediaBucketFilter);
  }, [mediaItems, mediaBucketFilter]);

  // --------------------------------------------------------------------------
  // Product Handlers
  // --------------------------------------------------------------------------
  const openNewProductModal = () => {
    setProductForm({
      ...EMPTY_PRODUCT_FORM,
      categoryId: allCategories[0]?.id || '',
    });
    setProductModalOpen(true);
  };

  const openEditProductModal = (prod: ProductRecord) => {
    setProductForm({
      id: prod.isStarterPreview ? '' : prod.id,
      name: prod.name,
      sku: prod.sku || '',
      categoryId: prod.categoryId,
      description: prod.description,
      price: prod.price,
      compareAtPrice: prod.compareAtPrice || 0,
      stock: prod.stock,
      lowStockThreshold: prod.lowStockThreshold ?? 5,
      inStock: prod.inStock,
      status: prod.status || (prod.isPublished === false ? 'draft' : 'published'),
      featured: prod.featured,
      bestSeller: prod.bestSeller,
      newArrival: prod.newArrival,
      tagsText: (prod.tags || []).join(', '),
      specsText: formatSpecsText(prod.specifications),
      images: [...prod.images],
      videos: [...(prod.videos || [])],
      modelUrl: prod.modelUrl || '',
      modelFormat: prod.modelFormat || 'procedural',
      proceduralType: prod.proceduralType || 'lotus',
      sizesText: prod.sizes.join(', '),
      colorsText: prod.colors.join(', '),
      materialsText: prod.materials.join(', '),
      dimensions: prod.dimensions || '',
      weightGrams: prod.weightGrams || 0,
      leadTimeDays: prod.leadTimeDays || '4–6 business days',
    });
    setProductModalOpen(true);
  };

  const handleUploadModelFile = async (file: File) => {
    setUploadingModel(true);
    setNotice(null);
    try {
      const uploaded = await uploadMediaToBucket(file, STORAGE_BUCKETS.productAssets, productForm.id || null);
      const fmt =
        uploaded.format === 'glb' || uploaded.format === 'gltf' || uploaded.format === 'stl'
          ? uploaded.format
          : 'glb';
      setProductForm((f) => ({ ...f, modelUrl: uploaded.url, modelFormat: fmt }));
      setNotice({ type: 'ok', text: `Uploaded 3D model ${file.name}.` });
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Model upload failed.' });
    } finally {
      setUploadingModel(false);
    }
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProduct(true);
    setNotice(null);
    try {
      const cat = allCategories.find((c) => c.id === productForm.categoryId);
      const splitCsv = (s: string) =>
        s
          .split(',')
          .map((x) => x.trim())
          .filter(Boolean);

      await saveProduct(
        {
          name: productForm.name,
          sku: productForm.sku.trim(),
          categoryId: productForm.categoryId || allCategories[0]?.id || '',
          categoryName: cat?.name || 'Custom 3D Printing',
          description: productForm.description,
          price: Number(productForm.price) || 0,
          compareAtPrice: Number(productForm.compareAtPrice) || 0,
          stock: Math.max(0, Math.floor(Number(productForm.stock) || 0)),
          lowStockThreshold: Math.max(0, Math.floor(Number(productForm.lowStockThreshold) || 5)),
          inStock: productForm.inStock && Number(productForm.stock) > 0,
          isPublished: productForm.status === 'published',
          status: productForm.status,
          tags: splitCsv(productForm.tagsText),
          specifications: parseSpecsText(productForm.specsText),
          featured: productForm.featured,
          bestSeller: productForm.bestSeller,
          newArrival: productForm.newArrival,
          images: productForm.images,
          videos: productForm.videos,
          modelUrl: productForm.modelUrl.trim(),
          modelFormat: productForm.modelFormat,
          proceduralType: productForm.proceduralType,
          sizes: splitCsv(productForm.sizesText),
          colors: splitCsv(productForm.colorsText),
          materials: splitCsv(productForm.materialsText),
          dimensions: productForm.dimensions,
          weightGrams: Number(productForm.weightGrams) || 0,
          leadTimeDays: productForm.leadTimeDays,
        },
        productForm.id || undefined,
      );
      await refreshAll();
      setProductModalOpen(false);
      setNotice({ type: 'ok', text: productForm.id ? 'Product updated.' : 'Product created.' });
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Could not save product.' });
    } finally {
      setSavingProduct(false);
    }
  };

  const handleDuplicateProduct = async (prod: ProductRecord) => {
    try {
      await duplicateProduct(prod);
      await refreshAll();
      setNotice({ type: 'ok', text: `Duplicated "${prod.name}" as a draft.` });
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Could not duplicate product.' });
    }
  };

  const handleTogglePublish = async (prod: ProductRecord) => {
    if (prod.isStarterPreview) {
      setNotice({ type: 'err', text: 'Seed the catalog into Supabase first to edit publish status.' });
      return;
    }
    const nextPub = prod.status !== 'published' || prod.isPublished === false;
    try {
      await toggleProductPublished(prod.id, nextPub);
      await refreshAll();
      setNotice({ type: 'ok', text: `${prod.name} ${nextPub ? 'published live' : 'moved to draft'}.` });
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Could not update visibility.' });
    }
  };

  const handleDeleteProduct = async (prod: ProductRecord) => {
    if (prod.isStarterPreview) {
      setNotice({ type: 'err', text: 'Seed the catalog first to delete database products.' });
      return;
    }
    setConfirmState({
      title: 'Delete Product',
      message: `Permanently delete "${prod.name}"? This cannot be undone.`,
      onConfirm: async () => {
        try {
          await deleteProduct(prod.id);
          await refreshAll();
          setNotice({ type: 'ok', text: `Deleted ${prod.name}.` });
        } catch (err) {
          setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Unable to delete product.' });
        }
      },
    });
  };

  // --------------------------------------------------------------------------
  // Category Handlers
  // --------------------------------------------------------------------------
  const openCategoryModal = (cat?: CategoryRecord) => {
    if (cat) {
      setCategoryForm({
        id: cat.id,
        name: cat.name,
        description: cat.description,
        sortOrder: cat.sortOrder,
        isActive: cat.isActive,
        imageUrls: cat.imageUrl ? [cat.imageUrl] : [],
      });
    } else {
      setCategoryForm({
        ...EMPTY_CATEGORY_FORM,
        sortOrder: allCategories.length + 1,
      });
    }
    setCategoryModalOpen(true);
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (categoryForm.name.trim().length < 2) return;
    setSavingCat(true);
    try {
      const payload = {
        name: categoryForm.name,
        description: categoryForm.description || 'Curated 3D printed collection.',
        imageUrl: categoryForm.imageUrls[0] || '',
        sortOrder: Number(categoryForm.sortOrder) || allCategories.length + 1,
        isActive: categoryForm.isActive,
      };
      if (categoryForm.id) {
        await updateCategory(categoryForm.id, payload);
        setNotice({ type: 'ok', text: 'Category updated.' });
      } else {
        await createCategory(payload);
        setNotice({ type: 'ok', text: 'Category created.' });
      }
      await refreshAll();
      setCategoryModalOpen(false);
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Failed to save category.' });
    } finally {
      setSavingCat(false);
    }
  };

  const handleToggleCategory = async (cat: CategoryRecord) => {
    try {
      await updateCategory(cat.id, { isActive: !cat.isActive });
      await refreshAll();
    } catch {
      setNotice({ type: 'err', text: 'Seed the catalog before editing starter categories.' });
    }
  };

  const handleDeleteCategory = async (cat: CategoryRecord) => {
    const linked = allProducts.filter((p) => p.categoryId === cat.id).length;
    if (linked > 0) {
      setNotice({ type: 'err', text: `Cannot delete "${cat.name}" while ${linked} product(s) belong to it.` });
      return;
    }
    setConfirmState({
      title: 'Delete Category',
      message: `Delete category "${cat.name}"?`,
      onConfirm: async () => {
        try {
          await deleteCategory(cat.id);
          await refreshAll();
          setNotice({ type: 'ok', text: 'Category removed.' });
        } catch (err) {
          setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Unable to remove category.' });
        }
      },
    });
  };

  // --------------------------------------------------------------------------
  // Printer Handlers
  // --------------------------------------------------------------------------
  const openPrinterModal = (p?: PrinterRecord) => {
    if (p) {
      setPrinterForm({
        id: p.id,
        name: p.name,
        model: p.model,
        serialNumber: p.serialNumber || '',
        buildVolume: p.buildVolume || '',
        status: p.status,
        imageUrls: p.imageUrl ? [p.imageUrl] : [],
        lastServiceDate: p.lastServiceDate || '',
        notes: p.notes || '',
      });
    } else {
      setPrinterForm(EMPTY_PRINTER_FORM);
    }
    setPrinterModalOpen(true);
  };

  const handleSavePrinter = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPrinter(true);
    try {
      await savePrinter(
        {
          name: printerForm.name,
          model: printerForm.model,
          serialNumber: printerForm.serialNumber,
          buildVolume: printerForm.buildVolume,
          status: printerForm.status,
          imageUrl: printerForm.imageUrls[0] || '',
          lastServiceDate: printerForm.lastServiceDate,
          notes: printerForm.notes,
        },
        printerForm.id || undefined,
      );
      await loadAdminRecords();
      setPrinterModalOpen(false);
      setNotice({ type: 'ok', text: printerForm.id ? 'Printer updated.' : 'Printer added to studio fleet.' });
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Could not save printer.' });
    } finally {
      setSavingPrinter(false);
    }
  };

  const handleDeletePrinter = async (p: PrinterRecord) => {
    setConfirmState({
      title: 'Remove Printer',
      message: `Remove printer "${p.name}" from your studio fleet?`,
      onConfirm: async () => {
        try {
          await deletePrinter(p.id);
          await loadAdminRecords();
          setNotice({ type: 'ok', text: 'Printer removed.' });
        } catch (err) {
          setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Could not remove printer.' });
        }
      },
    });
  };

  // --------------------------------------------------------------------------
  // Atomic Inventory Adjustment Handler
  // --------------------------------------------------------------------------
  const openAdjustModal = (prod: ProductRecord) => {
    setAdjustTarget(prod);
    setAdjustDelta(5);
    setAdjustType('restock');
    setAdjustReason('');
  };

  const handleSaveStockAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustTarget || !adjustReason.trim()) return;
    setSavingAdjust(true);
    try {
      const signedDelta = adjustType === 'damage_loss' ? -Math.abs(adjustDelta) : Math.trunc(adjustDelta);
      const res = await adjustProductInventory({
        productId: adjustTarget.id,
        delta: signedDelta,
        reason: adjustReason.trim(),
        movementType: adjustType,
      });
      await refreshAll();
      setAdjustTarget(null);
      setNotice({
        type: 'ok',
        text: `Updated ${adjustTarget.name} stock: ${res.previousAvailable} → ${res.newAvailable}.`,
      });
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Stock adjustment failed.' });
    } finally {
      setSavingAdjust(false);
    }
  };

  // --------------------------------------------------------------------------
  // Order Handlers
  // --------------------------------------------------------------------------
  const openOrderDetails = async (order: OrderRecord) => {
    setSelectedOrder(order);
    setOrderStatusDraft(order.status);
    setOrderInternalNotes(order.internalNotes || '');
    setLoadingOrderItems(true);
    try {
      const items = await fetchOrderItems(order.id);
      setSelectedOrderItems(items);
    } catch {
      setSelectedOrderItems([]);
    } finally {
      setLoadingOrderItems(false);
    }
  };

  const handleSaveOrderUpdate = async () => {
    if (!selectedOrder) return;
    setSavingOrderUpdate(true);
    try {
      await updateOrderStatus(selectedOrder.id, orderStatusDraft, orderInternalNotes);
      await refreshAll();
      setSelectedOrder({ ...selectedOrder, status: orderStatusDraft, internalNotes: orderInternalNotes });
      setNotice({ type: 'ok', text: `Order ${selectedOrder.orderNumber} updated to ${orderStatusDraft}.` });
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Failed to update order.' });
    } finally {
      setSavingOrderUpdate(false);
    }
  };

  const handleQuickOrderStatus = async (orderId: string, newStatus: OrderStatus) => {
    try {
      await updateOrderStatus(orderId, newStatus);
      await refreshAll();
      if (selectedOrder?.id === orderId) {
        setSelectedOrder({ ...selectedOrder, status: newStatus });
        setOrderStatusDraft(newStatus);
      }
      setNotice({ type: 'ok', text: `Order status changed to ${newStatus}.` });
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Unable to update status.' });
    }
  };

  const handleRetryOrderEmail = async (orderNumber: string) => {
    setRetryingEmailOrderNumber(orderNumber);
    setNotice(null);
    try {
      const res = await retryOrderEmail(orderNumber);
      await loadAdminRecords();
      if (selectedOrder?.orderNumber === orderNumber) {
        setSelectedOrder((prev) =>
          prev
            ? {
                ...prev,
                emailStatus: res.status,
                emailError: res.emailSent ? '' : res.error || prev.emailError,
              }
            : null,
        );
      }
      if (res.emailSent) {
        setNotice({ type: 'ok', text: `Order email for ${orderNumber} delivered to ${AUTHORIZED_ADMIN_EMAIL}.` });
      } else {
        setNotice({
          type: 'err',
          text: res.error || `Order email retry for ${orderNumber} did not complete (${res.status}).`,
        });
      }
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not retry order email.',
      });
    } finally {
      setRetryingEmailOrderNumber(null);
    }
  };

  const handleDeleteOrder = async (order: OrderRecord) => {
    setConfirmState({
      title: 'Delete Order',
      message: `Delete order ${order.orderNumber} for ${order.customerName}?`,
      onConfirm: async () => {
        try {
          await deleteOrderRecord(order.id);
          await loadAdminRecords();
          if (selectedOrder?.id === order.id) setSelectedOrder(null);
          setNotice({ type: 'ok', text: 'Order deleted.' });
        } catch {
          setNotice({ type: 'err', text: 'Could not delete order.' });
        }
      },
    });
  };

  const handleDeleteMedia = async (item: ProductMediaRecord) => {
    setConfirmState({
      title: 'Delete Media File',
      message: `Delete "${item.fileName || item.objectPath}" from Supabase Storage?`,
      onConfirm: async () => {
        try {
          await deleteMediaItem(item);
          await loadAdminRecords();
          setNotice({ type: 'ok', text: 'Media item removed.' });
        } catch (err) {
          setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Could not delete media item.' });
        }
      },
    });
  };

  const handleCopyUrl = async (id: string, url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 1500);
    } catch {
      setNotice({ type: 'err', text: 'Could not copy link.' });
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      await saveSiteConfig(settingsForm);
      await onRefreshStoreData();
      setNotice({ type: 'ok', text: 'Storefront settings saved.' });
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Could not save settings.' });
    } finally {
      setSavingSettings(false);
    }
  };

  // --------------------------------------------------------------------------
  // Authentication & Strict Single-Admin Gate
  // --------------------------------------------------------------------------
  if (!authReady || checkingRole) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <Loader2 className="h-7 w-7 animate-spin text-[#d4af37]" />
      </div>
    );
  }

  if (!user) {
    return (
      <section className="mx-auto max-w-md px-6 py-20">
        <div className="rounded-xl border border-white/10 bg-[#101017] p-8 text-center">
          <p className="text-xs font-medium tracking-[0.18em] text-[#d4af37]">Restricted Studio Console</p>
          <h1 className="mt-2 font-display text-2xl font-semibold text-white">Admin Sign In</h1>
          <p className="mt-3 text-xs leading-relaxed text-zinc-400">
            {isSupabaseConfigured
              ? `Sign in with the authorized Google account (${AUTHORIZED_ADMIN_EMAIL}) to manage products, live inventory, media, printers, and customer orders.`
              : 'Connect your Supabase project (VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY) to enable Google OAuth admin sign-in.'}
          </p>

          {authError && (
            <p className="mt-4 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
              {authError}
            </p>
          )}

          <button
            type="button"
            disabled={authSubmitting || !isSupabaseConfigured}
            onClick={handleGoogleSignIn}
            className="mt-6 inline-flex w-full items-center justify-center gap-2.5 rounded-lg bg-[#d4af37] px-5 py-3 text-sm font-semibold text-[#0b0b10] transition-colors hover:bg-[#f0d27a] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {authSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <ExternalLink className="h-4 w-4" />}
            <span>Sign in with Google</span>
          </button>

          <button
            type="button"
            onClick={onNavigateHome}
            className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-lg border border-white/12 px-5 py-2.5 text-xs text-zinc-300 hover:border-white/25 hover:text-white"
          >
            <Home className="h-3.5 w-3.5" />
            <span>Back to Storefront</span>
          </button>
        </div>
      </section>
    );
  }

  if (!isAdminVerified) {
    return (
      <section className="mx-auto max-w-md px-6 py-24 text-center">
        <div className="rounded-xl border border-rose-500/30 bg-[#101017] p-8">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-rose-500/15 text-rose-300">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <h1 className="mt-4 font-display text-2xl font-semibold text-white">Access Denied</h1>
          <p className="mt-3 text-sm leading-relaxed text-zinc-400">
            Signed in as <span className="text-zinc-200">{user.email}</span>. Only{' '}
            <span className="text-[#f0d27a]">{AUTHORIZED_ADMIN_EMAIL}</span> is authorized to access the Amigos 3D
            Printing World admin dashboard.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => handleSignOutAndReturn(false)}
              className="inline-flex items-center gap-2 rounded-lg bg-[#d4af37] px-5 py-2.5 text-sm font-semibold text-[#0b0b10] hover:bg-[#f0d27a]"
            >
              <LogOut className="h-4 w-4" />
              <span>Sign Out</span>
            </button>
            <button
              type="button"
              onClick={() => handleSignOutAndReturn(true)}
              className="inline-flex items-center gap-2 rounded-lg border border-white/15 px-5 py-2.5 text-sm text-zinc-200 hover:border-white/30"
            >
              <Home className="h-4 w-4" />
              <span>Return Home</span>
            </button>
          </div>
        </div>
      </section>
    );
  }

  const navItems: { key: AdminTab; label: string; icon: typeof LayoutDashboard; count?: number }[] = [
    { key: 'overview', label: 'Overview', icon: LayoutDashboard },
    { key: 'products', label: 'Products', icon: Package, count: allProducts.length },
    { key: 'categories', label: 'Categories', icon: Layers, count: allCategories.length },
    { key: 'printers', label: 'Printers', icon: Printer, count: printers.length },
    { key: 'inventory', label: 'Inventory', icon: Boxes, count: kpis.lowStockProducts.length + kpis.outOfStockProducts.length },
    { key: 'media', label: 'Media Library', icon: ImageIcon, count: mediaItems.length },
    { key: 'orders', label: 'Orders', icon: ShoppingCart, count: orders.length },
    { key: 'inquiries', label: 'Inquiries', icon: MessageSquare, count: inquiries.length },
    { key: 'settings', label: 'Settings', icon: Settings },
  ];

  // --------------------------------------------------------------------------
  // Verified 9-Section Dashboard Shell
  // --------------------------------------------------------------------------
  return (
    <div className="mx-auto max-w-[1440px] px-4 py-8 md:px-8">
      <div className="flex flex-col gap-6 lg:flex-row">
        {/* Sidebar Navigation */}
        <aside className="lg:w-60 lg:shrink-0">
          <div className="rounded-xl border border-white/10 bg-[#101017] p-4 lg:sticky lg:top-24">
            <div className="flex items-center justify-between border-b border-white/10 pb-4">
              <div>
                <p className="text-[11px] font-medium tracking-[0.16em] text-[#d4af37]">Studio Console</p>
                <p className="mt-0.5 truncate text-xs text-zinc-400">{user.email}</p>
              </div>
              <button
                type="button"
                onClick={() => setMobileNavOpen((v) => !v)}
                className="rounded-lg border border-white/12 p-2 text-zinc-300 lg:hidden"
                aria-label="Toggle admin menu"
              >
                <Menu className="h-4 w-4" />
              </button>
            </div>

            <nav className={`mt-4 space-y-1 ${mobileNavOpen ? 'block' : 'hidden lg:block'}`}>
              {navItems.map(({ key, label, icon: Icon, count }) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    setTab(key);
                    setMobileNavOpen(false);
                  }}
                  className={`flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-left text-xs font-medium transition-colors ${
                    tab === key
                      ? 'bg-[#d4af37] text-[#0b0b10]'
                      : 'text-zinc-300 hover:bg-white/5 hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{label}</span>
                  </span>
                  {count !== undefined && count > 0 && (
                    <span
                      className={`font-mono text-[11px] tabular-nums ${
                        tab === key ? 'text-[#0b0b10]/80' : 'text-zinc-500'
                      }`}
                    >
                      {count}
                    </span>
                  )}
                </button>
              ))}

              <div className="border-t border-white/10 pt-3">
                <button
                  type="button"
                  onClick={() => handleSignOutAndReturn(false)}
                  className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-xs text-zinc-400 hover:bg-white/5 hover:text-rose-300"
                >
                  <LogOut className="h-4 w-4" />
                  <span>Sign Out</span>
                </button>
              </div>
            </nav>
          </div>
        </aside>

        {/* Main Workspace */}
        <div className="min-w-0 flex-1 space-y-6">
          {/* Header */}
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-5">
            <div>
              <h1 className="font-display text-2xl font-semibold text-white md:text-3xl">
                {navItems.find((n) => n.key === tab)?.label}
              </h1>
              <p className="mt-1 text-xs text-zinc-400">
                Amigos 3D Printing World · Yemmiganur, Andhra Pradesh
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {!dbHasProducts && (
                <button
                  type="button"
                  disabled={seeding}
                  onClick={handleSeedCatalog}
                  className="inline-flex items-center gap-2 rounded-lg border border-[#d4af37]/60 bg-[#d4af37]/15 px-3.5 py-2 text-xs font-semibold text-[#f0d27a] hover:bg-[#d4af37]/25 disabled:opacity-50"
                >
                  {seeding ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Database className="h-3.5 w-3.5" />}
                  <span>Seed Starter Catalog</span>
                </button>
              )}
              <button
                type="button"
                onClick={refreshAll}
                className="rounded-lg border border-white/12 px-3.5 py-2 text-xs text-zinc-300 hover:border-white/25 hover:text-white"
              >
                {loadingAdminData ? 'Syncing…' : 'Refresh'}
              </button>
            </div>
          </div>

          {notice && (
            <div
              className={`flex items-center justify-between rounded-lg border px-4 py-3 text-xs ${
                notice.type === 'ok'
                  ? 'border-[#d4af37]/40 bg-[#d4af37]/10 text-[#f4df9a]'
                  : 'border-rose-500/40 bg-rose-500/10 text-rose-200'
              }`}
            >
              <span>{notice.text}</span>
              <button type="button" onClick={() => setNotice(null)} aria-label="Dismiss notice">
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {/* 1. OVERVIEW */}
          {tab === 'overview' && (
            <div className="space-y-6">
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <div className="rounded-xl border border-white/10 bg-[#101017] p-5">
                  <p className="text-xs text-zinc-500">Total Products</p>
                  <p className="mt-2 font-mono text-2xl font-semibold text-white tabular-nums">{kpis.totalProducts}</p>
                  <p className="mt-1 text-[11px] text-zinc-400">{kpis.activeProducts} published live</p>
                </div>
                <div className="rounded-xl border border-white/10 bg-[#101017] p-5">
                  <p className="text-xs text-zinc-500">Inventory Units</p>
                  <p className="mt-2 font-mono text-2xl font-semibold text-[#f0d27a] tabular-nums">{kpis.totalUnits}</p>
                  <p className="mt-1 text-[11px] text-amber-300">
                    {kpis.lowStockProducts.length} low · {kpis.outOfStockProducts.length} out of stock
                  </p>
                </div>
                <div className="rounded-xl border border-white/10 bg-[#101017] p-5">
                  <p className="text-xs text-zinc-500">Total Orders</p>
                  <p className="mt-2 font-mono text-2xl font-semibold text-white tabular-nums">{kpis.totalOrders}</p>
                  <p className="mt-1 text-[11px] text-[#c4b5fd]">{kpis.pendingOrders} active / pending</p>
                </div>
                <div className="rounded-xl border border-white/10 bg-[#101017] p-5">
                  <p className="text-xs text-zinc-500">Order Revenue</p>
                  <p className="mt-2 font-mono text-2xl font-semibold text-emerald-300 tabular-nums">
                    {formatCurrency(kpis.revenue, config.currencySymbol)}
                  </p>
                  <p className="mt-1 text-[11px] text-zinc-400">{kpis.printerCount} studio printers tracked</p>
                </div>
              </div>

              <div className="rounded-xl border border-white/10 bg-[#0d0d14] p-5">
                <div className="flex items-start gap-3">
                  <Mail className="mt-0.5 h-5 w-5 text-[#a78bfa]" />
                  <div>
                    <h2 className="text-sm font-semibold text-white">Order Email Notifications</h2>
                    <p className="mt-1 text-xs leading-relaxed text-zinc-400">
                      {emailConfigured === true ? (
                        emailSenderConfigured === false ? (
                          <>
                            Resend API key is configured, but sender is still using sandbox{' '}
                            <span className="font-mono text-amber-300">onboarding@resend.dev</span>. Verify your custom
                            domain in Resend and set <span className="font-mono text-zinc-200">RESEND_FROM_EMAIL</span>{' '}
                            to ensure reliable delivery to {AUTHORIZED_ADMIN_EMAIL} and customers.
                          </>
                        ) : (
                          `Automatic order alerts are active and routed to ${AUTHORIZED_ADMIN_EMAIL}.`
                        )
                      ) : (
                        `Configure RESEND_API_KEY and a verified RESEND_FROM_EMAIL in server/Vercel environment variables to automatically email every order to ${AUTHORIZED_ADMIN_EMAIL}.`
                      )}
                    </p>
                  </div>
                </div>
              </div>

              <div className="grid gap-6 xl:grid-cols-12">
                <div className="overflow-hidden rounded-xl border border-white/10 bg-[#101017] xl:col-span-7">
                  <div className="flex items-center justify-between border-b border-white/10 px-5 py-3.5">
                    <h2 className="text-sm font-semibold text-white">Recent Orders</h2>
                    <button
                      type="button"
                      onClick={() => setTab('orders')}
                      className="text-xs text-[#f0d27a] hover:underline"
                    >
                      View all →
                    </button>
                  </div>
                  {orders.length === 0 ? (
                    <p className="py-10 text-center text-xs text-zinc-500">No orders received yet.</p>
                  ) : (
                    <ul className="divide-y divide-white/10">
                      {orders.slice(0, 6).map((o) => (
                        <li key={o.id} className="flex items-center justify-between gap-3 px-5 py-3 text-xs">
                          <div className="min-w-0">
                            <p className="font-mono text-[#f0d27a]">{o.orderNumber}</p>
                            <p className="truncate text-zinc-300">
                              {o.customerName} · {o.city}
                            </p>
                          </div>
                          <span className="shrink-0 rounded-md border border-white/12 bg-white/5 px-2 py-1 text-[11px] text-zinc-200">
                            {o.status}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="overflow-hidden rounded-xl border border-white/10 bg-[#101017] xl:col-span-5">
                  <div className="flex items-center justify-between border-b border-white/10 px-5 py-3.5">
                    <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
                      <AlertTriangle className="h-4 w-4 text-amber-300" />
                      <span>Stock Alerts</span>
                    </h2>
                    <button
                      type="button"
                      onClick={() => setTab('inventory')}
                      className="text-xs text-[#f0d27a] hover:underline"
                    >
                      Manage →
                    </button>
                  </div>
                  {kpis.outOfStockProducts.length === 0 && kpis.lowStockProducts.length === 0 ? (
                    <p className="py-10 text-center text-xs text-zinc-500">All products are comfortably stocked.</p>
                  ) : (
                    <ul className="divide-y divide-white/10">
                      {[...kpis.outOfStockProducts, ...kpis.lowStockProducts].slice(0, 6).map((p) => {
                        const inv = inventoryByProduct.get(p.id);
                        const avail = inv ? inv.availableQuantity : p.stock;
                        return (
                          <li key={p.id} className="flex items-center justify-between gap-3 px-5 py-3 text-xs">
                            <span className="truncate text-zinc-200">{p.name}</span>
                            <button
                              type="button"
                              onClick={() => openAdjustModal(p)}
                              className={`shrink-0 rounded border px-2 py-0.5 font-mono ${
                                avail <= 0
                                  ? 'border-rose-500/40 bg-rose-500/10 text-rose-300'
                                  : 'border-amber-500/40 bg-amber-500/10 text-amber-300'
                              }`}
                            >
                              {avail <= 0 ? 'Out' : `${avail} left`}
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* 2. PRODUCTS */}
          {tab === 'products' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2.5">
                  <div className="relative w-64">
                    <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                    <input
                      type="search"
                      value={productSearch}
                      onChange={(e) => setProductSearch(e.target.value)}
                      placeholder="Search name, SKU, category…"
                      className="w-full rounded-lg border border-white/12 bg-[#101018] py-2 pr-3 pl-9 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-[#d4af37]/60 focus:outline-none"
                    />
                  </div>
                  <select
                    value={productCategoryFilter}
                    onChange={(e) => setProductCategoryFilter(e.target.value)}
                    className="rounded-lg border border-white/12 bg-[#101018] px-3 py-2 text-xs text-zinc-200"
                  >
                    <option value="all">All Categories</option>
                    {allCategories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                  <select
                    value={productStatusFilter}
                    onChange={(e) => setProductStatusFilter(e.target.value as 'all' | ProductPublishStatus)}
                    className="rounded-lg border border-white/12 bg-[#101018] px-3 py-2 text-xs text-zinc-200"
                  >
                    <option value="all">All Statuses</option>
                    <option value="published">Published</option>
                    <option value="draft">Draft</option>
                    <option value="archived">Archived</option>
                  </select>
                </div>

                <button
                  type="button"
                  onClick={openNewProductModal}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#d4af37] px-4 py-2 text-xs font-semibold text-[#0b0b10] hover:bg-[#f0d27a]"
                >
                  <Plus className="h-4 w-4" />
                  <span>Add Product</span>
                </button>
              </div>

              <div className="overflow-x-auto rounded-xl border border-white/10 bg-[#101017]">
                <table className="w-full min-w-[820px] text-left text-xs">
                  <thead className="border-b border-white/10 bg-[#0b0b12] text-zinc-400">
                    <tr>
                      <th className="px-4 py-3 font-medium">Product</th>
                      <th className="px-4 py-3 font-medium">Category</th>
                      <th className="px-4 py-3 font-medium">Price</th>
                      <th className="px-4 py-3 font-medium">Stock</th>
                      <th className="px-4 py-3 font-medium">Media</th>
                      <th className="px-4 py-3 font-medium">Status</th>
                      <th className="px-4 py-3 font-medium text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/10">
                    {filteredProducts.map((prod) => {
                      const inv = inventoryByProduct.get(prod.id);
                      const avail = inv ? inv.availableQuantity : prod.stock;
                      const stLabel = computeStockStatus(avail, prod.lowStockThreshold ?? 5);
                      const isPub = prod.status === 'published' && prod.isPublished !== false;
                      return (
                        <tr key={prod.id} className="hover:bg-white/[0.02]">
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-3">
                              {prod.images[0] ? (
                                <img
                                  src={prod.images[0]}
                                  alt={prod.name}
                                  referrerPolicy="no-referrer"
                                  className="h-10 w-10 rounded-md border border-white/10 object-cover"
                                />
                              ) : (
                                <div className="flex h-10 w-10 items-center justify-center rounded-md border border-white/10 bg-[#161622] text-zinc-500">
                                  <Package className="h-4 w-4" />
                                </div>
                              )}
                              <div>
                                <p className="font-medium text-zinc-100">{prod.name}</p>
                                <p className="font-mono text-[11px] text-zinc-500">{prod.sku || 'No SKU'}</p>
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3 text-zinc-400">{prod.categoryName}</td>
                          <td className="px-4 py-3 font-mono tabular-nums">
                            {prod.price > 1 ? (
                              <div>
                                <span className="text-[#f0d27a]">
                                  {formatCurrency(prod.price, config.currencySymbol)}
                                </span>
                                {(prod.compareAtPrice || 0) > prod.price && (
                                  <span className="ml-1.5 text-[10px] text-zinc-500 line-through">
                                    {formatCurrency(prod.compareAtPrice || 0, config.currencySymbol)}
                                  </span>
                                )}
                              </div>
                            ) : (
                              <span className="text-zinc-500">Unpriced</span>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <span className={`inline-flex rounded border px-2 py-0.5 font-mono text-[11px] ${stockBadgeClass(stLabel)}`}>
                              {avail} · {stLabel}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-zinc-400">
                            {prod.images.length} img · {(prod.videos || []).length} vid
                          </td>
                          <td className="px-4 py-3">
                            <button
                              type="button"
                              onClick={() => handleTogglePublish(prod)}
                              className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] ${
                                isPub
                                  ? 'border-[#d4af37]/40 bg-[#d4af37]/10 text-[#f0d27a]'
                                  : 'border-white/15 bg-white/5 text-zinc-400'
                              }`}
                            >
                              {isPub ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
                              <span>{isPub ? 'Published' : prod.status || 'Draft'}</span>
                            </button>
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => openEditProductModal(prod)}
                              title="Edit"
                              className="mr-2.5 text-zinc-400 hover:text-[#f0d27a]"
                            >
                              <Edit3 className="inline h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDuplicateProduct(prod)}
                              title="Duplicate"
                              className="mr-2.5 text-zinc-400 hover:text-[#c4b5fd]"
                            >
                              <Copy className="inline h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteProduct(prod)}
                              title="Delete"
                              className="text-zinc-500 hover:text-rose-400"
                            >
                              <Trash2 className="inline h-4 w-4" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 3. CATEGORIES */}
          {tab === 'categories' && (
            <div className="space-y-5">
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => openCategoryModal()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#d4af37] px-4 py-2 text-xs font-semibold text-[#0b0b10] hover:bg-[#f0d27a]"
                >
                  <Plus className="h-4 w-4" />
                  <span>Add Category</span>
                </button>
              </div>
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {allCategories.map((cat) => {
                  const count = allProducts.filter((p) => p.categoryId === cat.id).length;
                  return (
                    <div
                      key={cat.id}
                      className="flex flex-col overflow-hidden rounded-xl border border-white/10 bg-[#101017]"
                    >
                      {cat.imageUrl ? (
                        <img
                          src={cat.imageUrl}
                          alt={cat.name}
                          referrerPolicy="no-referrer"
                          className="aspect-[16/9] w-full object-cover"
                        />
                      ) : (
                        <div className="flex aspect-[16/9] items-center justify-center bg-[#151520] text-zinc-600">
                          <Layers className="h-7 w-7" />
                        </div>
                      )}
                      <div className="flex flex-1 flex-col p-4">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <h3 className="text-sm font-semibold text-white">{cat.name}</h3>
                            <p className="mt-0.5 text-[11px] text-zinc-500">
                              Order #{cat.sortOrder} · {count} products
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleToggleCategory(cat)}
                            className={`text-[11px] font-medium ${
                              cat.isActive ? 'text-emerald-400' : 'text-zinc-500'
                            }`}
                          >
                            {cat.isActive ? 'Visible' : 'Hidden'}
                          </button>
                        </div>
                        <p className="mt-2 line-clamp-2 text-xs text-zinc-400">{cat.description}</p>
                        <div className="mt-auto flex items-center justify-end gap-3 pt-4">
                          <button
                            type="button"
                            onClick={() => openCategoryModal(cat)}
                            className="text-xs text-zinc-300 hover:text-[#f0d27a]"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteCategory(cat)}
                            className="text-xs text-zinc-500 hover:text-rose-400"
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* 4. 3D PRINTER INVENTORY */}
          {tab === 'printers' && (
            <div className="space-y-5">
              <div className="flex items-center justify-between gap-3">
                <p className="text-xs text-zinc-400">
                  Track your studio FDM &amp; resin printers, build volumes, maintenance dates, and photos.
                </p>
                <button
                  type="button"
                  onClick={() => openPrinterModal()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#d4af37] px-4 py-2 text-xs font-semibold text-[#0b0b10] hover:bg-[#f0d27a]"
                >
                  <Plus className="h-4 w-4" />
                  <span>Add Printer</span>
                </button>
              </div>

              {printers.length === 0 ? (
                <div className="rounded-xl border border-dashed border-white/15 bg-[#101017] py-16 text-center">
                  <Printer className="mx-auto h-8 w-8 text-zinc-600" />
                  <p className="mt-3 text-sm text-zinc-300">No 3D printers registered yet.</p>
                  <p className="mt-1 text-xs text-zinc-500">
                    Add your first machine with a photo and build volume specs.
                  </p>
                </div>
              ) : (
                <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
                  {printers.map((p) => (
                    <div key={p.id} className="overflow-hidden rounded-xl border border-white/10 bg-[#101017]">
                      {p.imageUrl ? (
                        <img
                          src={p.imageUrl}
                          alt={p.name}
                          referrerPolicy="no-referrer"
                          className="aspect-[16/10] w-full object-cover"
                        />
                      ) : (
                        <div className="flex aspect-[16/10] items-center justify-center bg-[#151520] text-zinc-600">
                          <Printer className="h-8 w-8" />
                        </div>
                      )}
                      <div className="p-4">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="text-sm font-semibold text-white">{p.name}</h3>
                          <span
                            className={`rounded border px-2 py-0.5 text-[11px] ${
                              p.status === 'Active' || p.status === 'Printing'
                                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                                : p.status === 'Maintenance'
                                  ? 'border-amber-500/30 bg-amber-500/10 text-amber-300'
                                  : 'border-rose-500/30 bg-rose-500/10 text-rose-300'
                            }`}
                          >
                            {p.status}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-zinc-400">{p.model}</p>
                        {p.buildVolume && (
                          <p className="mt-1 font-mono text-[11px] text-zinc-500">Build: {p.buildVolume}</p>
                        )}
                        {p.serialNumber && (
                          <p className="mt-0.5 font-mono text-[11px] text-zinc-500">S/N: {p.serialNumber}</p>
                        )}
                        {p.notes && <p className="mt-2 text-xs text-zinc-400">{p.notes}</p>}
                        <div className="mt-4 flex justify-end gap-3 border-t border-white/10 pt-3">
                          <button
                            type="button"
                            onClick={() => openPrinterModal(p)}
                            className="text-xs text-[#f0d27a] hover:underline"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeletePrinter(p)}
                            className="text-xs text-zinc-500 hover:text-rose-400"
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 5. LIVE INVENTORY & MOVEMENT AUDIT */}
          {tab === 'inventory' && (
            <div className="space-y-6">
              <div className="overflow-x-auto rounded-xl border border-white/10 bg-[#101017]">
                <table className="w-full min-w-[760px] text-left text-xs">
                  <thead className="border-b border-white/10 bg-[#0b0b12] text-zinc-400">
                    <tr>
                      <th className="px-4 py-3 font-medium">Product</th>
                      <th className="px-4 py-3 font-medium">Available</th>
                      <th className="px-4 py-3 font-medium">Reserved</th>
                      <th className="px-4 py-3 font-medium">Low-Stock Threshold</th>
                      <th className="px-4 py-3 font-medium">Status</th>
                      <th className="px-4 py-3 font-medium text-right">Adjust</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/10">
                    {allProducts.map((prod) => {
                      const inv = inventoryByProduct.get(prod.id);
                      const avail = inv ? inv.availableQuantity : prod.stock;
                      const reserved = inv ? inv.reservedQuantity : (prod.reservedStock ?? 0);
                      const threshold = inv ? inv.minThreshold : (prod.lowStockThreshold ?? 5);
                      const status = computeStockStatus(avail, threshold);
                      return (
                        <tr key={prod.id} className="hover:bg-white/[0.02]">
                          <td className="px-4 py-3 font-medium text-zinc-100">{prod.name}</td>
                          <td className="px-4 py-3 font-mono text-white tabular-nums">{avail}</td>
                          <td className="px-4 py-3 font-mono text-zinc-400 tabular-nums">{reserved}</td>
                          <td className="px-4 py-3 font-mono text-zinc-400 tabular-nums">{threshold}</td>
                          <td className="px-4 py-3">
                            <span className={`inline-flex rounded border px-2 py-0.5 text-[11px] ${stockBadgeClass(status)}`}>
                              {status}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right">
                            <button
                              type="button"
                              onClick={() => openAdjustModal(prod)}
                              className="inline-flex items-center gap-1 rounded-md border border-[#d4af37]/40 bg-[#d4af37]/10 px-3 py-1 text-xs font-medium text-[#f0d27a] hover:bg-[#d4af37]/20"
                            >
                              <ArrowUpDown className="h-3 w-3" />
                              <span>Adjust Stock</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Movement Audit History */}
              <div className="overflow-hidden rounded-xl border border-white/10 bg-[#101017]">
                <div className="border-b border-white/10 px-5 py-3.5">
                  <h2 className="text-sm font-semibold text-white">Inventory Movement History</h2>
                </div>
                {movements.length === 0 ? (
                  <p className="py-10 text-center text-xs text-zinc-500">
                    Stock adjustments and automatic order deductions will appear here.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[680px] text-left text-xs">
                      <thead className="border-b border-white/10 bg-[#0b0b12] text-zinc-400">
                        <tr>
                          <th className="px-4 py-2.5 font-medium">Product</th>
                          <th className="px-4 py-2.5 font-medium">Type</th>
                          <th className="px-4 py-2.5 font-medium">Change</th>
                          <th className="px-4 py-2.5 font-medium">Balance</th>
                          <th className="px-4 py-2.5 font-medium">Reason</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/10">
                        {movements.map((m) => (
                          <tr key={m.id}>
                            <td className="px-4 py-2.5 text-zinc-200">
                              {productNameById.get(m.productId) || m.productId}
                            </td>
                            <td className="px-4 py-2.5 text-zinc-400">{m.movementType.replace(/_/g, ' ')}</td>
                            <td
                              className={`px-4 py-2.5 font-mono tabular-nums ${
                                m.changeAmount >= 0 ? 'text-emerald-400' : 'text-rose-400'
                              }`}
                            >
                              {m.changeAmount >= 0 ? `+${m.changeAmount}` : m.changeAmount}
                            </td>
                            <td className="px-4 py-2.5 font-mono text-zinc-300 tabular-nums">
                              {m.previousAvailable} → {m.newAvailable}
                            </td>
                            <td className="px-4 py-2.5 text-zinc-400">{m.reason}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 6. MEDIA LIBRARY */}
          {tab === 'media' && (
            <div className="space-y-6">
              <div className="rounded-xl border border-white/10 bg-[#101017] p-5">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-sm font-semibold text-white">Upload to Supabase Storage</h2>
                  <select
                    value={uploadBucket}
                    onChange={(e) => setUploadBucket(e.target.value as StorageBucketName)}
                    className="rounded-lg border border-white/12 bg-[#0b0b12] px-3 py-1.5 text-xs text-zinc-200"
                  >
                    {MEDIA_BUCKET_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
                <MediaUploadZone
                  label={`Uploading to ${uploadBucket}`}
                  bucket={uploadBucket}
                  accept={
                    uploadBucket === STORAGE_BUCKETS.productVideos
                      ? 'video/webm,.webm'
                      : 'image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp'
                  }
                  mediaKind={uploadBucket === STORAGE_BUCKETS.productVideos ? 'video' : 'image'}
                  urls={[]}
                  onChange={() => {
                    loadAdminRecords();
                    setNotice({ type: 'ok', text: 'Uploaded to Supabase Storage media library.' });
                  }}
                />
              </div>

              <div className="flex flex-wrap gap-2">
                {(['all', ...MEDIA_BUCKET_OPTIONS.map((b) => b.id)] as (StorageBucketName | 'all')[]).map(
                  (b) => (
                    <button
                      key={b}
                      type="button"
                      onClick={() => setMediaBucketFilter(b)}
                      className={`rounded-md px-3 py-1.5 text-xs transition-colors ${
                        mediaBucketFilter === b
                          ? 'bg-[#d4af37] font-semibold text-[#0b0b10]'
                          : 'border border-white/10 bg-[#101018] text-zinc-400 hover:text-white'
                      }`}
                    >
                      {b === 'all' ? 'All Buckets' : b}
                    </button>
                  ),
                )}
              </div>

              {filteredMedia.length === 0 ? (
                <p className="rounded-xl border border-dashed border-white/15 bg-[#101017] py-14 text-center text-xs text-zinc-500">
                  No media uploaded to this bucket yet.
                </p>
              ) : (
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                  {filteredMedia.map((m) => (
                    <div
                      key={m.id}
                      className="overflow-hidden rounded-xl border border-white/10 bg-[#101017]"
                    >
                      {m.mediaType === 'video' ? (
                        <video
                          src={m.publicUrl}
                          controls
                          preload="metadata"
                          className="aspect-video w-full bg-black object-cover"
                        />
                      ) : (
                        <img
                          src={m.publicUrl}
                          alt={m.fileName || 'Uploaded media'}
                          referrerPolicy="no-referrer"
                          className="aspect-[4/3] w-full object-cover"
                        />
                      )}
                      <div className="p-3 text-xs">
                        <p className="flex items-center gap-1.5 truncate font-medium text-zinc-200">
                          {m.mediaType === 'video' && <Film className="h-3.5 w-3.5 shrink-0 text-[#a78bfa]" />}
                          <span className="truncate">{m.fileName || m.objectPath}</span>
                        </p>
                        <p className="mt-1 text-[11px] text-zinc-500">
                          {m.bucketId} · {formatFileSize(m.fileSize)}
                        </p>
                        <div className="mt-3 flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => handleCopyUrl(m.id, m.publicUrl)}
                            className="inline-flex items-center gap-1 text-[11px] text-[#f0d27a] hover:underline"
                          >
                            {copiedId === m.id ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                            <span>{copiedId === m.id ? 'Copied' : 'Copy URL'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteMedia(m)}
                            className="text-zinc-500 hover:text-rose-400"
                            aria-label="Delete media"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 7. ORDERS */}
          {tab === 'orders' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="relative w-full sm:w-72">
                  <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                  <input
                    type="search"
                    value={orderSearch}
                    onChange={(e) => setOrderSearch(e.target.value)}
                    placeholder="Search order ID, customer, phone…"
                    className="w-full rounded-lg border border-white/12 bg-[#101018] py-2 pr-3 pl-9 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-[#d4af37]/60 focus:outline-none"
                  />
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(['All', ...ORDER_STATUSES] as ('All' | OrderStatus)[]).map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setOrderStatusFilter(s)}
                      className={`rounded-md px-2.5 py-1.5 text-[11px] transition-colors ${
                        orderStatusFilter === s
                          ? 'bg-[#d4af37] font-semibold text-[#0b0b10]'
                          : 'border border-white/10 bg-[#101018] text-zinc-400 hover:text-white'
                      }`}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>

              <div className="overflow-x-auto rounded-xl border border-white/10 bg-[#101017]">
                {filteredOrders.length === 0 ? (
                  <p className="py-14 text-center text-xs text-zinc-400">No orders matching your filter.</p>
                ) : (
                  <table className="w-full min-w-[860px] text-left text-xs">
                    <thead className="border-b border-white/10 bg-[#0b0b12] text-zinc-400">
                      <tr>
                        <th className="px-4 py-3 font-medium">Order ID</th>
                        <th className="px-4 py-3 font-medium">Customer</th>
                        <th className="px-4 py-3 font-medium">Phone</th>
                        <th className="px-4 py-3 font-medium">City</th>
                        <th className="px-4 py-3 font-medium">Total</th>
                        <th className="px-4 py-3 font-medium">Email</th>
                        <th className="px-4 py-3 font-medium">Status</th>
                        <th className="px-4 py-3 font-medium text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/10">
                      {filteredOrders.map((order) => (
                        <tr key={order.id} className="hover:bg-white/[0.02]">
                          <td className="px-4 py-3 font-mono text-[#f0d27a]">{order.orderNumber}</td>
                          <td className="px-4 py-3 text-zinc-100">{order.customerName}</td>
                          <td className="px-4 py-3 font-mono text-zinc-300">{order.mobile}</td>
                          <td className="px-4 py-3 text-zinc-300">{order.city}</td>
                          <td className="px-4 py-3 font-mono text-zinc-100 tabular-nums">
                            {order.totalAmount > 1
                              ? formatCurrency(order.totalAmount, config.currencySymbol)
                              : `${order.itemCount} item(s)`}
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-1.5">
                              <span
                                title={order.emailError || `Email status: ${order.emailStatus}`}
                                className={`inline-block rounded border px-2 py-0.5 text-[10px] font-medium capitalize ${emailStatusBadgeClass(order.emailStatus)}`}
                              >
                                {order.emailStatus}
                              </span>
                              {order.emailStatus !== 'sent' && (
                                <button
                                  type="button"
                                  disabled={retryingEmailOrderNumber === order.orderNumber}
                                  onClick={() => handleRetryOrderEmail(order.orderNumber)}
                                  title="Retry order notification email"
                                  aria-label={`Retry email for ${order.orderNumber}`}
                                  className="rounded border border-white/12 p-1 text-zinc-400 hover:border-[#d4af37]/50 hover:text-[#f0d27a] disabled:opacity-50"
                                >
                                  <RefreshCw
                                    className={`h-3 w-3 ${retryingEmailOrderNumber === order.orderNumber ? 'animate-spin' : ''}`}
                                  />
                                </button>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <select
                              value={order.status}
                              onChange={(e) => handleQuickOrderStatus(order.id, e.target.value as OrderStatus)}
                              aria-label={`Status for ${order.orderNumber}`}
                              className="rounded-md border border-white/15 bg-[#0b0b12] px-2 py-1 text-xs text-zinc-100"
                            >
                              {ORDER_STATUSES.map((st) => (
                                <option key={st} value={st}>
                                  {st}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => openOrderDetails(order)}
                              className="mr-3 font-medium text-[#f0d27a] hover:underline"
                            >
                              Details
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteOrder(order)}
                              className="text-zinc-500 hover:text-rose-400"
                            >
                              <Trash2 className="inline h-4 w-4" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          )}

          {/* 8. INQUIRIES */}
          {tab === 'inquiries' && (
            <div className="space-y-4">
              {inquiries.length === 0 ? (
                <p className="rounded-xl border border-dashed border-white/15 bg-[#101017] py-14 text-center text-xs text-zinc-500">
                  No customer contact inquiries yet.
                </p>
              ) : (
                <div className="grid gap-4 md:grid-cols-2">
                  {inquiries.map((inq) => (
                    <div key={inq.id} className="rounded-xl border border-white/10 bg-[#101017] p-5">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="text-sm font-semibold text-white">{inq.subject || 'General Inquiry'}</p>
                          <p className="mt-0.5 text-xs text-zinc-400">
                            {inq.name} · {inq.email}
                            {inq.phone ? ` · ${inq.phone}` : ''}
                          </p>
                        </div>
                        <select
                          value={inq.status}
                          onChange={async (e) => {
                            const next = e.target.value as 'New' | 'Replied' | 'Closed';
                            await updateInquiryStatus(inq.id, next);
                            setInquiries((prev) =>
                              prev.map((x) => (x.id === inq.id ? { ...x, status: next } : x)),
                            );
                          }}
                          className="rounded border border-white/15 bg-[#0b0b12] px-2 py-1 text-xs text-zinc-200"
                        >
                          <option value="New">New</option>
                          <option value="Replied">Replied</option>
                          <option value="Closed">Closed</option>
                        </select>
                      </div>
                      <p className="mt-3 text-xs leading-relaxed text-zinc-300">{inq.message}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 9. SETTINGS */}
          {tab === 'settings' && (
            <form
              onSubmit={handleSaveSettings}
              className="max-w-3xl space-y-4 rounded-xl border border-white/10 bg-[#101017] p-6"
            >
              <h2 className="font-display text-lg font-semibold text-white">Storefront &amp; Contact Settings</h2>
              <div>
                <label className="block text-xs text-zinc-400">Announcement Banner Text</label>
                <input
                  type="text"
                  maxLength={200}
                  value={settingsForm.announcementText}
                  onChange={(e) => setSettingsForm({ ...settingsForm, announcementText: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-white/12 bg-[#0b0b12] px-3 py-2 text-sm text-zinc-100"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-400">Hero Headline</label>
                <input
                  type="text"
                  maxLength={140}
                  value={settingsForm.heroHeadline}
                  onChange={(e) => setSettingsForm({ ...settingsForm, heroHeadline: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-white/12 bg-[#0b0b12] px-3 py-2 text-sm text-zinc-100"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-400">Hero Subtitle</label>
                <input
                  type="text"
                  maxLength={280}
                  value={settingsForm.heroSubtitle}
                  onChange={(e) => setSettingsForm({ ...settingsForm, heroSubtitle: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-white/12 bg-[#0b0b12] px-3 py-2 text-sm text-zinc-100"
                />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs text-zinc-400">Business Email</label>
                  <input
                    type="email"
                    value={settingsForm.businessEmail}
                    onChange={(e) => setSettingsForm({ ...settingsForm, businessEmail: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-white/12 bg-[#0b0b12] px-3 py-2 text-sm text-zinc-100"
                  />
                </div>
                <div>
                  <label className="block text-xs text-zinc-400">Business Phone</label>
                  <input
                    type="text"
                    value={settingsForm.businessPhone}
                    onChange={(e) => setSettingsForm({ ...settingsForm, businessPhone: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-white/12 bg-[#0b0b12] px-3 py-2 text-sm text-zinc-100"
                  />
                </div>
                <div>
                  <label className="block text-xs text-zinc-400">WhatsApp Number (digits)</label>
                  <input
                    type="text"
                    value={settingsForm.whatsappNumber}
                    onChange={(e) => setSettingsForm({ ...settingsForm, whatsappNumber: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-white/12 bg-[#0b0b12] px-3 py-2 font-mono text-sm text-zinc-100"
                  />
                </div>
                <div>
                  <label className="block text-xs text-zinc-400">Instagram URL</label>
                  <input
                    type="url"
                    value={settingsForm.instagramUrl || ''}
                    onChange={(e) => setSettingsForm({ ...settingsForm, instagramUrl: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-white/12 bg-[#0b0b12] px-3 py-2 text-sm text-zinc-100"
                  />
                </div>
                <div>
                  <label className="block text-xs text-zinc-400">Currency Symbol</label>
                  <input
                    type="text"
                    maxLength={8}
                    value={settingsForm.currencySymbol}
                    onChange={(e) => setSettingsForm({ ...settingsForm, currencySymbol: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-white/12 bg-[#0b0b12] px-3 py-2 text-sm text-zinc-100"
                  />
                </div>
                <div>
                  <label className="block text-xs text-zinc-400">Flat Shipping Fee</label>
                  <input
                    type="number"
                    value={settingsForm.flatShippingFee}
                    onChange={(e) =>
                      setSettingsForm({ ...settingsForm, flatShippingFee: Number(e.target.value) })
                    }
                    className="mt-1 w-full rounded-lg border border-white/12 bg-[#0b0b12] px-3 py-2 font-mono text-sm text-zinc-100"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs text-zinc-400">Studio Address</label>
                <textarea
                  rows={2}
                  value={settingsForm.businessAddress}
                  onChange={(e) => setSettingsForm({ ...settingsForm, businessAddress: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-white/12 bg-[#0b0b12] px-3 py-2 text-sm text-zinc-100"
                />
              </div>
              <button
                type="submit"
                disabled={savingSettings}
                className="rounded-lg bg-[#d4af37] px-6 py-2.5 text-sm font-semibold text-[#0b0b10] hover:bg-[#f0d27a] disabled:opacity-50"
              >
                {savingSettings ? 'Saving…' : 'Save Settings'}
              </button>
            </form>
          )}
        </div>
      </div>

      {/* Product Add/Edit Modal */}
      {productModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <form
            onSubmit={handleSaveProduct}
            className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-xl border border-white/15 bg-[#101017] p-6"
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-4">
              <h2 className="font-display text-xl font-semibold text-white">
                {productForm.id ? 'Edit Product' : 'Add New Product'}
              </h2>
              <button type="button" onClick={() => setProductModalOpen(false)} aria-label="Close">
                <X className="h-5 w-5 text-zinc-400 hover:text-white" />
              </button>
            </div>

            <div className="mt-5 space-y-5">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className="block text-xs text-zinc-400">Product Name *</label>
                  <input
                    type="text"
                    required
                    value={productForm.name}
                    onChange={(e) => setProductForm({ ...productForm, name: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-white/12 bg-[#0b0b12] px-3 py-2 text-sm text-zinc-100"
                  />
                </div>
                <div>
                  <label className="block text-xs text-zinc-400">SKU (Optional)</label>
                  <input
                    type="text"
                    value={productForm.sku}
                    onChange={(e) => setProductForm({ ...productForm, sku: e.target.value })}
                    placeholder="AM3D-GAN-001"
                    className="mt-1 w-full rounded-lg border border-white/12 bg-[#0b0b12] px-3 py-2 font-mono text-sm text-zinc-100"
                  />
                </div>
                <div>
                  <label className="block text-xs text-zinc-400">Category *</label>
                  <select
                    required
                    value={productForm.categoryId}
                    onChange={(e) => setProductForm({ ...productForm, categoryId: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-white/12 bg-[#0b0b12] px-3 py-2 text-sm text-zinc-100"
                  >
                    {allCategories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-zinc-400">Price (₹ INR — set 0/1 to hide)</label>
                  <input
                    type="number"
                    min={0}
                    value={productForm.price}
                    onChange={(e) => setProductForm({ ...productForm, price: Number(e.target.value) })}
                    className="mt-1 w-full rounded-lg border border-white/12 bg-[#0b0b12] px-3 py-2 font-mono text-sm text-zinc-100"
                  />
                </div>
                <div>
                  <label className="block text-xs text-zinc-400">Compare-at / MRP (₹)</label>
                  <input
                    type="number"
                    min={0}
                    value={productForm.compareAtPrice}
                    onChange={(e) =>
                      setProductForm({ ...productForm, compareAtPrice: Number(e.target.value) })
                    }
                    className="mt-1 w-full rounded-lg border border-white/12 bg-[#0b0b12] px-3 py-2 font-mono text-sm text-zinc-100"
                  />
                </div>
                <div>
                  <label className="block text-xs text-zinc-400">Available Stock</label>
                  <input
                    type="number"
                    min={0}
                    value={productForm.stock}
                    onChange={(e) => setProductForm({ ...productForm, stock: Number(e.target.value) })}
                    className="mt-1 w-full rounded-lg border border-white/12 bg-[#0b0b12] px-3 py-2 font-mono text-sm text-zinc-100"
                  />
                </div>
                <div>
                  <label className="block text-xs text-zinc-400">Low-Stock Alert Threshold</label>
                  <input
                    type="number"
                    min={0}
                    value={productForm.lowStockThreshold}
                    onChange={(e) =>
                      setProductForm({ ...productForm, lowStockThreshold: Number(e.target.value) })
                    }
                    className="mt-1 w-full rounded-lg border border-white/12 bg-[#0b0b12] px-3 py-2 font-mono text-sm text-zinc-100"
                  />
                </div>
                <div>
                  <label className="block text-xs text-zinc-400">Visibility Status</label>
                  <select
                    value={productForm.status}
                    onChange={(e) =>
                      setProductForm({ ...productForm, status: e.target.value as ProductPublishStatus })
                    }
                    className="mt-1 w-full rounded-lg border border-white/12 bg-[#0b0b12] px-3 py-2 text-sm text-zinc-100"
                  >
                    <option value="published">Published (Live)</option>
                    <option value="draft">Draft (Hidden)</option>
                    <option value="archived">Archived</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-zinc-400">Lead Time</label>
                  <input
                    type="text"
                    value={productForm.leadTimeDays}
                    onChange={(e) => setProductForm({ ...productForm, leadTimeDays: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-white/12 bg-[#0b0b12] px-3 py-2 text-sm text-zinc-100"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs text-zinc-400">Description *</label>
                <textarea
                  rows={3}
                  required
                  value={productForm.description}
                  onChange={(e) => setProductForm({ ...productForm, description: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-white/12 bg-[#0b0b12] px-3 py-2 text-sm text-zinc-100"
                />
              </div>

              <MediaUploadZone
                label="Product Images"
                bucket={STORAGE_BUCKETS.productImages}
                accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
                mediaKind="image"
                productId={productForm.id || null}
                urls={productForm.images}
                onChange={(images) => setProductForm((f) => ({ ...f, images }))}
              />

              <MediaUploadZone
                label="Product Videos (WEBM)"
                bucket={STORAGE_BUCKETS.productVideos}
                accept="video/webm,.webm"
                mediaKind="video"
                productId={productForm.id || null}
                urls={productForm.videos}
                onChange={(videos) => setProductForm((f) => ({ ...f, videos }))}
              />

              {/* Optional 3D Model Upload */}
              <div className="rounded-lg border border-white/10 bg-[#0b0b12] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-medium text-zinc-300">Interactive 3D Model (GLB / GLTF / STL)</span>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-[#d4af37]/40 px-3 py-1 text-xs text-[#f0d27a] hover:bg-[#d4af37]/10">
                    <Upload className="h-3.5 w-3.5" />
                    <span>{uploadingModel ? 'Uploading…' : 'Upload 3D File'}</span>
                    <input
                      type="file"
                      accept=".glb,.gltf,.stl"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handleUploadModelFile(f);
                        e.target.value = '';
                      }}
                    />
                  </label>
                </div>
                <input
                  type="text"
                  value={productForm.modelUrl}
                  onChange={(e) => setProductForm({ ...productForm, modelUrl: e.target.value })}
                  placeholder="Optional GLB/GLTF/STL URL (leave empty for procedural preview)"
                  className="mt-2 w-full rounded-lg border border-white/12 bg-[#101018] px-3 py-2 text-xs text-zinc-200"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label className="block text-xs text-zinc-400">Sizes (CSV)</label>
                  <input
                    type="text"
                    value={productForm.sizesText}
                    onChange={(e) => setProductForm({ ...productForm, sizesText: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-white/12 bg-[#0b0b12] px-3 py-2 text-xs text-zinc-100"
                  />
                </div>
                <div>
                  <label className="block text-xs text-zinc-400">Colors (CSV)</label>
                  <input
                    type="text"
                    value={productForm.colorsText}
                    onChange={(e) => setProductForm({ ...productForm, colorsText: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-white/12 bg-[#0b0b12] px-3 py-2 text-xs text-zinc-100"
                  />
                </div>
                <div>
                  <label className="block text-xs text-zinc-400">Materials (CSV)</label>
                  <input
                    type="text"
                    value={productForm.materialsText}
                    onChange={(e) => setProductForm({ ...productForm, materialsText: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-white/12 bg-[#0b0b12] px-3 py-2 text-xs text-zinc-100"
                  />
                </div>
                <div>
                  <label className="block text-xs text-zinc-400">Dimensions</label>
                  <input
                    type="text"
                    value={productForm.dimensions}
                    onChange={(e) => setProductForm({ ...productForm, dimensions: e.target.value })}
                    placeholder="18 × 12 × 12 cm"
                    className="mt-1 w-full rounded-lg border border-white/12 bg-[#0b0b12] px-3 py-2 text-xs text-zinc-100"
                  />
                </div>
                <div>
                  <label className="block text-xs text-zinc-400">Weight (g)</label>
                  <input
                    type="number"
                    min={0}
                    value={productForm.weightGrams}
                    onChange={(e) => setProductForm({ ...productForm, weightGrams: Number(e.target.value) })}
                    className="mt-1 w-full rounded-lg border border-white/12 bg-[#0b0b12] px-3 py-2 font-mono text-xs text-zinc-100"
                  />
                </div>
                <div>
                  <label className="block text-xs text-zinc-400">Tags (CSV)</label>
                  <input
                    type="text"
                    value={productForm.tagsText}
                    onChange={(e) => setProductForm({ ...productForm, tagsText: e.target.value })}
                    placeholder="ganesha, temple, gift"
                    className="mt-1 w-full rounded-lg border border-white/12 bg-[#0b0b12] px-3 py-2 text-xs text-zinc-100"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs text-zinc-400">
                  Extra Specifications (one per line, e.g. Layer Height: 0.05 mm)
                </label>
                <textarea
                  rows={2}
                  value={productForm.specsText}
                  onChange={(e) => setProductForm({ ...productForm, specsText: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-white/12 bg-[#0b0b12] px-3 py-2 font-mono text-xs text-zinc-100"
                />
              </div>

              <div className="flex flex-wrap gap-5 text-xs text-zinc-300">
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={productForm.featured}
                    onChange={(e) => setProductForm({ ...productForm, featured: e.target.checked })}
                  />
                  Featured
                </label>
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={productForm.bestSeller}
                    onChange={(e) => setProductForm({ ...productForm, bestSeller: e.target.checked })}
                  />
                  Best Seller
                </label>
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={productForm.newArrival}
                    onChange={(e) => setProductForm({ ...productForm, newArrival: e.target.checked })}
                  />
                  New Arrival
                </label>
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={productForm.inStock}
                    onChange={(e) => setProductForm({ ...productForm, inStock: e.target.checked })}
                  />
                  Available to Order
                </label>
              </div>
            </div>

            <div className="mt-6 flex justify-end gap-3 border-t border-white/10 pt-4">
              <button
                type="button"
                onClick={() => setProductModalOpen(false)}
                className="rounded-lg border border-white/15 px-4 py-2 text-xs text-zinc-300 hover:border-white/30"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingProduct}
                className="rounded-lg bg-[#d4af37] px-5 py-2 text-xs font-semibold text-[#0b0b10] hover:bg-[#f0d27a] disabled:opacity-50"
              >
                {savingProduct ? 'Saving…' : productForm.id ? 'Update Product' : 'Create Product'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Category Modal */}
      {categoryModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <form
            onSubmit={handleSaveCategory}
            className="w-full max-w-lg space-y-4 rounded-xl border border-white/15 bg-[#101017] p-6"
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h2 className="font-display text-lg font-semibold text-white">
                {categoryForm.id ? 'Edit Category' : 'Add Category'}
              </h2>
              <button type="button" onClick={() => setCategoryModalOpen(false)}>
                <X className="h-5 w-5 text-zinc-400" />
              </button>
            </div>
            <div>
              <label className="block text-xs text-zinc-400">Name *</label>
              <input
                type="text"
                required
                minLength={2}
                value={categoryForm.name}
                onChange={(e) => setCategoryForm({ ...categoryForm, name: e.target.value })}
                className="mt-1 w-full rounded-lg border border-white/12 bg-[#0b0b12] px-3 py-2 text-sm text-zinc-100"
              />
            </div>
            <div>
              <label className="block text-xs text-zinc-400">Description</label>
              <textarea
                rows={2}
                value={categoryForm.description}
                onChange={(e) => setCategoryForm({ ...categoryForm, description: e.target.value })}
                className="mt-1 w-full rounded-lg border border-white/12 bg-[#0b0b12] px-3 py-2 text-sm text-zinc-100"
              />
            </div>
            <MediaUploadZone
              label="Category Cover Image"
              bucket={STORAGE_BUCKETS.productImages}
              accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
              multiple={false}
              mediaKind="image"
              urls={categoryForm.imageUrls}
              onChange={(imageUrls) => setCategoryForm((f) => ({ ...f, imageUrls }))}
            />
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs text-zinc-400">Display Order</label>
                <input
                  type="number"
                  value={categoryForm.sortOrder}
                  onChange={(e) => setCategoryForm({ ...categoryForm, sortOrder: Number(e.target.value) })}
                  className="mt-1 w-full rounded-lg border border-white/12 bg-[#0b0b12] px-3 py-2 font-mono text-sm text-zinc-100"
                />
              </div>
              <label className="mt-6 inline-flex items-center gap-2 text-xs text-zinc-300">
                <input
                  type="checkbox"
                  checked={categoryForm.isActive}
                  onChange={(e) => setCategoryForm({ ...categoryForm, isActive: e.target.checked })}
                />
                Visible on storefront
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCategoryModalOpen(false)}
                className="rounded-lg border border-white/15 px-4 py-2 text-xs text-zinc-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingCat}
                className="rounded-lg bg-[#d4af37] px-4 py-2 text-xs font-semibold text-[#0b0b10]"
              >
                {savingCat ? 'Saving…' : 'Save Category'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Printer Modal */}
      {printerModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <form
            onSubmit={handleSavePrinter}
            className="max-h-[90vh] w-full max-w-xl space-y-4 overflow-y-auto rounded-xl border border-white/15 bg-[#101017] p-6"
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h2 className="font-display text-lg font-semibold text-white">
                {printerForm.id ? 'Edit Printer' : 'Add 3D Printer'}
              </h2>
              <button type="button" onClick={() => setPrinterModalOpen(false)}>
                <X className="h-5 w-5 text-zinc-400" />
              </button>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs text-zinc-400">Printer Name *</label>
                <input
                  type="text"
                  required
                  value={printerForm.name}
                  onChange={(e) => setPrinterForm({ ...printerForm, name: e.target.value })}
                  placeholder="Studio Printer 01"
                  className="mt-1 w-full rounded-lg border border-white/12 bg-[#0b0b12] px-3 py-2 text-sm text-zinc-100"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-400">Model *</label>
                <input
                  type="text"
                  required
                  value={printerForm.model}
                  onChange={(e) => setPrinterForm({ ...printerForm, model: e.target.value })}
                  placeholder="Bambu Lab X1C / Elegoo Saturn 4"
                  className="mt-1 w-full rounded-lg border border-white/12 bg-[#0b0b12] px-3 py-2 text-sm text-zinc-100"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-400">Serial Number</label>
                <input
                  type="text"
                  value={printerForm.serialNumber}
                  onChange={(e) => setPrinterForm({ ...printerForm, serialNumber: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-white/12 bg-[#0b0b12] px-3 py-2 font-mono text-sm text-zinc-100"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-400">Build Volume</label>
                <input
                  type="text"
                  value={printerForm.buildVolume}
                  onChange={(e) => setPrinterForm({ ...printerForm, buildVolume: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-white/12 bg-[#0b0b12] px-3 py-2 font-mono text-sm text-zinc-100"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-400">Status</label>
                <select
                  value={printerForm.status}
                  onChange={(e) =>
                    setPrinterForm({ ...printerForm, status: e.target.value as PrinterStatus })
                  }
                  className="mt-1 w-full rounded-lg border border-white/12 bg-[#0b0b12] px-3 py-2 text-sm text-zinc-100"
                >
                  {PRINTER_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-zinc-400">Last Service Date</label>
                <input
                  type="date"
                  value={printerForm.lastServiceDate}
                  onChange={(e) => setPrinterForm({ ...printerForm, lastServiceDate: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-white/12 bg-[#0b0b12] px-3 py-2 text-sm text-zinc-100"
                />
              </div>
            </div>
            <MediaUploadZone
              label="Printer Photo"
              bucket={STORAGE_BUCKETS.printerImages}
              accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
              multiple={false}
              mediaKind="image"
              urls={printerForm.imageUrls}
              onChange={(imageUrls) => setPrinterForm((f) => ({ ...f, imageUrls }))}
            />
            <div>
              <label className="block text-xs text-zinc-400">Maintenance / Usage Notes</label>
              <textarea
                rows={2}
                value={printerForm.notes}
                onChange={(e) => setPrinterForm({ ...printerForm, notes: e.target.value })}
                className="mt-1 w-full rounded-lg border border-white/12 bg-[#0b0b12] px-3 py-2 text-sm text-zinc-100"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPrinterModalOpen(false)}
                className="rounded-lg border border-white/15 px-4 py-2 text-xs text-zinc-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingPrinter}
                className="rounded-lg bg-[#d4af37] px-4 py-2 text-xs font-semibold text-[#0b0b10]"
              >
                {savingPrinter ? 'Saving…' : 'Save Printer'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Atomic Inventory Adjustment Modal */}
      {adjustTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <form
            onSubmit={handleSaveStockAdjustment}
            className="w-full max-w-md space-y-4 rounded-xl border border-white/15 bg-[#101017] p-6"
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h2 className="font-display text-lg font-semibold text-white">Adjust Stock</h2>
              <button type="button" onClick={() => setAdjustTarget(null)}>
                <X className="h-5 w-5 text-zinc-400" />
              </button>
            </div>
            <p className="text-xs text-zinc-300">
              <span className="font-semibold text-white">{adjustTarget.name}</span> · Current available:{' '}
              <span className="font-mono text-[#f0d27a]">
                {inventoryByProduct.get(adjustTarget.id)?.availableQuantity ?? adjustTarget.stock}
              </span>
            </p>
            <div>
              <label className="block text-xs text-zinc-400">Adjustment Type</label>
              <select
                value={adjustType}
                onChange={(e) =>
                  setAdjustType(e.target.value as 'restock' | 'manual_adjustment' | 'damage_loss')
                }
                className="mt-1 w-full rounded-lg border border-white/12 bg-[#0b0b12] px-3 py-2 text-sm text-zinc-100"
              >
                <option value="restock">Restock (+)</option>
                <option value="manual_adjustment">Manual Adjustment (+/-)</option>
                <option value="damage_loss">Damaged / Lost (-)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-zinc-400">Quantity Delta</label>
              <input
                type="number"
                required
                value={adjustDelta}
                onChange={(e) => setAdjustDelta(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-white/12 bg-[#0b0b12] px-3 py-2 font-mono text-sm text-zinc-100"
              />
            </div>
            <div>
              <label className="block text-xs text-zinc-400">Reason (Required for audit trail) *</label>
              <input
                type="text"
                required
                minLength={3}
                value={adjustReason}
                onChange={(e) => setAdjustReason(e.target.value)}
                placeholder="e.g. Fresh batch printed in studio"
                className="mt-1 w-full rounded-lg border border-white/12 bg-[#0b0b12] px-3 py-2 text-sm text-zinc-100"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setAdjustTarget(null)}
                className="rounded-lg border border-white/15 px-4 py-2 text-xs text-zinc-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingAdjust}
                className="rounded-lg bg-[#d4af37] px-4 py-2 text-xs font-semibold text-[#0b0b10]"
              >
                {savingAdjust ? 'Applying…' : 'Apply Adjustment'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Order Detail Modal */}
      {selectedOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-white/15 bg-[#101017] p-6">
            <div className="flex items-start justify-between border-b border-white/10 pb-4">
              <div>
                <p className="font-mono text-xs text-[#f0d27a]">{selectedOrder.orderNumber}</p>
                <h2 className="mt-1 font-display text-xl font-semibold text-white">
                  {selectedOrder.customerName}
                </h2>
              </div>
              <button type="button" onClick={() => setSelectedOrder(null)}>
                <X className="h-5 w-5 text-zinc-400 hover:text-white" />
              </button>
            </div>

            <div className="mt-4 space-y-1.5 text-xs text-zinc-300">
              <p>
                <span className="text-zinc-500">Mobile:</span> {selectedOrder.mobile}
                {selectedOrder.whatsapp ? ` · WhatsApp: ${selectedOrder.whatsapp}` : ''}
              </p>
              {selectedOrder.customerEmail && (
                <p>
                  <span className="text-zinc-500">Email:</span> {selectedOrder.customerEmail}
                </p>
              )}
              <p>
                <span className="text-zinc-500">Address:</span> {selectedOrder.address}, {selectedOrder.city},{' '}
                {selectedOrder.state} - {selectedOrder.pinCode}
              </p>
              <p>
                <span className="text-zinc-500">Payment:</span> {selectedOrder.paymentMethod || 'Studio Confirmation / COD'}
                {selectedOrder.paymentStatus ? ` (${selectedOrder.paymentStatus})` : ''}
              </p>
              {selectedOrder.orderNotes && (
                <p className="rounded-lg border border-white/10 bg-[#0b0b12] p-2.5 text-zinc-200">
                  <span className="text-zinc-500">Customer Note:</span> {selectedOrder.orderNotes}
                </p>
              )}
            </div>

            <div className="mt-4 rounded-lg border border-white/10 bg-[#0b0b12] p-3.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Mail className="h-4 w-4 text-[#a78bfa]" />
                  <span className="font-medium text-white">Admin Email:</span>
                  <span
                    className={`rounded border px-2 py-0.5 text-[10px] font-medium capitalize ${emailStatusBadgeClass(selectedOrder.emailStatus)}`}
                  >
                    {selectedOrder.emailStatus}
                  </span>
                  {selectedOrder.emailAttempts ? (
                    <span className="text-zinc-400">({selectedOrder.emailAttempts} attempt{selectedOrder.emailAttempts === 1 ? '' : 's'})</span>
                  ) : null}
                  {selectedOrder.customerEmailStatus && selectedOrder.customerEmailStatus !== 'skipped' && (
                    <span className="text-zinc-400">
                      · Customer: <span className="capitalize text-zinc-200">{selectedOrder.customerEmailStatus}</span>
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  disabled={retryingEmailOrderNumber === selectedOrder.orderNumber}
                  onClick={() => handleRetryOrderEmail(selectedOrder.orderNumber)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#d4af37]/40 bg-[#d4af37]/10 px-2.5 py-1 text-[11px] font-medium text-[#f0d27a] hover:bg-[#d4af37]/20 disabled:opacity-50"
                >
                  <RefreshCw
                    className={`h-3 w-3 ${retryingEmailOrderNumber === selectedOrder.orderNumber ? 'animate-spin' : ''}`}
                  />
                  <span>{retryingEmailOrderNumber === selectedOrder.orderNumber ? 'Sending…' : 'Retry Email'}</span>
                </button>
              </div>
              {selectedOrder.emailError && (
                <p className="mt-2 rounded border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-[11px] text-rose-200">
                  {selectedOrder.emailError}
                </p>
              )}
            </div>

            <div className="mt-5 border-t border-white/10 pt-4">
              <h3 className="text-xs font-semibold text-white">Ordered Items</h3>
              {loadingOrderItems ? (
                <div className="flex justify-center py-6">
                  <Loader2 className="h-5 w-5 animate-spin text-[#d4af37]" />
                </div>
              ) : (
                <ul className="mt-3 divide-y divide-white/10 text-xs">
                  {selectedOrderItems.map((it) => (
                    <li key={it.id} className="py-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-medium text-zinc-100">
                            {it.productName} × {it.quantity}
                          </p>
                          <p className="mt-0.5 text-zinc-400">
                            {[it.selectedSize, it.selectedColor, it.selectedMaterial]
                              .filter(Boolean)
                              .join(' · ')}
                          </p>
                          {it.customizationNotes && (
                            <p className="mt-1 text-[#f0d27a]">Custom: {it.customizationNotes}</p>
                          )}
                          {it.referenceFileUrl && (
                            <a
                              href={it.referenceFileUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="mt-1 inline-block text-[#c4b5fd] underline"
                            >
                              View Reference File
                            </a>
                          )}
                        </div>
                        {it.lineTotal > 1 && (
                          <span className="font-mono text-[#f0d27a]">
                            {formatCurrency(it.lineTotal, config.currencySymbol)}
                          </span>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="mt-5 grid gap-4 border-t border-white/10 pt-4">
              <div>
                <label className="block text-xs text-zinc-400">Order Status (atomically updates stock)</label>
                <select
                  value={orderStatusDraft}
                  onChange={(e) => setOrderStatusDraft(e.target.value as OrderStatus)}
                  className="mt-1 w-full rounded-lg border border-white/12 bg-[#0b0b12] px-3 py-2 text-sm text-zinc-100"
                >
                  {ORDER_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-zinc-400">Internal Studio Notes</label>
                <textarea
                  rows={2}
                  value={orderInternalNotes}
                  onChange={(e) => setOrderInternalNotes(e.target.value)}
                  placeholder="Printing queue assignment, tracking ID, customer follow-up…"
                  className="mt-1 w-full rounded-lg border border-white/12 bg-[#0b0b12] px-3 py-2 text-xs text-zinc-100"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedOrder(null)}
                  className="rounded-lg border border-white/15 px-4 py-2 text-xs text-zinc-300"
                >
                  Close
                </button>
                <button
                  type="button"
                  disabled={savingOrderUpdate}
                  onClick={handleSaveOrderUpdate}
                  className="rounded-lg bg-[#d4af37] px-5 py-2 text-xs font-semibold text-[#0b0b10]"
                >
                  {savingOrderUpdate ? 'Updating…' : 'Save Order Update'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {/* In-App Confirmation Modal */}
      {confirmState && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-sm rounded-xl border border-white/15 bg-[#101017] p-6">
            <h2 className="font-display text-lg font-semibold text-white">{confirmState.title}</h2>
            <p className="mt-2 text-xs leading-relaxed text-zinc-400">{confirmState.message}</p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                disabled={confirmingAction}
                onClick={() => setConfirmState(null)}
                className="rounded-lg border border-white/15 px-4 py-2 text-xs text-zinc-300"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={confirmingAction}
                onClick={async () => {
                  setConfirmingAction(true);
                  await confirmState.onConfirm();
                  setConfirmingAction(false);
                  setConfirmState(null);
                }}
                className="rounded-lg bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-50"
              >
                {confirmingAction ? 'Deleting…' : 'Confirm Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
