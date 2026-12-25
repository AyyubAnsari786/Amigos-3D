import { useState } from 'react';
import { ArrowLeft, Box, Film, Image as ImageIcon, Minus, Plus, ShoppingBag, Check } from 'lucide-react';
import { computeStockStatus, formatCurrency } from '../lib/supabase';
import { ModelViewer3D } from '../three/ModelViewer3D';
import { ProductMedia } from '../components/ProductMedia';
import { ProductCard } from '../components/ProductCard';
import type { ProductRecord } from '../types';

interface ProductDetailPageProps {
  product: ProductRecord;
  relatedProducts: ProductRecord[];
  currencySymbol: string;
  onBack: () => void;
  onAddToCart: (options: {
    product: ProductRecord;
    quantity: number;
    selectedSize: string;
    selectedColor: string;
    selectedMaterial: string;
    customizationNotes: string;
  }) => void;
  onBuyNow: (options: {
    product: ProductRecord;
    quantity: number;
    selectedSize: string;
    selectedColor: string;
    selectedMaterial: string;
    customizationNotes: string;
  }) => void;
  onSelectProduct: (product: ProductRecord) => void;
  onQuickAdd: (product: ProductRecord) => void;
}

export function ProductDetailPage({
  product,
  relatedProducts,
  currencySymbol,
  onBack,
  onAddToCart,
  onBuyNow,
  onSelectProduct,
  onQuickAdd,
}: ProductDetailPageProps) {
  const hasPhoto = product.images.length > 0 && Boolean(product.images[0]);
  const videos = (product.videos || []).filter(Boolean);
  const hasVideo = videos.length > 0;
  const [viewMode, setViewMode] = useState<'3d' | 'photo' | 'video'>(hasPhoto ? 'photo' : hasVideo ? 'video' : '3d');
  const [selectedImageIdx, setSelectedImageIdx] = useState(0);
  const [selectedVideoIdx, setSelectedVideoIdx] = useState(0);
  const [selectedSize, setSelectedSize] = useState(product.sizes[0] || 'Standard');
  const [selectedColor, setSelectedColor] = useState(product.colors[0] || 'Antique Gold');
  const [selectedMaterial, setSelectedMaterial] = useState(product.materials[0] || 'SLA Resin');
  const [quantity, setQuantity] = useState(1);
  const [customizationNotes, setCustomizationNotes] = useState('');
  const [addedFeedback, setAddedFeedback] = useState(false);

  const stockStatus = computeStockStatus(
    product.stock,
    product.lowStockThreshold ?? 5,
    !product.inStock && product.stock > 0,
  );
  const canOrder = stockStatus === 'In Stock' || stockStatus === 'Low Stock';
  const maxOrderQty = Math.max(1, Math.min(50, product.stock || 1));
  const showPrice = product.price > 1;
  const hasDiscount = showPrice && (product.compareAtPrice || 0) > product.price;
  const customSpecEntries = Object.entries(product.specifications || {}).filter(
    ([k, v]) => k.trim() && v.trim(),
  );

  const payload = {
    product,
    quantity: Math.min(quantity, maxOrderQty),
    selectedSize,
    selectedColor,
    selectedMaterial,
    customizationNotes: customizationNotes.trim(),
  };

  const handleAdd = () => {
    if (!canOrder) return;
    onAddToCart(payload);
    setAddedFeedback(true);
    window.setTimeout(() => setAddedFeedback(false), 1800);
  };

  const stockTextClass =
    stockStatus === 'In Stock'
      ? 'text-emerald-400'
      : stockStatus === 'Low Stock'
        ? 'text-amber-300'
        : 'text-rose-400';

  return (
    <section className="mx-auto max-w-[1280px] px-6 py-10 md:px-10 md:py-14">
      <button
        type="button"
        onClick={onBack}
        className="mb-8 inline-flex items-center gap-2 text-sm text-zinc-400 transition-colors hover:text-[#f0d27a]"
      >
        <ArrowLeft className="h-4 w-4" />
        <span>Back to Collection</span>
      </button>

      <div className="grid gap-10 lg:grid-cols-12">
        {/* Left Gallery, WEBM Video & Interactive 3D Viewport */}
        <div className="lg:col-span-7">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            {hasPhoto && (
              <button
                type="button"
                onClick={() => setViewMode('photo')}
                className={`flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  viewMode === 'photo'
                    ? 'bg-[#d4af37] text-[#0b0b10]'
                    : 'border border-white/12 bg-[#101018] text-zinc-300 hover:text-white'
                }`}
              >
                <ImageIcon className="h-3.5 w-3.5" />
                <span>Studio Photos</span>
              </button>
            )}
            {hasVideo && (
              <button
                type="button"
                onClick={() => setViewMode('video')}
                className={`flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  viewMode === 'video'
                    ? 'bg-[#d4af37] text-[#0b0b10]'
                    : 'border border-white/12 bg-[#101018] text-zinc-300 hover:text-white'
                }`}
              >
                <Film className="h-3.5 w-3.5" />
                <span>Video ({videos.length})</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setViewMode('3d')}
              className={`flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                viewMode === '3d'
                  ? 'bg-[#d4af37] text-[#0b0b10]'
                  : 'border border-white/12 bg-[#101018] text-zinc-300 hover:text-white'
              }`}
            >
              <Box className="h-3.5 w-3.5" />
              <span>Interactive 3D View</span>
            </button>
          </div>

          {viewMode === '3d' ? (
            <ModelViewer3D
              modelUrl={product.modelUrl}
              modelFormat={product.modelFormat}
              proceduralType={product.proceduralType || 'lotus'}
              label={`3D model preview for ${product.name}`}
              heightClass="h-[420px] md:h-[520px]"
            />
          ) : viewMode === 'video' && hasVideo ? (
            <div className="overflow-hidden rounded-xl border border-white/10 bg-[#101017]">
              <video
                key={videos[selectedVideoIdx]}
                src={videos[selectedVideoIdx]}
                controls
                playsInline
                preload="metadata"
                className="aspect-video w-full bg-black object-contain"
              />
              {videos.length > 1 && (
                <div className="flex flex-wrap gap-2 border-t border-white/10 p-3">
                  {videos.map((vUrl, idx) => (
                    <button
                      key={`${vUrl}-${idx}`}
                      type="button"
                      onClick={() => setSelectedVideoIdx(idx)}
                      className={`rounded-md border px-3 py-1.5 text-xs transition-colors ${
                        selectedVideoIdx === idx
                          ? 'border-[#d4af37] bg-[#d4af37]/15 text-[#f0d27a]'
                          : 'border-white/12 text-zinc-300 hover:border-white/30'
                      }`}
                    >
                      Clip {idx + 1}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="overflow-hidden rounded-xl border border-white/10 bg-[#101017]">
              <div className="aspect-[4/3] w-full">
                <ProductMedia
                  src={product.images[selectedImageIdx]}
                  alt={product.name}
                  categoryLabel={product.categoryName}
                  className="h-full w-full"
                />
              </div>
              {product.images.length > 1 && (
                <div className="flex gap-2.5 overflow-x-auto border-t border-white/10 p-3">
                  {product.images.map((img, idx) => (
                    <button
                      key={`${img}-${idx}`}
                      type="button"
                      onClick={() => setSelectedImageIdx(idx)}
                      className={`h-16 w-20 shrink-0 overflow-hidden rounded-md border transition-colors ${
                        selectedImageIdx === idx ? 'border-[#d4af37]' : 'border-white/10 opacity-70 hover:opacity-100'
                      }`}
                    >
                      <ProductMedia src={img} alt={`${product.name} angle ${idx + 1}`} className="h-full w-full" />
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Product specifications */}
          <div className="mt-8 grid grid-cols-2 gap-6 border-t border-white/10 pt-6 text-sm sm:grid-cols-3">
            <div>
              <p className="text-xs text-zinc-500">Dimensions</p>
              <p className="mt-1 text-zinc-200">{product.dimensions || 'Custom scaled'}</p>
            </div>
            <div>
              <p className="text-xs text-zinc-500">Approx. Weight</p>
              <p className="mt-1 font-mono text-zinc-200 tabular-nums">
                {product.weightGrams ? `${product.weightGrams} g` : 'Made to order'}
              </p>
            </div>
            <div>
              <p className="text-xs text-zinc-500">Dispatch Lead Time</p>
              <p className="mt-1 text-zinc-200">{product.leadTimeDays || '4–6 business days'}</p>
            </div>
            {customSpecEntries.map(([label, val]) => (
              <div key={label}>
                <p className="text-xs text-zinc-500">{label}</p>
                <p className="mt-1 text-zinc-200">{val}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Right Contiguous Purchase Module */}
        <div className="lg:col-span-5">
          <div className="rounded-xl border border-white/10 bg-[#101017] p-6 md:p-7">
            <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400">
              <span>{product.categoryName}</span>
              <span aria-hidden="true">·</span>
              <span className={stockTextClass}>
                {stockStatus}
                {stockStatus === 'Low Stock' && product.stock > 0 ? ` (${product.stock} left)` : ''}
              </span>
              {product.sku && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono text-zinc-500">SKU: {product.sku}</span>
                </>
              )}
            </div>

            <h1 className="mt-3 font-display text-2xl font-semibold leading-tight text-white md:text-3xl">
              {product.name}
            </h1>

            {showPrice && (
              <div className="mt-3 flex items-baseline gap-3 font-mono tabular-nums">
                <span className="text-2xl font-semibold text-[#f0d27a]">
                  {formatCurrency(product.price, currencySymbol)}
                </span>
                {hasDiscount && (
                  <span className="text-sm text-zinc-500 line-through">
                    {formatCurrency(product.compareAtPrice || 0, currencySymbol)}
                  </span>
                )}
              </div>
            )}

            <p className="mt-4 text-sm leading-relaxed text-zinc-300">{product.description}</p>

            {(product.tags?.length || 0) > 0 && (
              <p className="mt-3 text-xs text-zinc-500">
                Tags: <span className="text-zinc-300">{product.tags!.join(', ')}</span>
              </p>
            )}

            <div className="mt-6 space-y-5 border-t border-white/10 pt-6">
              {/* Size */}
              {product.sizes.length > 0 && (
                <div>
                  <label className="block text-xs font-medium text-zinc-400">Size</label>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {product.sizes.map((size) => (
                      <button
                        key={size}
                        type="button"
                        onClick={() => setSelectedSize(size)}
                        className={`rounded-lg px-3.5 py-2 text-xs font-medium transition-colors ${
                          selectedSize === size
                            ? 'bg-[#d4af37] text-[#0b0b10]'
                            : 'border border-white/12 bg-white/5 text-zinc-200 hover:border-white/30'
                        }`}
                      >
                        {size}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Color */}
              {product.colors.length > 0 && (
                <div>
                  <label className="block text-xs font-medium text-zinc-400">Finish / Color</label>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {product.colors.map((color) => (
                      <button
                        key={color}
                        type="button"
                        onClick={() => setSelectedColor(color)}
                        className={`rounded-lg px-3.5 py-2 text-xs font-medium transition-colors ${
                          selectedColor === color
                            ? 'border border-[#d4af37] bg-[#d4af37]/15 text-[#f0d27a]'
                            : 'border border-white/12 bg-white/5 text-zinc-200 hover:border-white/30'
                        }`}
                      >
                        {color}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Material */}
              {product.materials.length > 0 && (
                <div>
                  <label htmlFor="material-select" className="block text-xs font-medium text-zinc-400">
                    Material
                  </label>
                  <select
                    id="material-select"
                    value={selectedMaterial}
                    onChange={(e) => setSelectedMaterial(e.target.value)}
                    className="mt-2 w-full rounded-lg border border-white/12 bg-[#0c0c13] px-3.5 py-2.5 text-sm text-zinc-100 focus:border-[#d4af37]/60 focus:outline-none"
                  >
                    {product.materials.map((mat) => (
                      <option key={mat} value={mat}>
                        {mat}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Customization notes */}
              <div>
                <label htmlFor="custom-notes" className="block text-xs font-medium text-zinc-400">
                  Customization Instructions (Optional)
                </label>
                <textarea
                  id="custom-notes"
                  rows={2}
                  maxLength={600}
                  value={customizationNotes}
                  onChange={(e) => setCustomizationNotes(e.target.value)}
                  placeholder="Engraved name, preferred base shade, gift note…"
                  className="mt-2 w-full rounded-lg border border-white/12 bg-[#0c0c13] px-3.5 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-[#d4af37]/60 focus:outline-none"
                />
              </div>

              {/* Quantity & Actions */}
              <div className="flex items-center gap-3 pt-1">
                <div className="flex items-center rounded-lg border border-white/12 bg-[#0c0c13]">
                  <button
                    type="button"
                    disabled={!canOrder}
                    onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                    aria-label="Decrease quantity"
                    className="px-3 py-2.5 text-zinc-300 hover:text-white disabled:opacity-40"
                  >
                    <Minus className="h-4 w-4" />
                  </button>
                  <span className="w-8 text-center font-mono text-sm text-white tabular-nums">
                    {canOrder ? Math.min(quantity, maxOrderQty) : 0}
                  </span>
                  <button
                    type="button"
                    disabled={!canOrder || quantity >= maxOrderQty}
                    onClick={() => setQuantity((q) => Math.min(maxOrderQty, q + 1))}
                    aria-label="Increase quantity"
                    className="px-3 py-2.5 text-zinc-300 hover:text-white disabled:opacity-40"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>

                <button
                  type="button"
                  disabled={!canOrder}
                  onClick={handleAdd}
                  className="flex flex-1 items-center justify-center gap-2 rounded-lg border border-[#d4af37]/60 bg-[#d4af37]/15 px-5 py-2.5 text-sm font-semibold text-[#f0d27a] transition-colors hover:bg-[#d4af37]/25 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {addedFeedback ? <Check className="h-4 w-4" /> : <ShoppingBag className="h-4 w-4" />}
                  <span>
                    {!canOrder ? 'Out of Stock' : addedFeedback ? 'Added to Cart' : 'Add to Cart'}
                  </span>
                </button>
              </div>

              <button
                type="button"
                disabled={!canOrder}
                onClick={() => onBuyNow(payload)}
                className="w-full rounded-lg bg-[#d4af37] px-5 py-3 text-sm font-semibold text-[#0b0b10] transition-colors hover:bg-[#f0d27a] disabled:cursor-not-allowed disabled:opacity-40"
              >
                {canOrder ? 'Order Now' : 'Currently Out of Stock'}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Related Products */}
      {relatedProducts.length > 0 && (
        <div className="mt-20 border-t border-white/10 pt-14">
          <h2 className="font-display text-2xl font-semibold text-white">Related Creations</h2>
          <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {relatedProducts.slice(0, 3).map((rel) => (
              <ProductCard
                key={rel.id}
                product={rel}
                currencySymbol={currencySymbol}
                onSelect={onSelectProduct}
                onQuickAdd={onQuickAdd}
              />
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
