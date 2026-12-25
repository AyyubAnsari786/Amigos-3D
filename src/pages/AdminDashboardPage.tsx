import { useEffect, useMemo, useState } from 'react';
import { type User } from '@supabase/supabase-js';
import {
  LogIn,
  LogOut,
  Package,
  Layers,
  ShoppingCart,
  Settings,
  Plus,
  Trash2,
  Edit3,
  Upload,
  Loader2,
  Search,
  Database,
  X,
  Mail,
  MessageSquare,
} from 'lucide-react';
import {
  formatCurrency,
  isCurrentUserAdmin,
  isSupabaseConfigured,
  logOutUser,
  requestPasswordReset,
  resendVerificationEmail,
  signInWithEmail,
  signInWithGoogle,
  signUpWithEmail,
} from '../lib/supabase';
import {
  createCategory,
  deleteCategory,
  deleteOrderRecord,
  deleteProduct,
  fetchAllInquiries,
  fetchAllOrders,
  fetchOrderItems,
  saveProduct,
  saveSiteConfig,
  seedStarterCatalog,
  subscribeToAdminChanges,
  updateCategory,
  updateInquiryStatus,
  updateOrderStatus,
  uploadAdminAsset,
} from '../lib/storeService';
import type {
  CategoryRecord,
  InquiryRecord,
  ModelFormat,
  OrderItemRecord,
  OrderRecord,
  OrderStatus,
  ProceduralSculptureType,
  ProductRecord,
  SiteConfig,
} from '../types';

interface AdminDashboardPageProps {
  authReady: boolean;
  user: User | null;
  categories: CategoryRecord[];
  products: ProductRecord[];
  config: SiteConfig;
  dbHasProducts: boolean;
  onRefreshStoreData: () => Promise<void>;
}

type AdminTab = 'overview' | 'orders' | 'products' | 'categories' | 'settings';

const ORDER_STATUSES: OrderStatus[] = [
  'Pending',
  'Confirmed',
  'Processing',
  'Shipped',
  'Delivered',
  'Cancelled',
];

const EMPTY_PRODUCT_FORM = {
  id: '' as string,
  name: '',
  categoryId: '',
  description: '',
  price: 1499,
  compareAtPrice: 0,
  stock: 10,
  inStock: true,
  featured: false,
  bestSeller: false,
  newArrival: true,
  imagesText: '',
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

export function AdminDashboardPage({
  authReady,
  user,
  categories,
  products,
  config,
  dbHasProducts,
  onRefreshStoreData,
}: AdminDashboardPageProps) {
  const [isAdminVerified, setIsAdminVerified] = useState(false);
  const [checkingRole, setCheckingRole] = useState(true);
  const [tab, setTab] = useState<AdminTab>('overview');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authInfo, setAuthInfo] = useState<string | null>(null);
  const [authMode, setAuthMode] = useState<'login' | 'signup' | 'forgot'>('login');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authFullName, setAuthFullName] = useState('');
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [inquiries, setInquiries] = useState<InquiryRecord[]>([]);
  const [loadingAdminData, setLoadingAdminData] = useState(false);
  const [emailConfigured, setEmailConfigured] = useState<boolean | null>(null);

  // Order filters & detail modal
  const [orderSearch, setOrderSearch] = useState('');
  const [orderStatusFilter, setOrderStatusFilter] = useState<'All' | OrderStatus>('All');
  const [selectedOrder, setSelectedOrder] = useState<OrderRecord | null>(null);
  const [selectedOrderItems, setSelectedOrderItems] = useState<OrderItemRecord[]>([]);
  const [loadingOrderItems, setLoadingOrderItems] = useState(false);

  // Product modal state
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [productForm, setProductForm] = useState(EMPTY_PRODUCT_FORM);
  const [savingProduct, setSavingProduct] = useState(false);
  const [uploadingAsset, setUploadingAsset] = useState(false);

  // Category state
  const [newCatName, setNewCatName] = useState('');
  const [newCatDesc, setNewCatDesc] = useState('');
  const [newCatOrder, setNewCatOrder] = useState(categories.length + 1);
  const [savingCat, setSavingCat] = useState(false);

  // Settings form
  const [settingsForm, setSettingsForm] = useState<SiteConfig>(config);
  const [savingSettings, setSavingSettings] = useState(false);
  const [seeding, setSeeding] = useState(false);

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
      .then((d) => setEmailConfigured(d ? Boolean(d.emailConfigured) : null))
      .catch(() => setEmailConfigured(null));
  }, []);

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

  const loadAdminRecords = async () => {
    setLoadingAdminData(true);
    try {
      const [ordList, inqList] = await Promise.all([fetchAllOrders(), fetchAllInquiries()]);
      setOrders(ordList);
      setInquiries(inqList);
    } catch {
      setNotice({ type: 'err', text: 'Could not fetch orders or inquiries. Please verify admin permissions.' });
    } finally {
      setLoadingAdminData(false);
    }
  };

  useEffect(() => {
    if (!isAdminVerified) return;
    loadAdminRecords();
    const unsub = subscribeToAdminChanges(() => {
      loadAdminRecords();
    });
    return unsub;
  }, [isAdminVerified]);

  const handleGoogleSignIn = async () => {
    setAuthError(null);
    setAuthInfo(null);
    try {
      const { error } = await signInWithGoogle();
      if (error) setAuthError(error.message);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign-in cancelled or failed.');
    }
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthInfo(null);
    setAuthSubmitting(true);
    try {
      if (authMode === 'login') {
        const { error } = await signInWithEmail(authEmail, authPassword);
        if (error) setAuthError(error.message);
      } else if (authMode === 'signup') {
        const { error } = await signUpWithEmail(authEmail, authPassword, authFullName);
        if (error) {
          setAuthError(error.message);
        } else {
          setAuthInfo('Account created! Please check your email to verify your address before signing in.');
          setAuthMode('login');
        }
      } else {
        const { error } = await requestPasswordReset(authEmail);
        if (error) {
          setAuthError(error.message);
        } else {
          setAuthInfo('Password reset link sent. Please check your inbox.');
        }
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Authentication request failed.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleSeedCatalog = async () => {
    setSeeding(true);
    setNotice(null);
    try {
      const res = await seedStarterCatalog();
      await onRefreshStoreData();
      setNotice({
        type: 'ok',
        text: `Loaded ${res.categoriesAdded} categories and ${res.productsAdded} flagship products into your live database.`,
      });
    } catch {
      setNotice({ type: 'err', text: 'Failed to seed catalog. Please retry.' });
    } finally {
      setSeeding(false);
    }
  };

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

  const totalRevenue = orders
    .filter((o) => o.status !== 'Cancelled')
    .reduce((sum, o) => sum + (o.totalAmount || 0), 0);
  const pendingCount = orders.filter((o) => o.status === 'Pending').length;

  const openOrderDetails = async (order: OrderRecord) => {
    setSelectedOrder(order);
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

  const handleOrderStatusChange = async (orderId: string, newStatus: OrderStatus) => {
    try {
      await updateOrderStatus(orderId, newStatus);
      setOrders((prev) => prev.map((o) => (o.id === orderId ? { ...o, status: newStatus } : o)));
      if (selectedOrder?.id === orderId) {
        setSelectedOrder({ ...selectedOrder, status: newStatus });
      }
      setNotice({ type: 'ok', text: `Order status updated to ${newStatus}.` });
    } catch {
      setNotice({ type: 'err', text: 'Unable to update order status.' });
    }
  };

  const handleDeleteOrder = async (orderId: string) => {
    try {
      await deleteOrderRecord(orderId);
      setOrders((prev) => prev.filter((o) => o.id !== orderId));
      if (selectedOrder?.id === orderId) setSelectedOrder(null);
      setNotice({ type: 'ok', text: 'Order deleted.' });
    } catch {
      setNotice({ type: 'err', text: 'Could not delete order.' });
    }
  };

  const openNewProductModal = () => {
    setProductForm({
      ...EMPTY_PRODUCT_FORM,
      categoryId: categories[0]?.id || '',
    });
    setProductModalOpen(true);
  };

  const openEditProductModal = (prod: ProductRecord) => {
    setProductForm({
      id: prod.isStarterPreview ? '' : prod.id,
      name: prod.name,
      categoryId: prod.categoryId,
      description: prod.description,
      price: prod.price,
      compareAtPrice: prod.compareAtPrice || 0,
      stock: prod.stock,
      inStock: prod.inStock,
      featured: prod.featured,
      bestSeller: prod.bestSeller,
      newArrival: prod.newArrival,
      imagesText: prod.images.join('\n'),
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

  const handleUploadFile = async (file: File, target: 'image' | 'model') => {
    setUploadingAsset(true);
    setNotice(null);
    try {
      const uploaded = await uploadAdminAsset(file);
      if (target === 'image') {
        setProductForm((f) => ({
          ...f,
          imagesText: f.imagesText.trim() ? `${f.imagesText.trim()}\n${uploaded.url}` : uploaded.url,
        }));
      } else {
        const fmt =
          uploaded.format === 'glb' || uploaded.format === 'gltf' || uploaded.format === 'stl'
            ? uploaded.format
            : 'glb';
        setProductForm((f) => ({
          ...f,
          modelUrl: uploaded.url,
          modelFormat: fmt,
        }));
      }
      setNotice({ type: 'ok', text: `Uploaded ${file.name} successfully.` });
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Asset upload failed.' });
    } finally {
      setUploadingAsset(false);
    }
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProduct(true);
    setNotice(null);
    try {
      const cat = categories.find((c) => c.id === productForm.categoryId);
      const splitCsv = (str: string) =>
        str
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
      const images = productForm.imagesText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean);

      await saveProduct(
        {
          name: productForm.name,
          categoryId: productForm.categoryId || categories[0]?.id || 'cat-custom-3d-printing',
          categoryName: cat?.name || 'Custom 3D Printing',
          description: productForm.description,
          price: Number(productForm.price) || 0,
          compareAtPrice: Number(productForm.compareAtPrice) || 0,
          stock: Number(productForm.stock) || 0,
          inStock: productForm.inStock,
          featured: productForm.featured,
          bestSeller: productForm.bestSeller,
          newArrival: productForm.newArrival,
          images,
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
      await onRefreshStoreData();
      setProductModalOpen(false);
      setNotice({ type: 'ok', text: productForm.id ? 'Product updated.' : 'Product created.' });
    } catch {
      setNotice({ type: 'err', text: 'Could not save product. Please check all required fields.' });
    } finally {
      setSavingProduct(false);
    }
  };

  const handleDeleteProduct = async (prod: ProductRecord) => {
    if (prod.isStarterPreview) {
      setNotice({ type: 'err', text: 'Seed the catalog first to manage this item in the database.' });
      return;
    }
    try {
      await deleteProduct(prod.id);
      await onRefreshStoreData();
      setNotice({ type: 'ok', text: `Deleted ${prod.name}.` });
    } catch {
      setNotice({ type: 'err', text: 'Unable to delete product.' });
    }
  };

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newCatName.trim().length < 2) return;
    setSavingCat(true);
    try {
      await createCategory({
        name: newCatName,
        description: newCatDesc || 'Curated 3D printed collection.',
        sortOrder: Number(newCatOrder) || categories.length + 1,
        isActive: true,
      });
      setNewCatName('');
      setNewCatDesc('');
      await onRefreshStoreData();
      setNotice({ type: 'ok', text: 'Category added.' });
    } catch {
      setNotice({ type: 'err', text: 'Failed to create category.' });
    } finally {
      setSavingCat(false);
    }
  };

  const handleToggleCategory = async (cat: CategoryRecord) => {
    try {
      await updateCategory(cat.id, { isActive: !cat.isActive });
      await onRefreshStoreData();
    } catch {
      setNotice({ type: 'err', text: 'Seed the catalog before editing starter categories.' });
    }
  };

  const handleDeleteCategory = async (id: string) => {
    try {
      await deleteCategory(id);
      await onRefreshStoreData();
      setNotice({ type: 'ok', text: 'Category removed.' });
    } catch {
      setNotice({ type: 'err', text: 'Unable to remove category.' });
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      await saveSiteConfig(settingsForm);
      await onRefreshStoreData();
      setNotice({ type: 'ok', text: 'Storefront settings saved.' });
    } catch {
      setNotice({ type: 'err', text: 'Could not save settings.' });
    } finally {
      setSavingSettings(false);
    }
  };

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
        <div className="rounded-xl border border-white/10 bg-[#101017] p-8">
          <p className="text-center text-xs font-medium tracking-[0.18em] text-[#d4af37]">Restricted Area</p>
          <h1 className="mt-2 text-center font-display text-2xl font-semibold text-white">
            {authMode === 'login'
              ? 'Admin Sign In'
              : authMode === 'signup'
                ? 'Create Studio Account'
                : 'Reset Password'}
          </h1>
          <p className="mt-2 text-center text-xs text-zinc-400">
            {isSupabaseConfigured
              ? 'Sign in with your verified Supabase account to manage products, categories, orders, and storefront settings.'
              : 'Configure VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to enable admin authentication.'}
          </p>

          <form onSubmit={handleAuthSubmit} className="mt-6 space-y-4">
            {authMode === 'signup' && (
              <div>
                <label className="block text-xs text-zinc-400">Full Name</label>
                <input
                  type="text"
                  required
                  value={authFullName}
                  onChange={(e) => setAuthFullName(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-white/12 bg-[#0b0b12] px-3 py-2.5 text-sm text-zinc-100 focus:border-[#d4af37]/60 focus:outline-none"
                />
              </div>
            )}
            <div>
              <label className="block text-xs text-zinc-400">Email Address</label>
              <input
                type="email"
                required
                value={authEmail}
                onChange={(e) => setAuthEmail(e.target.value)}
                placeholder="amigos3dworld@gmail.com"
                className="mt-1 w-full rounded-lg border border-white/12 bg-[#0b0b12] px-3 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-[#d4af37]/60 focus:outline-none"
              />
            </div>
            {authMode !== 'forgot' && (
              <div>
                <label className="block text-xs text-zinc-400">Password</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={authPassword}
                  onChange={(e) => setAuthPassword(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-white/12 bg-[#0b0b12] px-3 py-2.5 text-sm text-zinc-100 focus:border-[#d4af37]/60 focus:outline-none"
                />
              </div>
            )}

            {authError && <p className="text-xs text-rose-400">{authError}</p>}
            {authInfo && <p className="text-xs text-emerald-400">{authInfo}</p>}

            <button
              type="submit"
              disabled={authSubmitting || !isSupabaseConfigured}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#d4af37] px-5 py-3 text-sm font-semibold text-[#0b0b10] transition-colors hover:bg-[#f0d27a] disabled:opacity-50"
            >
              {authSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <LogIn className="h-4 w-4" />}
              <span>
                {authMode === 'login'
                  ? 'Sign In'
                  : authMode === 'signup'
                    ? 'Create Account'
                    : 'Send Reset Link'}
              </span>
            </button>
          </form>

          {authMode === 'login' && (
            <button
              type="button"
              disabled={!isSupabaseConfigured}
              onClick={handleGoogleSignIn}
              className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-lg border border-white/15 bg-white/5 px-5 py-2.5 text-sm font-medium text-zinc-100 transition-colors hover:border-[#d4af37]/50 disabled:opacity-50"
            >
              <span>Continue with Google</span>
            </button>
          )}

          <div className="mt-5 flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-400">
            {authMode === 'login' ? (
              <>
                <button type="button" onClick={() => { setAuthMode('forgot'); setAuthError(null); setAuthInfo(null); }} className="hover:text-[#f0d27a]">
                  Forgot password?
                </button>
                <button type="button" onClick={() => { setAuthMode('signup'); setAuthError(null); setAuthInfo(null); }} className="hover:text-[#f0d27a]">
                  Create account
                </button>
              </>
            ) : (
              <button type="button" onClick={() => { setAuthMode('login'); setAuthError(null); setAuthInfo(null); }} className="hover:text-[#f0d27a]">
                ← Back to sign in
              </button>
            )}
          </div>
        </div>
      </section>
    );
  }

  if (!isAdminVerified) {
    return (
      <section className="mx-auto max-w-md px-6 py-24 text-center">
        <div className="rounded-xl border border-white/10 bg-[#101017] p-8">
          <h1 className="font-display text-2xl font-semibold text-white">Access Restricted</h1>
          <p className="mt-3 text-sm text-zinc-400">
            Signed in as <span className="text-zinc-200">{user.email}</span>.{' '}
            {!user.email_confirmed_at
              ? 'Please verify your email address first.'
              : 'This account does not have admin permissions for Amigos 3D Printing World.'}
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            {!user.email_confirmed_at && user.email && (
              <button
                type="button"
                onClick={async () => {
                  await resendVerificationEmail(user.email!);
                  setNotice({ type: 'ok', text: 'Verification email resent.' });
                }}
                className="rounded-lg border border-[#d4af37]/50 px-4 py-2.5 text-sm text-[#f0d27a] hover:bg-[#d4af37]/10"
              >
                Resend Verification
              </button>
            )}
            <button
              type="button"
              onClick={() => logOutUser()}
              className="inline-flex items-center gap-2 rounded-lg border border-white/15 px-5 py-2.5 text-sm text-zinc-200 hover:border-white/30"
            >
              <LogOut className="h-4 w-4" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="mx-auto max-w-[1320px] px-6 py-10 md:px-10">
      <div className="flex flex-col justify-between gap-4 border-b border-white/10 pb-6 md:flex-row md:items-center">
        <div>
          <p className="text-xs font-medium tracking-[0.18em] text-[#d4af37]">Studio Console</p>
          <h1 className="mt-1 font-display text-3xl font-semibold text-white">Admin Dashboard</h1>
          <p className="mt-1 text-xs text-zinc-400">Signed in as {user.email}</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {!dbHasProducts && (
            <button
              type="button"
              disabled={seeding}
              onClick={handleSeedCatalog}
              className="flex items-center gap-2 rounded-lg border border-[#d4af37]/60 bg-[#d4af37]/15 px-4 py-2 text-xs font-semibold text-[#f0d27a] hover:bg-[#d4af37]/25 disabled:opacity-50"
            >
              {seeding ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Database className="h-3.5 w-3.5" />}
              <span>Seed 21 Categories & Products</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => logOutUser()}
            className="flex items-center gap-1.5 rounded-lg border border-white/12 px-4 py-2 text-xs text-zinc-300 hover:border-white/25 hover:text-white"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>

      {notice && (
        <div
          className={`mt-5 flex items-center justify-between rounded-lg border px-4 py-3 text-xs ${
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

      {/* Tabs */}
      <div className="mt-6 flex flex-wrap gap-2 border-b border-white/10 pb-4">
        {(
          [
            ['overview', 'Overview', Database],
            ['orders', `Orders (${orders.length})`, ShoppingCart],
            ['products', `Products (${products.length})`, Package],
            ['categories', `Categories (${categories.length})`, Layers],
            ['settings', 'Storefront & Inquiries', Settings],
          ] as [AdminTab, string, typeof Database][]
        ).map(([key, label, Icon]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              tab === key
                ? 'bg-[#d4af37] text-[#0b0b10]'
                : 'border border-white/10 bg-[#101018] text-zinc-300 hover:border-white/25 hover:text-white'
            }`}
          >
            <Icon className="h-3.5 w-3.5" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {/* Overview */}
      {tab === 'overview' && (
        <div className="mt-8 space-y-8">
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-white/10 bg-[#101017] p-5">
              <p className="text-xs text-zinc-500">Total Revenue</p>
              <p className="mt-2 font-mono text-2xl font-semibold text-[#f0d27a] tabular-nums">
                {formatCurrency(totalRevenue, config.currencySymbol)}
              </p>
            </div>
            <div className="rounded-xl border border-white/10 bg-[#101017] p-5">
              <p className="text-xs text-zinc-500">Orders Received</p>
              <p className="mt-2 font-mono text-2xl font-semibold text-white tabular-nums">
                {orders.length}
              </p>
            </div>
            <div className="rounded-xl border border-white/10 bg-[#101017] p-5">
              <p className="text-xs text-zinc-500">Pending Fulfillment</p>
              <p className="mt-2 font-mono text-2xl font-semibold text-amber-300 tabular-nums">
                {pendingCount}
              </p>
            </div>
            <div className="rounded-xl border border-white/10 bg-[#101017] p-5">
              <p className="text-xs text-zinc-500">Active Products</p>
              <p className="mt-2 font-mono text-2xl font-semibold text-white tabular-nums">
                {products.length}
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-white/10 bg-[#0d0d14] p-6">
            <div className="flex items-start gap-3">
              <Mail className="mt-0.5 h-5 w-5 text-[#a78bfa]" />
              <div>
                <h2 className="text-sm font-semibold text-white">Order Email Notifications</h2>
                <p className="mt-1 text-xs leading-relaxed text-zinc-400">
                  {emailConfigured === true
                    ? `Transactional email alerts are active and delivering new orders to ${config.businessEmail || 'amigos3dworld@gmail.com'}.`
                    : `Set RESEND_API_KEY (and optional ADMIN_EMAIL, defaulting to ${config.businessEmail || 'amigos3dworld@gmail.com'}) in your server/Vercel environment variables to automatically email every new order. Orders are always stored securely in the Orders tab.`}
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Orders */}
      {tab === 'orders' && (
        <div className="mt-8">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="relative w-full sm:w-72">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-zinc-500" />
              <input
                type="search"
                value={orderSearch}
                onChange={(e) => setOrderSearch(e.target.value)}
                placeholder="Search order ID, customer, phone…"
                className="w-full rounded-lg border border-white/12 bg-[#101018] py-2 pr-3 pl-9 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-[#d4af37]/60 focus:outline-none"
              />
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(['All', ...ORDER_STATUSES] as ('All' | OrderStatus)[]).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setOrderStatusFilter(s)}
                  className={`rounded-md px-3 py-1.5 text-xs transition-colors ${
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

          <div className="mt-6 overflow-x-auto rounded-xl border border-white/10 bg-[#101017]">
            {loadingAdminData ? (
              <div className="flex justify-center py-14">
                <Loader2 className="h-6 w-6 animate-spin text-[#d4af37]" />
              </div>
            ) : filteredOrders.length === 0 ? (
              <p className="py-14 text-center text-sm text-zinc-400">No orders found matching your filter.</p>
            ) : (
              <table className="w-full min-w-[720px] text-left text-sm">
                <thead className="border-b border-white/10 bg-[#0b0b12] text-xs text-zinc-400">
                  <tr>
                    <th className="px-4 py-3 font-medium">Order ID</th>
                    <th className="px-4 py-3 font-medium">Customer</th>
                    <th className="px-4 py-3 font-medium">Phone</th>
                    <th className="px-4 py-3 font-medium">City</th>
                    <th className="px-4 py-3 font-medium">Total</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/10">
                  {filteredOrders.map((order) => (
                    <tr key={order.id} className="hover:bg-white/[0.02]">
                      <td className="px-4 py-3 font-mono text-xs text-[#f0d27a] tabular-nums">
                        {order.orderNumber}
                      </td>
                      <td className="px-4 py-3 text-zinc-100">{order.customerName}</td>
                      <td className="px-4 py-3 font-mono text-xs text-zinc-300 tabular-nums">{order.mobile}</td>
                      <td className="px-4 py-3 text-zinc-300">{order.city}</td>
                      <td className="px-4 py-3 font-mono text-zinc-100 tabular-nums">
                        {formatCurrency(order.totalAmount, config.currencySymbol)}
                      </td>
                      <td className="px-4 py-3">
                        <select
                          value={order.status}
                          onChange={(e) => handleOrderStatusChange(order.id, e.target.value as OrderStatus)}
                          aria-label={`Status for order ${order.orderNumber}`}
                          className="rounded-md border border-white/15 bg-[#0b0b12] px-2.5 py-1 text-xs text-zinc-100 focus:border-[#d4af37]/60 focus:outline-none"
                        >
                          {ORDER_STATUSES.map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => openOrderDetails(order)}
                          className="mr-3 text-xs font-medium text-[#f0d27a] hover:underline"
                        >
                          Details
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteOrder(order.id)}
                          aria-label={`Delete order ${order.orderNumber}`}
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

      {/* Products */}
      {tab === 'products' && (
        <div className="mt-8">
          <div className="flex items-center justify-between gap-4">
            <h2 className="font-display text-xl font-semibold text-white">Product Catalog</h2>
            <button
              type="button"
              onClick={openNewProductModal}
              className="flex items-center gap-1.5 rounded-lg bg-[#d4af37] px-4 py-2 text-xs font-semibold text-[#0b0b10] hover:bg-[#f0d27a]"
            >
              <Plus className="h-4 w-4" />
              <span>Add Product</span>
            </button>
          </div>

          <div className="mt-6 overflow-x-auto rounded-xl border border-white/10 bg-[#101017]">
            <table className="w-full min-w-[700px] text-left text-sm">
              <thead className="border-b border-white/10 bg-[#0b0b12] text-xs text-zinc-400">
                <tr>
                  <th className="px-4 py-3 font-medium">Product</th>
                  <th className="px-4 py-3 font-medium">Category</th>
                  <th className="px-4 py-3 font-medium">Price</th>
                  <th className="px-4 py-3 font-medium">Stock</th>
                  <th className="px-4 py-3 font-medium">3D Format</th>
                  <th className="px-4 py-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10">
                {products.map((prod) => (
                  <tr key={prod.id} className="hover:bg-white/[0.02]">
                    <td className="px-4 py-3 font-medium text-zinc-100">{prod.name}</td>
                    <td className="px-4 py-3 text-xs text-zinc-400">{prod.categoryName}</td>
                    <td className="px-4 py-3 font-mono text-xs text-[#f0d27a] tabular-nums">
                      {formatCurrency(prod.price, config.currencySymbol)}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-zinc-300 tabular-nums">
                      {prod.inStock ? prod.stock : 'Out'}
                    </td>
                    <td className="px-4 py-3 text-xs uppercase text-zinc-400">{prod.modelFormat}</td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => openEditProductModal(prod)}
                        aria-label={`Edit ${prod.name}`}
                        className="mr-3 text-zinc-400 hover:text-[#f0d27a]"
                      >
                        <Edit3 className="inline h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteProduct(prod)}
                        aria-label={`Delete ${prod.name}`}
                        className="text-zinc-500 hover:text-rose-400"
                      >
                        <Trash2 className="inline h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Categories */}
      {tab === 'categories' && (
        <div className="mt-8 grid gap-8 lg:grid-cols-12">
          <form
            onSubmit={handleCreateCategory}
            className="space-y-4 rounded-xl border border-white/10 bg-[#101017] p-6 lg:col-span-4 lg:self-start"
          >
            <h2 className="font-display text-xl font-semibold text-white">Add Category</h2>
            <div>
              <label className="block text-xs text-zinc-400">Category Name *</label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={80}
                value={newCatName}
                onChange={(e) => setNewCatName(e.target.value)}
                className="mt-1 w-full rounded-lg border border-white/12 bg-[#0b0b12] px-3 py-2 text-sm text-zinc-100 focus:border-[#d4af37]/60 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs text-zinc-400">Description</label>
              <textarea
                rows={2}
                maxLength={400}
                value={newCatDesc}
                onChange={(e) => setNewCatDesc(e.target.value)}
                className="mt-1 w-full rounded-lg border border-white/12 bg-[#0b0b12] px-3 py-2 text-sm text-zinc-100 focus:border-[#d4af37]/60 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs text-zinc-400">Sort Order</label>
              <input
                type="number"
                value={newCatOrder}
                onChange={(e) => setNewCatOrder(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-white/12 bg-[#0b0b12] px-3 py-2 font-mono text-sm text-zinc-100 focus:border-[#d4af37]/60 focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={savingCat}
              className="w-full rounded-lg bg-[#d4af37] px-4 py-2.5 text-sm font-semibold text-[#0b0b10] hover:bg-[#f0d27a] disabled:opacity-50"
            >
              {savingCat ? 'Adding…' : 'Create Category'}
            </button>
          </form>

          <div className="overflow-hidden rounded-xl border border-white/10 bg-[#101017] lg:col-span-8">
            <ul className="divide-y divide-white/10">
              {categories.map((cat) => (
                <li key={cat.id} className="flex items-center justify-between gap-4 px-5 py-3.5">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-zinc-100">{cat.name}</p>
                    <p className="truncate text-xs text-zinc-500">{cat.description}</p>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleToggleCategory(cat)}
                      className={`text-xs ${cat.isActive ? 'text-[#f0d27a]' : 'text-zinc-500'}`}
                    >
                      {cat.isActive ? 'Active' : 'Hidden'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteCategory(cat.id)}
                      aria-label={`Delete ${cat.name}`}
                      className="text-zinc-500 hover:text-rose-400"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {/* Storefront Settings & Contact Inquiries */}
      {tab === 'settings' && (
        <div className="mt-8 grid gap-8 lg:grid-cols-12">
          <form
            onSubmit={handleSaveSettings}
            className="space-y-4 rounded-xl border border-white/10 bg-[#101017] p-6 lg:col-span-7"
          >
            <h2 className="font-display text-xl font-semibold text-white">Storefront & Contact Settings</h2>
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
                <label className="block text-xs text-zinc-400">Business Phone</label>
                <input
                  type="text"
                  value={settingsForm.businessPhone}
                  onChange={(e) => setSettingsForm({ ...settingsForm, businessPhone: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-white/12 bg-[#0b0b12] px-3 py-2 text-sm text-zinc-100"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-400">WhatsApp Number (digits only)</label>
                <input
                  type="text"
                  value={settingsForm.whatsappNumber}
                  onChange={(e) => setSettingsForm({ ...settingsForm, whatsappNumber: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-white/12 bg-[#0b0b12] px-3 py-2 font-mono text-sm text-zinc-100"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-400">Public Business Email</label>
                <input
                  type="email"
                  value={settingsForm.businessEmail}
                  onChange={(e) => setSettingsForm({ ...settingsForm, businessEmail: e.target.value })}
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
                <label className="block text-xs text-zinc-400">Free Shipping Threshold</label>
                <input
                  type="number"
                  value={settingsForm.freeShippingThreshold}
                  onChange={(e) => setSettingsForm({ ...settingsForm, freeShippingThreshold: Number(e.target.value) })}
                  className="mt-1 w-full rounded-lg border border-white/12 bg-[#0b0b12] px-3 py-2 font-mono text-sm text-zinc-100"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-400">Flat Shipping Fee</label>
                <input
                  type="number"
                  value={settingsForm.flatShippingFee}
                  onChange={(e) => setSettingsForm({ ...settingsForm, flatShippingFee: Number(e.target.value) })}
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
            <div>
              <label className="block text-xs text-zinc-400">Google Maps Embed URL (optional)</label>
              <input
                type="url"
                value={settingsForm.mapEmbedUrl || ''}
                onChange={(e) => setSettingsForm({ ...settingsForm, mapEmbedUrl: e.target.value })}
                placeholder="https://www.google.com/maps/embed?..."
                className="mt-1 w-full rounded-lg border border-white/12 bg-[#0b0b12] px-3 py-2 text-sm text-zinc-100"
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label className="block text-xs text-zinc-400">Instagram URL</label>
                <input
                  type="url"
                  value={settingsForm.instagramUrl || ''}
                  onChange={(e) => setSettingsForm({ ...settingsForm, instagramUrl: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-white/12 bg-[#0b0b12] px-3 py-2 text-xs text-zinc-100"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-400">YouTube URL</label>
                <input
                  type="url"
                  value={settingsForm.youtubeUrl || ''}
                  onChange={(e) => setSettingsForm({ ...settingsForm, youtubeUrl: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-white/12 bg-[#0b0b12] px-3 py-2 text-xs text-zinc-100"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-400">Facebook URL</label>
                <input
                  type="url"
                  value={settingsForm.facebookUrl || ''}
                  onChange={(e) => setSettingsForm({ ...settingsForm, facebookUrl: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-white/12 bg-[#0b0b12] px-3 py-2 text-xs text-zinc-100"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={savingSettings}
              className="rounded-lg bg-[#d4af37] px-5 py-2.5 text-sm font-semibold text-[#0b0b10] hover:bg-[#f0d27a] disabled:opacity-50"
            >
              {savingSettings ? 'Saving…' : 'Save Settings'}
            </button>
          </form>

          {/* Inquiries */}
          <div className="rounded-xl border border-white/10 bg-[#101017] p-6 lg:col-span-5">
            <div className="flex items-center gap-2">
              <MessageSquare className="h-4 w-4 text-[#d4af37]" />
              <h2 className="font-display text-xl font-semibold text-white">Contact Inquiries</h2>
            </div>
            {inquiries.length === 0 ? (
              <p className="mt-6 text-sm text-zinc-500">No contact inquiries yet.</p>
            ) : (
              <ul className="mt-4 space-y-4">
                {inquiries.map((inq) => (
                  <li key={inq.id} className="rounded-lg border border-white/10 bg-[#0b0b12] p-4">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-medium text-white">{inq.name}</p>
                      <select
                        value={inq.status}
                        onChange={async (e) => {
                          const status = e.target.value as 'New' | 'Replied' | 'Closed';
                          await updateInquiryStatus(inq.id, status);
                          setInquiries((prev) => prev.map((x) => (x.id === inq.id ? { ...x, status } : x)));
                        }}
                        className="rounded border border-white/15 bg-[#11111a] px-2 py-0.5 text-[11px] text-zinc-200"
                      >
                        <option value="New">New</option>
                        <option value="Replied">Replied</option>
                        <option value="Closed">Closed</option>
                      </select>
                    </div>
                    <p className="mt-0.5 text-xs text-zinc-400">
                      {inq.email} {inq.phone ? `· ${inq.phone}` : ''}
                    </p>
                    {inq.subject && <p className="mt-2 text-xs font-medium text-[#f0d27a]">{inq.subject}</p>}
                    <p className="mt-1 text-xs leading-relaxed text-zinc-300">{inq.message}</p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      {/* Order Detail Modal */}
      {selectedOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4" role="dialog" aria-modal="true">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-white/12 bg-[#101017] p-6">
            <div className="flex items-start justify-between border-b border-white/10 pb-4">
              <div>
                <p className="font-mono text-sm text-[#f0d27a]">{selectedOrder.orderNumber}</p>
                <h3 className="mt-1 font-display text-xl font-semibold text-white">
                  {selectedOrder.customerName}
                </h3>
              </div>
              <button type="button" onClick={() => setSelectedOrder(null)} className="text-zinc-400 hover:text-white">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="mt-4 space-y-2 text-sm text-zinc-300">
              <p><span className="text-zinc-500">Mobile:</span> {selectedOrder.mobile}</p>
              {selectedOrder.whatsapp && <p><span className="text-zinc-500">WhatsApp:</span> {selectedOrder.whatsapp}</p>}
              <p>
                <span className="text-zinc-500">Address:</span> {selectedOrder.address}, {selectedOrder.city},{' '}
                {selectedOrder.state} - {selectedOrder.pinCode}
              </p>
              {selectedOrder.orderNotes && (
                <p className="rounded-md bg-[#0b0b12] p-3 text-xs text-zinc-300">
                  <strong className="text-zinc-400">Customer Notes:</strong> {selectedOrder.orderNotes}
                </p>
              )}
            </div>
            <div className="mt-6 border-t border-white/10 pt-4">
              <h4 className="text-xs font-semibold tracking-[0.14em] text-zinc-400">Ordered Products</h4>
              {loadingOrderItems ? (
                <Loader2 className="mt-4 h-5 w-5 animate-spin text-[#d4af37]" />
              ) : (
                <ul className="mt-3 divide-y divide-white/10 text-sm">
                  {selectedOrderItems.map((it) => (
                    <li key={it.id} className="flex justify-between gap-4 py-3">
                      <div>
                        <p className="font-medium text-white">
                          {it.quantity} × {it.productName}
                        </p>
                        <p className="text-xs text-zinc-400">
                          {[it.selectedSize, it.selectedColor, it.selectedMaterial].filter(Boolean).join(' · ')}
                        </p>
                        {it.customizationNotes && (
                          <p className="mt-1 text-xs text-[#e6c86e]">Custom: {it.customizationNotes}</p>
                        )}
                      </div>
                      <span className="font-mono text-[#f0d27a] tabular-nums">
                        {formatCurrency(it.lineTotal, config.currencySymbol)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Product Create / Edit Modal */}
      {productModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4" role="dialog" aria-modal="true">
          <form
            onSubmit={handleSaveProduct}
            className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-white/12 bg-[#101017] p-6"
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-4">
              <h3 className="font-display text-xl font-semibold text-white">
                {productForm.id ? 'Edit Product' : 'Add New Product'}
              </h3>
              <button type="button" onClick={() => setProductModalOpen(false)} className="text-zinc-400 hover:text-white">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-5 grid gap-4 sm:grid-cols-2">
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
                <label className="block text-xs text-zinc-400">Category *</label>
                <select
                  value={productForm.categoryId}
                  onChange={(e) => setProductForm({ ...productForm, categoryId: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-white/12 bg-[#0b0b12] px-3 py-2 text-sm text-zinc-100"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-zinc-400">Price *</label>
                  <input
                    type="number"
                    required
                    min={0}
                    value={productForm.price}
                    onChange={(e) => setProductForm({ ...productForm, price: Number(e.target.value) })}
                    className="mt-1 w-full rounded-lg border border-white/12 bg-[#0b0b12] px-3 py-2 font-mono text-sm text-zinc-100"
                  />
                </div>
                <div>
                  <label className="block text-xs text-zinc-400">Stock *</label>
                  <input
                    type="number"
                    required
                    min={0}
                    value={productForm.stock}
                    onChange={(e) => setProductForm({ ...productForm, stock: Number(e.target.value) })}
                    className="mt-1 w-full rounded-lg border border-white/12 bg-[#0b0b12] px-3 py-2 font-mono text-sm text-zinc-100"
                  />
                </div>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs text-zinc-400">Description *</label>
                <textarea
                  rows={3}
                  required
                  value={productForm.description}
                  onChange={(e) => setProductForm({ ...productForm, description: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-white/12 bg-[#0b0b12] px-3 py-2 text-sm text-zinc-100"
                />
              </div>

              <div className="sm:col-span-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs text-zinc-400">Product Image URLs (one per line)</label>
                  <label className="flex cursor-pointer items-center gap-1 text-xs font-medium text-[#f0d27a] hover:underline">
                    <Upload className="h-3.5 w-3.5" />
                    <span>{uploadingAsset ? 'Uploading…' : 'Upload Image'}</span>
                    <input
                      type="file"
                      accept=".jpg,.jpeg,.png,.webp"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (file) handleUploadFile(file, 'image');
                      }}
                    />
                  </label>
                </div>
                <textarea
                  rows={2}
                  value={productForm.imagesText}
                  onChange={(e) => setProductForm({ ...productForm, imagesText: e.target.value })}
                  placeholder="https://... or upload an image"
                  className="mt-1 w-full rounded-lg border border-white/12 bg-[#0b0b12] px-3 py-2 text-xs text-zinc-100"
                />
              </div>

              <div className="sm:col-span-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs text-zinc-400">3D Model File (.GLB, .GLTF, .STL)</label>
                  <label className="flex cursor-pointer items-center gap-1 text-xs font-medium text-[#a78bfa] hover:underline">
                    <Upload className="h-3.5 w-3.5" />
                    <span>{uploadingAsset ? 'Uploading…' : 'Upload 3D Model'}</span>
                    <input
                      type="file"
                      accept=".glb,.gltf,.stl"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (file) handleUploadFile(file, 'model');
                      }}
                    />
                  </label>
                </div>
                <div className="mt-1 grid gap-2 sm:grid-cols-3">
                  <input
                    type="text"
                    value={productForm.modelUrl}
                    onChange={(e) => setProductForm({ ...productForm, modelUrl: e.target.value })}
                    placeholder="Uploaded or HTTPS model URL"
                    className="rounded-lg border border-white/12 bg-[#0b0b12] px-3 py-2 text-xs text-zinc-100 sm:col-span-2"
                  />
                  <select
                    value={productForm.modelFormat}
                    onChange={(e) => setProductForm({ ...productForm, modelFormat: e.target.value as ModelFormat })}
                    className="rounded-lg border border-white/12 bg-[#0b0b12] px-3 py-2 text-xs text-zinc-100"
                  >
                    <option value="procedural">Procedural 3D</option>
                    <option value="glb">GLB</option>
                    <option value="gltf">GLTF</option>
                    <option value="stl">STL</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs text-zinc-400">Sizes (comma separated)</label>
                <input
                  type="text"
                  value={productForm.sizesText}
                  onChange={(e) => setProductForm({ ...productForm, sizesText: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-white/12 bg-[#0b0b12] px-3 py-2 text-xs text-zinc-100"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-400">Colors / Finishes (comma separated)</label>
                <input
                  type="text"
                  value={productForm.colorsText}
                  onChange={(e) => setProductForm({ ...productForm, colorsText: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-white/12 bg-[#0b0b12] px-3 py-2 text-xs text-zinc-100"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs text-zinc-400">Materials (comma separated)</label>
                <input
                  type="text"
                  value={productForm.materialsText}
                  onChange={(e) => setProductForm({ ...productForm, materialsText: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-white/12 bg-[#0b0b12] px-3 py-2 text-xs text-zinc-100"
                />
              </div>

              <div className="flex flex-wrap gap-5 pt-1 text-xs text-zinc-300 sm:col-span-2">
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={productForm.inStock}
                    onChange={(e) => setProductForm({ ...productForm, inStock: e.target.checked })}
                  />
                  In Stock
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={productForm.featured}
                    onChange={(e) => setProductForm({ ...productForm, featured: e.target.checked })}
                  />
                  Featured
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={productForm.bestSeller}
                    onChange={(e) => setProductForm({ ...productForm, bestSeller: e.target.checked })}
                  />
                  Best Seller
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={productForm.newArrival}
                    onChange={(e) => setProductForm({ ...productForm, newArrival: e.target.checked })}
                  />
                  New Arrival
                </label>
              </div>
            </div>

            <div className="mt-6 flex justify-end gap-3 border-t border-white/10 pt-4">
              <button
                type="button"
                onClick={() => setProductModalOpen(false)}
                className="rounded-lg border border-white/15 px-4 py-2 text-xs text-zinc-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingProduct}
                className="rounded-lg bg-[#d4af37] px-5 py-2 text-xs font-semibold text-[#0b0b10] hover:bg-[#f0d27a] disabled:opacity-50"
              >
                {savingProduct ? 'Saving…' : productForm.id ? 'Save Changes' : 'Create Product'}
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
}
