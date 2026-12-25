import { useMemo, useState } from 'react';
import { Search, SlidersHorizontal, X } from 'lucide-react';
import { ProductCard } from '../components/ProductCard';
import { ProductMedia } from '../components/ProductMedia';
import type { CategoryRecord, ProductRecord } from '../types';

interface CollectionPageProps {
  categories: CategoryRecord[];
  products: ProductRecord[];
  currencySymbol: string;
  initialCategoryId?: string;
  onSelectProduct: (product: ProductRecord) => void;
  onQuickAdd: (product: ProductRecord) => void;
}

type SortOption = 'featured' | 'name';

export function CollectionPage({
  categories,
  products,
  initialCategoryId = 'all',
  onSelectProduct,
  onQuickAdd,
}: CollectionPageProps) {
  const [selectedCategory, setSelectedCategory] = useState(initialCategoryId || 'all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortOption>('featured');
  const [filterMode, setFilterMode] = useState<'all' | 'bestSeller' | 'newArrival' | 'inStock'>('all');
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = products.filter((p) => {
      if (selectedCategory !== 'all' && p.categoryId !== selectedCategory) return false;
      if (filterMode === 'bestSeller' && !p.bestSeller) return false;
      if (filterMode === 'newArrival' && !p.newArrival) return false;
      if (filterMode === 'inStock' && !p.inStock) return false;
      if (
        q &&
        !p.name.toLowerCase().includes(q) &&
        !p.categoryName.toLowerCase().includes(q) &&
        !p.description.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });

    if (sortBy === 'name') return [...list].sort((a, b) => a.name.localeCompare(b.name));
    return [...list].sort((a, b) => Number(b.featured) - Number(a.featured));
  }, [products, selectedCategory, searchQuery, sortBy, filterMode]);

  const activeCategoryObj =
    selectedCategory === 'all' ? null : categories.find((c) => c.id === selectedCategory) || null;
  const activeCategoryName = activeCategoryObj?.name || 'All Creations';

  return (
    <section className="mx-auto max-w-[1280px] px-6 py-12 md:px-10 md:py-16">
      <div className="border-b border-white/10 pb-8">
        <p className="text-xs font-medium tracking-[0.18em] text-[#d4af37]">Catalog</p>
        <div className="mt-2 flex flex-col justify-between gap-4 md:flex-row md:items-end">
          <div>
            <h1 className="font-display text-3xl font-semibold text-white md:text-4xl">
              {activeCategoryName}
            </h1>
            <p className="mt-2 text-sm text-zinc-400">
              <span className="font-mono tabular-nums">{filteredProducts.length}</span> creations available
              <span aria-hidden="true"> · </span>
              <span>{categories.length} categories</span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="relative flex-1 sm:w-64 sm:flex-none">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-zinc-500" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search idols, models, gifts…"
                aria-label="Search products"
                className="w-full rounded-lg border border-white/12 bg-[#101018] py-2 pr-3 pl-9 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-[#d4af37]/60 focus:outline-none"
              />
            </div>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortOption)}
              aria-label="Sort products"
              className="rounded-lg border border-white/12 bg-[#101018] px-3 py-2 text-sm text-zinc-200 focus:border-[#d4af37]/60 focus:outline-none"
            >
              <option value="featured">Sort: Featured</option>
              <option value="name">Name: A–Z</option>
            </select>

            <button
              type="button"
              onClick={() => setMobileFiltersOpen((v) => !v)}
              className="flex items-center gap-1.5 rounded-lg border border-white/12 bg-[#101018] px-3 py-2 text-sm text-zinc-200 lg:hidden"
            >
              <SlidersHorizontal className="h-4 w-4" />
              <span>Categories</span>
            </button>
          </div>
        </div>

        {/* Selected Category Hero Banner */}
        {activeCategoryObj && (
          <div className="mt-6 flex flex-col items-center gap-5 overflow-hidden rounded-xl border border-white/10 bg-[#101017] p-4 sm:flex-row">
            <div className="h-28 w-full shrink-0 overflow-hidden rounded-lg sm:w-44">
              <ProductMedia
                src={activeCategoryObj.imageUrl}
                alt={activeCategoryObj.name}
                categoryLabel={activeCategoryObj.name}
                className="h-full w-full"
              />
            </div>
            <div>
              <h2 className="font-display text-lg font-semibold text-[#f0d27a]">
                {activeCategoryObj.name}
              </h2>
              <p className="mt-1 text-sm text-zinc-300">{activeCategoryObj.description}</p>
            </div>
          </div>
        )}

        {/* Quick segmented filters */}
        <div className="mt-6 flex flex-wrap items-center gap-2">
          {(
            [
              ['all', 'All'],
              ['bestSeller', 'Best Sellers'],
              ['newArrival', 'New Arrivals'],
              ['inStock', 'In Stock'],
            ] as ['all' | 'bestSeller' | 'newArrival' | 'inStock', string][]
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              onClick={() => setFilterMode(val)}
              className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                filterMode === val
                  ? 'bg-[#d4af37] text-[#0b0b10]'
                  : 'border border-white/10 bg-[#101018] text-zinc-300 hover:border-white/25 hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-8 grid gap-10 lg:grid-cols-12">
        {/* Category sidebar with thumbnail images */}
        <aside
          className={`${
            mobileFiltersOpen ? 'block' : 'hidden'
          } rounded-xl border border-white/10 bg-[#0d0d14] p-4 lg:col-span-3 lg:block lg:self-start lg:border-0 lg:bg-transparent lg:p-0`}
        >
          <div className="mb-3 flex items-center justify-between lg:mb-4">
            <h2 className="text-xs font-semibold tracking-[0.16em] text-zinc-300">Categories</h2>
            <button
              type="button"
              onClick={() => setMobileFiltersOpen(false)}
              className="text-zinc-400 lg:hidden"
              aria-label="Close categories"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <ul className="max-h-[680px] space-y-1.5 overflow-y-auto pr-1 text-sm">
            <li>
              <button
                type="button"
                onClick={() => {
                  setSelectedCategory('all');
                  setMobileFiltersOpen(false);
                }}
                className={`w-full rounded-md px-3 py-2 text-left transition-colors ${
                  selectedCategory === 'all'
                    ? 'bg-[#d4af37]/15 font-medium text-[#f0d27a]'
                    : 'text-zinc-400 hover:bg-white/5 hover:text-zinc-100'
                }`}
              >
                All Categories
              </button>
            </li>
            {categories.map((cat) => (
              <li key={cat.id}>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCategory(cat.id);
                    setMobileFiltersOpen(false);
                  }}
                  className={`flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left transition-colors ${
                    selectedCategory === cat.id
                      ? 'bg-[#d4af37]/15 font-medium text-[#f0d27a]'
                      : 'text-zinc-400 hover:bg-white/5 hover:text-zinc-100'
                  }`}
                >
                  <div className="h-8 w-8 shrink-0 overflow-hidden rounded border border-white/10 bg-[#14141f]">
                    <ProductMedia src={cat.imageUrl} alt={cat.name} className="h-full w-full" />
                  </div>
                  <span className="truncate text-[13px]">{cat.name}</span>
                </button>
              </li>
            ))}
          </ul>
        </aside>

        {/* Product Grid */}
        <div className="lg:col-span-9">
          {filteredProducts.length === 0 ? (
            <div className="rounded-xl border border-white/10 bg-[#0d0d14] px-6 py-16 text-center">
              <p className="font-display text-xl text-white">No creations match your filters</p>
              <p className="mt-2 text-sm text-zinc-400">
                Try choosing another category or clearing your search query.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSelectedCategory('all');
                  setSearchQuery('');
                  setFilterMode('all');
                }}
                className="mt-5 rounded-lg border border-[#d4af37]/50 px-4 py-2 text-xs font-medium text-[#f0d27a] hover:bg-[#d4af37]/15"
              >
                Reset Filters
              </button>
            </div>
          ) : (
            <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
              {filteredProducts.map((product) => (
                <ProductCard
                  key={product.id}
                  product={product}
                  onSelect={onSelectProduct}
                  onQuickAdd={onQuickAdd}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
