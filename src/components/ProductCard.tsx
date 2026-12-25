import { Box, Film, ShoppingBag } from 'lucide-react';
import { computeStockStatus, formatCurrency } from '../lib/supabase';
import type { ProductRecord } from '../types';
import { ProductMedia } from './ProductMedia';

interface ProductCardProps {
  product: ProductRecord;
  currencySymbol?: string;
  onSelect: (product: ProductRecord) => void;
  onQuickAdd: (product: ProductRecord) => void;
}

export function ProductCard({
  product,
  currencySymbol = '₹',
  onSelect,
  onQuickAdd,
}: ProductCardProps) {
  const stockStatus = computeStockStatus(
    product.stock,
    product.lowStockThreshold ?? 5,
    !product.inStock && product.stock > 0,
  );
  const canOrder = stockStatus === 'In Stock' || stockStatus === 'Low Stock';
  const showPrice = product.price > 1;
  const hasDiscount = showPrice && (product.compareAtPrice || 0) > product.price;
  const hasVideo = (product.videos?.length || 0) > 0;

  const stockColor =
    stockStatus === 'In Stock'
      ? 'text-emerald-400'
      : stockStatus === 'Low Stock'
        ? 'text-amber-300'
        : 'text-rose-400';

  return (
    <article className="group flex h-full flex-col overflow-hidden rounded-xl border border-white/10 bg-[#101017] transition-all duration-200 hover:-translate-y-0.5 hover:border-[#d4af37]/40">
      <button
        type="button"
        onClick={() => onSelect(product)}
        className="relative aspect-[4/3] w-full overflow-hidden bg-[#151520] text-left"
        aria-label={`View details for ${product.name}`}
      >
        <ProductMedia
          src={product.images[0]}
          alt={product.name}
          categoryLabel={product.categoryName}
          className="h-full w-full transition-transform duration-300 group-hover:scale-[1.03]"
        />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/75 to-transparent" />
        <div className="absolute bottom-3 left-3 flex items-center gap-3 text-[11px] font-medium text-[#f0d27a]">
          <span className="inline-flex items-center gap-1.5">
            <Box className="h-3.5 w-3.5" />
            <span>3D Preview</span>
          </span>
          {hasVideo && (
            <span className="inline-flex items-center gap-1 text-[#c4b5fd]">
              <Film className="h-3.5 w-3.5" />
              <span>Video</span>
            </span>
          )}
        </div>
      </button>

      <div className="flex flex-1 flex-col p-5">
        {/* Zero-pill quiet metadata */}
        <div className="flex items-center gap-2 text-[12px] text-zinc-400">
          <span className="truncate">{product.categoryName}</span>
          <span aria-hidden="true">·</span>
          <span className={`${stockColor} shrink-0`}>{stockStatus}</span>
        </div>

        <button
          type="button"
          onClick={() => onSelect(product)}
          className="mt-2 text-left text-[16px] font-semibold leading-snug text-zinc-100 transition-colors hover:text-[#f0d27a]"
        >
          {product.name}
        </button>

        {showPrice && (
          <div className="mt-2 flex items-baseline gap-2 font-mono tabular-nums">
            <span className="text-sm font-semibold text-[#f0d27a]">
              {formatCurrency(product.price, currencySymbol)}
            </span>
            {hasDiscount && (
              <span className="text-xs text-zinc-500 line-through">
                {formatCurrency(product.compareAtPrice || 0, currencySymbol)}
              </span>
            )}
          </div>
        )}

        <div className="mt-auto flex items-center justify-between gap-3 pt-5">
          <button
            type="button"
            onClick={() => onSelect(product)}
            className="text-xs font-medium text-zinc-400 transition-colors hover:text-[#f0d27a]"
          >
            View Details →
          </button>

          <button
            type="button"
            disabled={!canOrder}
            onClick={() => onQuickAdd(product)}
            className="flex items-center gap-1.5 rounded-lg border border-[#d4af37]/40 bg-[#d4af37]/10 px-3.5 py-2 text-xs font-medium text-[#f0d27a] transition-colors hover:border-[#f0d27a] hover:bg-[#d4af37] hover:text-[#0b0b10] disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap shrink-0"
          >
            <ShoppingBag className="h-3.5 w-3.5" />
            <span>{canOrder ? 'Add' : 'Out of Stock'}</span>
          </button>
        </div>
      </div>
    </article>
  );
}
