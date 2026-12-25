import { X, Plus, Minus, Trash2, ShoppingBag, ArrowRight } from 'lucide-react';
import type { CartItem } from '../types';
import { ProductMedia } from './ProductMedia';

interface CartDrawerProps {
  open: boolean;
  items: CartItem[];
  currencySymbol: string;
  freeShippingThreshold: number;
  flatShippingFee: number;
  onClose: () => void;
  onUpdateQty: (cartKey: string, delta: number) => void;
  onRemoveItem: (cartKey: string) => void;
  onContinueShopping: () => void;
  onProceedToCheckout: () => void;
}

export function CartDrawer({
  open,
  items,
  onClose,
  onUpdateQty,
  onRemoveItem,
  onContinueShopping,
  onProceedToCheckout,
}: CartDrawerProps) {
  if (!open) return null;

  const totalItems = items.reduce((sum, item) => sum + item.quantity, 0);

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="Shopping cart">
      <div className="fixed inset-0 bg-black/75 backdrop-blur-[2px]" onClick={onClose} />

      <aside className="relative z-10 flex h-full w-full max-w-md flex-col border-l border-white/10 bg-[#0d0d14] shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/10 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <ShoppingBag className="h-5 w-5 text-[#d4af37]" />
            <h2 className="font-display text-lg font-semibold text-white">Your Cart</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-md text-zinc-400 transition-colors hover:bg-white/5 hover:text-white"
            aria-label="Close cart"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {items.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center px-8 text-center">
            <ShoppingBag className="h-10 w-10 text-zinc-600" />
            <p className="mt-4 text-base font-medium text-zinc-200">Your cart is empty</p>
            <p className="mt-1.5 text-sm text-zinc-500">
              Explore our 3D printed idols, lithophanes, miniatures, and custom creations.
            </p>
            <button
              type="button"
              onClick={onContinueShopping}
              className="mt-6 rounded-lg bg-[#d4af37] px-5 py-2.5 text-sm font-semibold text-[#0b0b10] transition-colors hover:bg-[#f0d27a]"
            >
              Explore Collection
            </button>
          </div>
        ) : (
          <>
            <div className="flex-1 overflow-y-auto px-6 py-4">
              <ul className="divide-y divide-white/10">
                {items.map((item) => {
                  const specs = [item.selectedSize, item.selectedColor, item.selectedMaterial]
                    .filter(Boolean)
                    .join(' · ');
                  return (
                    <li key={item.cartKey} className="flex gap-4 py-4">
                      <div className="h-20 w-20 shrink-0 overflow-hidden rounded-lg border border-white/10 bg-[#14141f]">
                        <ProductMedia src={item.imageUrl} alt={item.productName} className="h-full w-full" />
                      </div>
                      <div className="flex min-w-0 flex-1 flex-col">
                        <div className="flex items-start justify-between gap-2">
                          <p className="truncate text-sm font-semibold text-zinc-100">{item.productName}</p>
                          <button
                            type="button"
                            onClick={() => onRemoveItem(item.cartKey)}
                            aria-label={`Remove ${item.productName}`}
                            className="text-zinc-500 transition-colors hover:text-rose-400"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                        {specs && <p className="mt-1 text-xs text-zinc-400">{specs}</p>}
                        {item.customizationNotes && (
                          <p className="mt-1 line-clamp-2 text-xs text-[#e6c86e]/90">
                            Custom: {item.customizationNotes}
                          </p>
                        )}
                        <div className="mt-auto flex items-center justify-between pt-3">
                          <div className="flex items-center rounded-md border border-white/12 bg-white/5">
                            <button
                              type="button"
                              onClick={() => onUpdateQty(item.cartKey, -1)}
                              aria-label="Decrease quantity"
                              className="px-2 py-1 text-zinc-300 hover:text-white"
                            >
                              <Minus className="h-3.5 w-3.5" />
                            </button>
                            <span className="px-2.5 font-mono text-xs text-white tabular-nums">
                              {item.quantity}
                            </span>
                            <button
                              type="button"
                              onClick={() => onUpdateQty(item.cartKey, 1)}
                              aria-label="Increase quantity"
                              className="px-2 py-1 text-zinc-300 hover:text-white"
                            >
                              <Plus className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>

            <div className="border-t border-white/10 bg-[#0a0a10] px-6 py-5">
              <div className="flex justify-between text-sm text-zinc-300">
                <span>Selected Items</span>
                <span className="font-mono font-semibold text-[#f0d27a] tabular-nums">{totalItems}</span>
              </div>
              <p className="mt-2 text-xs text-zinc-500">
                Our studio team will confirm final details and delivery schedule via phone or WhatsApp.
              </p>

              <div className="mt-5 flex flex-col gap-2.5">
                <button
                  type="button"
                  onClick={onProceedToCheckout}
                  className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#d4af37] px-5 py-3 text-sm font-semibold text-[#0b0b10] transition-colors hover:bg-[#f0d27a]"
                >
                  <span>Proceed to Order</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={onContinueShopping}
                  className="w-full rounded-lg border border-white/12 px-5 py-2.5 text-sm font-medium text-zinc-300 transition-colors hover:border-white/25 hover:text-white"
                >
                  Continue Shopping
                </button>
              </div>
            </div>
          </>
        )}
      </aside>
    </div>
  );
}
