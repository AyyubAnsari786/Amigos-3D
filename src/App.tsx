import { useEffect, useState, useCallback } from 'react';
import { type User } from '@supabase/supabase-js';
import { supabase, testSupabaseConnection, updateUserPassword } from './lib/supabase';
import { fetchCategories, fetchProducts, fetchSiteConfig, subscribeToCatalogChanges } from './lib/storeService';
import { DEFAULT_CATEGORIES, DEFAULT_PRODUCTS, DEFAULT_SITE_CONFIG } from './data/catalog';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Navbar } from './components/Navbar';
import { Footer } from './components/Footer';
import { CartDrawer } from './components/CartDrawer';
import { HomePage } from './pages/HomePage';
import { CollectionPage } from './pages/CollectionPage';
import { ProductDetailPage } from './pages/ProductDetailPage';
import { CustomizePage } from './pages/CustomizePage';
import { CheckoutPage } from './pages/CheckoutPage';
import { ConfirmationPage } from './pages/ConfirmationPage';
import { AboutPage } from './pages/AboutPage';
import { ContactPage } from './pages/ContactPage';
import { AdminDashboardPage } from './pages/AdminDashboardPage';
import type {
  CartItem,
  CategoryRecord,
  ConfirmedOrderSummary,
  PageRoute,
  ProductRecord,
  SiteConfig,
} from './types';

const CART_STORAGE_KEY = 'amigos_3d_cart_v1';

function loadInitialCart(): CartItem[] {
  try {
    const raw = window.localStorage.getItem(CART_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export default function App() {
  const [route, setRoute] = useState<PageRoute>('home');
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('all');
  const [selectedProduct, setSelectedProduct] = useState<ProductRecord | null>(null);
  const [confirmedOrder, setConfirmedOrder] = useState<ConfirmedOrderSummary | null>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const [cart, setCart] = useState<CartItem[]>(loadInitialCart);

  const [config, setConfig] = useState<SiteConfig>(DEFAULT_SITE_CONFIG);
  const [categories, setCategories] = useState<CategoryRecord[]>(DEFAULT_CATEGORIES);
  const [products, setProducts] = useState<ProductRecord[]>(DEFAULT_PRODUCTS);
  const [dbHasProducts, setDbHasProducts] = useState(false);

  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [recoveryOpen, setRecoveryOpen] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [recoveryMessage, setRecoveryMessage] = useState<string | null>(null);

  const refreshStoreData = useCallback(async () => {
    const [cfg, cats, prods] = await Promise.all([
      fetchSiteConfig(),
      fetchCategories(false),
      fetchProducts(),
    ]);
    setConfig(cfg);
    if (cats.length > 0) setCategories(cats);
    if (prods.length > 0) {
      setProducts(prods);
      setDbHasProducts(true);
    } else {
      setDbHasProducts(false);
    }
  }, []);

  useEffect(() => {
    testSupabaseConnection();
    refreshStoreData();

    const unsubRealtime = subscribeToCatalogChanges(() => {
      refreshStoreData();
    });

    if (!supabase) {
      setAuthReady(true);
      return unsubRealtime;
    }

    supabase.auth.getSession().then(({ data }) => {
      setUser(data.session?.user ?? null);
      setAuthReady(true);
    });

    const { data: authListener } = supabase.auth.onAuthStateChange((event, session) => {
      setUser(session?.user ?? null);
      setAuthReady(true);
      if (event === 'PASSWORD_RECOVERY') {
        setRecoveryOpen(true);
        setRecoveryMessage(null);
      }
    });

    return () => {
      unsubRealtime();
      authListener.subscription.unsubscribe();
    };
  }, [refreshStoreData]);

  const handlePasswordRecoverySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setRecoveryMessage(null);
    if (newPassword.length < 8) {
      setRecoveryMessage('Password must be at least 8 characters.');
      return;
    }
    const { error } = await updateUserPassword(newPassword);
    if (error) {
      setRecoveryMessage(error.message);
      return;
    }
    setNewPassword('');
    setRecoveryOpen(false);
  };

  useEffect(() => {
    try {
      window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } catch {
      // ignore storage quota failures
    }
  }, [cart]);

  const navigate = (nextRoute: PageRoute, categoryId?: string) => {
    if (categoryId) {
      setSelectedCategoryId(categoryId);
    } else if (nextRoute === 'collection' && !categoryId) {
      setSelectedCategoryId('all');
    }
    setRoute(nextRoute);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectProduct = (product: ProductRecord) => {
    setSelectedProduct(product);
    setRoute('product');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const addItemToCart = (entry: Omit<CartItem, 'cartKey'>, openDrawer = true) => {
    const cartKey = [
      entry.productId,
      entry.selectedSize,
      entry.selectedColor,
      entry.selectedMaterial,
      entry.customizationNotes.slice(0, 60),
    ].join('|');

    setCart((prev) => {
      const existing = prev.find((i) => i.cartKey === cartKey);
      if (existing) {
        return prev.map((i) =>
          i.cartKey === cartKey ? { ...i, quantity: Math.min(200, i.quantity + entry.quantity) } : i,
        );
      }
      return [...prev, { ...entry, cartKey }];
    });
    if (openDrawer) setCartOpen(true);
  };

  const handleQuickAdd = (product: ProductRecord) => {
    addItemToCart({
      productId: product.id,
      productName: product.name,
      imageUrl: product.images[0] || '',
      unitPrice: product.price,
      quantity: 1,
      selectedSize: product.sizes[0] || 'Standard',
      selectedColor: product.colors[0] || 'Standard',
      selectedMaterial: product.materials[0] || 'SLA Resin',
      customizationNotes: '',
    });
  };

  const handleUpdateCartQty = (cartKey: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) =>
          item.cartKey === cartKey ? { ...item, quantity: item.quantity + delta } : item,
        )
        .filter((item) => item.quantity > 0),
    );
  };

  const handleRemoveCartItem = (cartKey: string) => {
    setCart((prev) => prev.filter((item) => item.cartKey !== cartKey));
  };

  const cartCount = cart.reduce((sum, item) => sum + item.quantity, 0);

  const relatedProducts = selectedProduct
    ? products
        .filter((p) => p.id !== selectedProduct.id)
        .sort(
          (a, b) =>
            Number(b.categoryId === selectedProduct.categoryId) -
            Number(a.categoryId === selectedProduct.categoryId),
        )
        .slice(0, 3)
    : [];

  return (
    <ErrorBoundary>
      <div className="flex min-h-screen flex-col bg-[#07070b] text-[#f4f3ef]">
        <Navbar
          activeRoute={route}
          cartCount={cartCount}
          announcementText={config.announcementText}
          onNavigate={navigate}
          onOpenCart={() => setCartOpen(true)}
        />

        <main className="flex-1">
          {route === 'home' && (
            <HomePage
              config={config}
              categories={categories}
              products={products}
              onNavigate={navigate}
              onSelectProduct={handleSelectProduct}
              onQuickAdd={handleQuickAdd}
            />
          )}

          {route === 'collection' && (
            <CollectionPage
              key={selectedCategoryId}
              categories={categories}
              products={products}
              currencySymbol={config.currencySymbol}
              initialCategoryId={selectedCategoryId}
              onSelectProduct={handleSelectProduct}
              onQuickAdd={handleQuickAdd}
            />
          )}

          {route === 'product' && selectedProduct && (
            <ProductDetailPage
              key={selectedProduct.id}
              product={selectedProduct}
              relatedProducts={relatedProducts}
              currencySymbol={config.currencySymbol}
              onBack={() => navigate('collection')}
              onAddToCart={(opts) =>
                addItemToCart({
                  productId: opts.product.id,
                  productName: opts.product.name,
                  imageUrl: opts.product.images[0] || '',
                  unitPrice: opts.product.price,
                  quantity: opts.quantity,
                  selectedSize: opts.selectedSize,
                  selectedColor: opts.selectedColor,
                  selectedMaterial: opts.selectedMaterial,
                  customizationNotes: opts.customizationNotes,
                })
              }
              onBuyNow={(opts) => {
                addItemToCart(
                  {
                    productId: opts.product.id,
                    productName: opts.product.name,
                    imageUrl: opts.product.images[0] || '',
                    unitPrice: opts.product.price,
                    quantity: opts.quantity,
                    selectedSize: opts.selectedSize,
                    selectedColor: opts.selectedColor,
                    selectedMaterial: opts.selectedMaterial,
                    customizationNotes: opts.customizationNotes,
                  },
                  false,
                );
                navigate('checkout');
              }}
              onSelectProduct={handleSelectProduct}
              onQuickAdd={handleQuickAdd}
            />
          )}

          {route === 'customize' && (
            <CustomizePage
              currencySymbol={config.currencySymbol}
              onAddCustomToCart={(entry) => addItemToCart(entry, true)}
            />
          )}

          {route === 'checkout' && (
            <CheckoutPage
              items={cart}
              config={config}
              onBack={() => navigate('collection')}
              onOrderConfirmed={(summary) => {
                setConfirmedOrder(summary);
                setCart([]);
                navigate('confirmation');
              }}
            />
          )}

          {route === 'confirmation' && confirmedOrder && (
            <ConfirmationPage
              order={confirmedOrder}
              config={config}
              onNavigate={navigate}
            />
          )}

          {route === 'about' && <AboutPage onNavigate={navigate} />}

          {route === 'contact' && <ContactPage config={config} />}

          {route === 'admin' && (
            <AdminDashboardPage
              authReady={authReady}
              user={user}
              categories={categories}
              products={products}
              config={config}
              dbHasProducts={dbHasProducts}
              onRefreshStoreData={refreshStoreData}
            />
          )}
        </main>

        <Footer config={config} onNavigate={navigate} />

        <CartDrawer
          open={cartOpen}
          items={cart}
          currencySymbol={config.currencySymbol}
          freeShippingThreshold={config.freeShippingThreshold}
          flatShippingFee={config.flatShippingFee}
          onClose={() => setCartOpen(false)}
          onUpdateQty={handleUpdateCartQty}
          onRemoveItem={handleRemoveCartItem}
          onContinueShopping={() => {
            setCartOpen(false);
            navigate('collection');
          }}
          onProceedToCheckout={() => {
            setCartOpen(false);
            navigate('checkout');
          }}
        />

        {recoveryOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
            <form
              onSubmit={handlePasswordRecoverySubmit}
              className="w-full max-w-sm rounded-xl border border-white/15 bg-[#101017] p-6"
            >
              <h2 className="font-display text-xl font-semibold text-white">Set New Password</h2>
              <p className="mt-1 text-xs text-zinc-400">
                Enter a new password (at least 8 characters) to complete recovery.
              </p>
              <input
                type="password"
                required
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="New password"
                className="mt-4 w-full rounded-lg border border-white/12 bg-[#0b0b12] px-3 py-2.5 text-sm text-zinc-100 focus:border-[#d4af37]/60 focus:outline-none"
              />
              {recoveryMessage && <p className="mt-2 text-xs text-rose-400">{recoveryMessage}</p>}
              <div className="mt-5 flex gap-2">
                <button
                  type="submit"
                  className="flex-1 rounded-lg bg-[#d4af37] px-4 py-2 text-sm font-semibold text-[#0b0b10] hover:bg-[#f0d27a]"
                >
                  Update Password
                </button>
                <button
                  type="button"
                  onClick={() => setRecoveryOpen(false)}
                  className="rounded-lg border border-white/15 px-4 py-2 text-sm text-zinc-300 hover:border-white/30"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </ErrorBoundary>
  );
}
