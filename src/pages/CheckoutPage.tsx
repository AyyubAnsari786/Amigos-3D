import { useRef, useState } from 'react';
import { ArrowLeft, Loader2, ShieldCheck } from 'lucide-react';
import { submitOrderToDatabase } from '../lib/storeService';
import { ProductMedia } from '../components/ProductMedia';
import type { CartItem, ConfirmedOrderSummary, SiteConfig } from '../types';

interface CheckoutPageProps {
  items: CartItem[];
  config: SiteConfig;
  onBack: () => void;
  onOrderConfirmed: (summary: ConfirmedOrderSummary) => void;
}

export function CheckoutPage({ items, config, onBack, onOrderConfirmed }: CheckoutPageProps) {
  const [customerName, setCustomerName] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [mobile, setMobile] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [state, setState] = useState('');
  const [pinCode, setPinCode] = useState('');
  const [orderNotes, setOrderNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submitLockRef = useRef(false);

  const itemCount = items.reduce((s, i) => s + i.quantity, 0);
  // Keep valid numeric totals internally to satisfy deployed database schema rules
  const internalSubtotal = Math.max(1, items.reduce((sum, item) => sum + Math.max(1, item.unitPrice) * item.quantity, 0));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitLockRef.current || submitting) return;
    if (items.length === 0) {
      setError('Your cart is empty. Please add a product before placing an order.');
      return;
    }

    const cleanName = customerName.trim();
    const cleanEmail = customerEmail.trim().toLowerCase();
    const cleanMobile = mobile.trim();
    const cleanAddress = address.trim();
    const cleanCity = city.trim();
    const cleanState = state.trim();
    const cleanPin = pinCode.trim();

    if (cleanName.length < 2) return setError('Please enter your full name.');
    if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return setError('Please enter a valid email address or leave it blank.');
    }
    if (cleanMobile.replace(/[^0-9]/g, '').length < 7) {
      return setError('Please enter a valid mobile number.');
    }
    if (cleanAddress.length < 8) return setError('Please provide your complete delivery address.');
    if (cleanCity.length < 2 || cleanState.length < 2) {
      return setError('Please enter both your city and state.');
    }
    if (cleanPin.length < 4 || cleanPin.length > 12) {
      return setError('Please enter a valid postal / PIN code.');
    }

    setError(null);
    setSubmitting(true);
    submitLockRef.current = true;

    try {
      const normalizedItems = items.map((item) => ({
        ...item,
        unitPrice: Math.max(1, item.unitPrice || 1),
      }));

      const result = await submitOrderToDatabase({
        customerName: cleanName,
        customerEmail: cleanEmail || undefined,
        mobile: cleanMobile,
        whatsapp: whatsapp.trim() || undefined,
        address: cleanAddress,
        city: cleanCity,
        state: cleanState,
        pinCode: cleanPin,
        orderNotes: orderNotes.trim() || undefined,
        items: normalizedItems,
        subtotal: internalSubtotal,
        shippingFee: 0,
        totalAmount: internalSubtotal,
        currencySymbol: config.currencySymbol,
      });

      onOrderConfirmed({
        orderNumber: result.orderNumber,
        customerName: cleanName,
        customerEmail: cleanEmail || undefined,
        mobile: cleanMobile,
        totalAmount: internalSubtotal,
        currencySymbol: config.currencySymbol,
        emailStatus: result.emailStatus,
        customerEmailStatus: result.customerEmailStatus,
        itemCount,
        city: cleanCity,
        items: [...items],
      });
    } catch (err) {
      console.error('Order submission error:', err);
      setError(
        'Could not save your order right now. Please double-check your details and try again.',
      );
      submitLockRef.current = false;
    } finally {
      setSubmitting(false);
    }
  };

  if (items.length === 0) {
    return (
      <section className="mx-auto max-w-xl px-6 py-20 text-center">
        <h1 className="font-display text-3xl font-semibold text-white">No items in your cart</h1>
        <p className="mt-3 text-sm text-zinc-400">
          Add one of our 3D printed sculptures or a custom creation before proceeding to checkout.
        </p>
        <button
          type="button"
          onClick={onBack}
          className="mt-6 rounded-lg bg-[#d4af37] px-6 py-3 text-sm font-semibold text-[#0b0b10] hover:bg-[#f0d27a]"
        >
          Return to Store
        </button>
      </section>
    );
  }

  return (
    <section className="mx-auto max-w-[1200px] px-6 py-12 md:px-10 md:py-16">
      <button
        type="button"
        onClick={onBack}
        className="mb-8 inline-flex items-center gap-2 text-sm text-zinc-400 transition-colors hover:text-[#f0d27a]"
      >
        <ArrowLeft className="h-4 w-4" />
        <span>Back to Collection</span>
      </button>

      <div className="mb-10 border-b border-white/10 pb-6">
        <p className="text-xs font-medium tracking-[0.18em] text-[#d4af37]">Order Form</p>
        <h1 className="mt-2 font-display text-3xl font-semibold text-white">Complete Your Order</h1>
      </div>

      <div className="grid gap-10 lg:grid-cols-12">
        {/* Customer Form */}
        <form onSubmit={handleSubmit} className="space-y-6 rounded-xl border border-white/10 bg-[#101017] p-6 md:p-8 lg:col-span-7">
          <h2 className="font-display text-xl font-semibold text-white">Delivery Information</h2>

          <div className="grid gap-5 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label htmlFor="chk-name" className="block text-xs font-medium text-zinc-400">
                Full Name *
              </label>
              <input
                id="chk-name"
                type="text"
                required
                minLength={2}
                maxLength={120}
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="Enter your full name"
                className="mt-1.5 w-full rounded-lg border border-white/12 bg-[#0c0c13] px-3.5 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-[#d4af37]/60 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="chk-mobile" className="block text-xs font-medium text-zinc-400">
                Mobile Number *
              </label>
              <input
                id="chk-mobile"
                type="tel"
                required
                minLength={7}
                maxLength={24}
                value={mobile}
                onChange={(e) => setMobile(e.target.value)}
                placeholder="+91 98XXXXXXXX"
                className="mt-1.5 w-full rounded-lg border border-white/12 bg-[#0c0c13] px-3.5 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-[#d4af37]/60 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="chk-wa" className="block text-xs font-medium text-zinc-400">
                WhatsApp Number (Optional)
              </label>
              <input
                id="chk-wa"
                type="tel"
                maxLength={24}
                value={whatsapp}
                onChange={(e) => setWhatsapp(e.target.value)}
                placeholder="Same as mobile if blank"
                className="mt-1.5 w-full rounded-lg border border-white/12 bg-[#0c0c13] px-3.5 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-[#d4af37]/60 focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="chk-email" className="block text-xs font-medium text-zinc-400">
                Email Address (Optional — for order confirmation)
              </label>
              <input
                id="chk-email"
                type="email"
                maxLength={160}
                value={customerEmail}
                onChange={(e) => setCustomerEmail(e.target.value)}
                placeholder="you@example.com"
                className="mt-1.5 w-full rounded-lg border border-white/12 bg-[#0c0c13] px-3.5 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-[#d4af37]/60 focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="chk-address" className="block text-xs font-medium text-zinc-400">
                Complete Delivery Address *
              </label>
              <textarea
                id="chk-address"
                required
                rows={3}
                minLength={8}
                maxLength={400}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Flat / House No., Building, Street, Landmark"
                className="mt-1.5 w-full rounded-lg border border-white/12 bg-[#0c0c13] px-3.5 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-[#d4af37]/60 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="chk-city" className="block text-xs font-medium text-zinc-400">
                City *
              </label>
              <input
                id="chk-city"
                type="text"
                required
                minLength={2}
                maxLength={80}
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-white/12 bg-[#0c0c13] px-3.5 py-2.5 text-sm text-zinc-100 focus:border-[#d4af37]/60 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="chk-state" className="block text-xs font-medium text-zinc-400">
                State *
              </label>
              <input
                id="chk-state"
                type="text"
                required
                minLength={2}
                maxLength={80}
                value={state}
                onChange={(e) => setState(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-white/12 bg-[#0c0c13] px-3.5 py-2.5 text-sm text-zinc-100 focus:border-[#d4af37]/60 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="chk-pin" className="block text-xs font-medium text-zinc-400">
                PIN Code *
              </label>
              <input
                id="chk-pin"
                type="text"
                required
                minLength={4}
                maxLength={12}
                value={pinCode}
                onChange={(e) => setPinCode(e.target.value)}
                placeholder="400050"
                className="mt-1.5 w-full rounded-lg border border-white/12 bg-[#0c0c13] px-3.5 py-2.5 font-mono text-sm text-zinc-100 focus:border-[#d4af37]/60 focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="chk-notes" className="block text-xs font-medium text-zinc-400">
                Order Notes (Optional)
              </label>
              <textarea
                id="chk-notes"
                rows={2}
                maxLength={1000}
                value={orderNotes}
                onChange={(e) => setOrderNotes(e.target.value)}
                placeholder="Delivery preferences, gift message, or festival deadline…"
                className="mt-1.5 w-full rounded-lg border border-white/12 bg-[#0c0c13] px-3.5 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-[#d4af37]/60 focus:outline-none"
              />
            </div>
          </div>

          {error && (
            <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#d4af37] px-6 py-3.5 text-sm font-semibold text-[#0b0b10] transition-colors hover:bg-[#f0d27a] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Placing Order…</span>
              </>
            ) : (
              <span>Place Order ({itemCount} {itemCount === 1 ? 'Item' : 'Items'})</span>
            )}
          </button>

          <div className="flex items-center gap-2 text-xs text-zinc-500">
            <ShieldCheck className="h-4 w-4 shrink-0 text-[#d4af37]/80" />
            <span>Your contact details are kept private and shared only with our studio to fulfill your order.</span>
          </div>
        </form>

        {/* Order Summary (no price rows) */}
        <aside className="rounded-xl border border-white/10 bg-[#0d0d14] p-6 md:p-7 lg:col-span-5 lg:self-start">
          <h2 className="font-display text-xl font-semibold text-white">Order Summary</h2>
          <ul className="mt-5 divide-y divide-white/10">
            {items.map((item) => (
              <li key={item.cartKey} className="flex gap-3.5 py-4">
                <div className="h-16 w-16 shrink-0 overflow-hidden rounded-md border border-white/10 bg-[#14141f]">
                  <ProductMedia src={item.imageUrl} alt={item.productName} className="h-full w-full" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-zinc-100">{item.productName}</p>
                  <p className="mt-0.5 text-xs text-zinc-400">
                    Qty {item.quantity} · {item.selectedSize} · {item.selectedColor}
                  </p>
                  <p className="mt-0.5 text-xs text-zinc-500">{item.selectedMaterial}</p>
                  {item.customizationNotes && (
                    <p className="mt-1 text-xs text-[#e6c86e]/90">Custom: {item.customizationNotes}</p>
                  )}
                </div>
              </li>
            ))}
          </ul>

          <div className="mt-4 border-t border-white/10 pt-4 text-sm">
            <div className="flex justify-between font-semibold text-white">
              <span>Total Items</span>
              <span className="font-mono text-[#f0d27a] tabular-nums">{itemCount}</span>
            </div>
          </div>
          <p className="mt-4 text-xs leading-relaxed text-zinc-500">
            Final confirmation and dispatch schedule will be shared directly by our studio team via
            phone or WhatsApp after receiving your order.
          </p>
        </aside>
      </div>
    </section>
  );
}
