import { useState } from 'react';
import { ArrowRight, Compass, Layers, SlidersHorizontal, PackageCheck, Truck } from 'lucide-react';
import { ProductCard } from '../components/ProductCard';
import { ProductMedia } from '../components/ProductMedia';
import { IMAGES, TESTIMONIALS } from '../data/catalog';
import type { CategoryRecord, PageRoute, ProductRecord, SiteConfig } from '../types';

interface HomePageProps {
  config: SiteConfig;
  categories: CategoryRecord[];
  products: ProductRecord[];
  onNavigate: (route: PageRoute, categoryId?: string) => void;
  onSelectProduct: (product: ProductRecord) => void;
  onQuickAdd: (product: ProductRecord) => void;
}

type ShowcaseTab = 'featured' | 'bestSeller' | 'newArrival';

const PROCESS_STEPS = [
  { num: '01', title: 'Explore', desc: 'Browse idols, sculptures, lithophanes, and miniatures.', icon: Compass },
  { num: '02', title: 'Select', desc: 'Inspect every angle inside our interactive 3D preview.', icon: Layers },
  { num: '03', title: 'Customize', desc: 'Pick size, metallic finish, material, or add custom notes.', icon: SlidersHorizontal },
  { num: '04', title: 'Order', desc: 'Confirm delivery details and receive your unique order ID.', icon: PackageCheck },
  { num: '05', title: 'Delivered', desc: 'Precision-printed, hand-finished, and shipped insured.', icon: Truck },
];

export function HomePage({
  config,
  categories,
  products,
  onNavigate,
  onSelectProduct,
  onQuickAdd,
}: HomePageProps) {
  const [activeTab, setActiveTab] = useState<ShowcaseTab>('featured');

  const filteredShowcase = products
    .filter((p) => {
      if (activeTab === 'featured') return p.featured;
      if (activeTab === 'bestSeller') return p.bestSeller;
      return p.newArrival;
    })
    .slice(0, 6);

  return (
    <div>
      {/* Hero Section featuring the user's Lord Ganesha 3D picture */}
      <section className="relative overflow-hidden border-b border-white/10 bg-[#07070b]">
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at 72% 45%, rgba(212, 175, 55, 0.16), transparent 46%), radial-gradient(circle at 20% 25%, rgba(124, 58, 237, 0.12), transparent 44%), radial-gradient(circle at 50% 90%, rgba(59, 130, 246, 0.08), transparent 45%)',
          }}
        />
        <div className="relative mx-auto grid min-h-[calc(100vh-110px)] max-w-[1280px] items-center gap-10 px-6 py-12 md:px-10 lg:grid-cols-12 lg:py-16">
          <div className="flex flex-col justify-center lg:col-span-6">
            <p className="text-xs font-medium tracking-[0.2em] text-[#d4af37]">
              Amigos 3D Printing World
            </p>
            <h1 className="mt-4 max-w-xl font-display text-[clamp(2.4rem,4.4vw,3.95rem)] font-semibold leading-[1.08] tracking-[0.02em] text-white">
              {config.heroHeadline}
            </h1>
            <p className="mt-5 max-w-lg text-base leading-relaxed text-zinc-300 md:text-lg">
              {config.heroSubtitle}
            </p>

            <div className="mt-9 flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={() => onNavigate('collection')}
                className="flex items-center gap-2 rounded-lg bg-[#d4af37] px-6 py-3 text-sm font-semibold text-[#0b0b10] transition-colors hover:bg-[#f0d27a] whitespace-nowrap shrink-0"
              >
                <span>Explore Collection</span>
                <ArrowRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('customize')}
                className="rounded-lg border border-white/20 bg-white/5 px-6 py-3 text-sm font-medium text-zinc-100 transition-colors hover:border-[#d4af37]/60 hover:text-[#f0d27a] whitespace-nowrap shrink-0"
              >
                Customize Your Design
              </button>
            </div>

            <div className="mt-10 flex flex-wrap items-center gap-6 border-t border-white/10 pt-6 text-xs text-zinc-400">
              <span>{categories.length} Curated Categories</span>
              <span aria-hidden="true">·</span>
              <span>SLA &amp; Silk PLA+ Craftsmanship</span>
              <span aria-hidden="true">·</span>
              <span>Custom Orders &amp; Bulk Gifting</span>
            </div>
          </div>

          <div className="relative lg:col-span-6">
            <div className="relative mx-auto max-w-[540px] overflow-hidden rounded-2xl border border-[#d4af37]/35 bg-[#101018] shadow-[0_30px_90px_-20px_rgba(212,175,55,0.28)]">
              <img
                src={IMAGES.ganeshaHero}
                alt="3D Printed Baby Lord Ganesha Idol with Mushak and modaks in ivory marble finish"
                referrerPolicy="no-referrer"
                className="aspect-square w-full object-cover"
              />
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#07070b]/80 via-transparent to-[#07070b]/15" />
              <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-4 p-6">
                <div>
                  <p className="text-[11px] font-medium tracking-[0.18em] text-[#f0d27a]">
                    Signature Collection
                  </p>
                  <p className="mt-1 font-display text-xl font-semibold text-white">
                    Divine Lord Ganesha Idols
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('collection', 'cat-lord-ganesha-idols')}
                  className="rounded-lg border border-[#d4af37]/60 bg-[#0b0b12]/85 px-4 py-2 text-xs font-semibold text-[#f0d27a] transition-colors hover:bg-[#d4af37] hover:text-[#0b0b10] whitespace-nowrap shrink-0"
                >
                  View Idols
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Curated Showcase Collection (No prices shown) */}
      <section className="mx-auto max-w-[1280px] px-6 py-20 md:px-10">
        <div className="flex flex-col justify-between gap-6 border-b border-white/10 pb-8 md:flex-row md:items-end">
          <div>
            <p className="text-xs font-medium tracking-[0.18em] text-[#a78bfa]">Curated Collection</p>
            <h2 className="mt-2 font-display text-3xl font-semibold text-white md:text-4xl">
              Sculpted in Light &amp; Layer
            </h2>
          </div>

          <div
            className="flex items-center gap-1 rounded-lg border border-white/10 bg-[#101018] p-1"
            role="tablist"
            aria-label="Filter collection showcase"
          >
            {(
              [
                ['featured', 'Featured'],
                ['bestSeller', 'Best Sellers'],
                ['newArrival', 'New Arrivals'],
              ] as [ShowcaseTab, string][]
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={activeTab === key}
                onClick={() => setActiveTab(key)}
                className={`rounded-md px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === key
                    ? 'bg-[#d4af37] text-[#0b0b10]'
                    : 'text-zinc-300 hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-10 grid gap-7 sm:grid-cols-2 lg:grid-cols-3">
          {filteredShowcase.map((product) => (
            <ProductCard
              key={product.id}
              product={product}
              onSelect={onSelectProduct}
              onQuickAdd={onQuickAdd}
            />
          ))}
        </div>

        <div className="mt-12 text-center">
          <button
            type="button"
            onClick={() => onNavigate('collection')}
            className="inline-flex items-center gap-2 border-b border-[#d4af37]/60 pb-1 text-sm font-medium text-[#f0d27a] transition-colors hover:border-[#f0d27a] hover:text-white"
          >
            <span>Explore full catalog</span>
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </section>

      {/* All Categories Grid with Research-Matched Studio Imagery */}
      <section className="border-y border-white/10 bg-[#0b0b12] py-20">
        <div className="mx-auto max-w-[1280px] px-6 md:px-10">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <p className="text-xs font-medium tracking-[0.18em] text-[#d4af37]">Product Categories</p>
              <h2 className="mt-2 font-display text-3xl font-semibold text-white">
                Explore All {categories.length} Categories
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('collection')}
              className="text-sm text-zinc-300 transition-colors hover:text-[#f0d27a] whitespace-nowrap shrink-0"
            >
              Browse collection →
            </button>
          </div>

          <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => onNavigate('collection', cat.id)}
                className="group relative flex h-52 flex-col justify-end overflow-hidden rounded-xl border border-white/10 bg-[#12121b] text-left transition-all hover:border-[#d4af37]/50"
              >
                <div className="absolute inset-0">
                  <ProductMedia
                    src={cat.imageUrl}
                    alt={cat.name}
                    categoryLabel={cat.name}
                    className="h-full w-full transition-transform duration-300 group-hover:scale-105"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/40 to-black/10" />
                </div>
                <div className="relative z-10 p-5">
                  <h3 className="font-display text-lg font-semibold text-white transition-colors group-hover:text-[#f0d27a]">
                    {cat.name}
                  </h3>
                  <p className="mt-1 line-clamp-1 text-xs text-zinc-300">{cat.description}</p>
                </div>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section className="mx-auto max-w-[1280px] px-6 py-20 md:px-10">
        <div className="max-w-xl">
          <p className="text-xs font-medium tracking-[0.18em] text-[#60a5fa]">The Process</p>
          <h2 className="mt-2 font-display text-3xl font-semibold text-white">
            From Concept to Your Door
          </h2>
        </div>

        <div className="mt-12 grid gap-8 border-t border-white/10 pt-10 sm:grid-cols-2 lg:grid-cols-5">
          {PROCESS_STEPS.map((step) => {
            const Icon = step.icon;
            return (
              <div key={step.num} className="flex flex-col">
                <div className="flex items-center justify-between font-mono text-xs text-[#d4af37]">
                  <span>{step.num}</span>
                  <Icon className="h-4 w-4 text-zinc-400" />
                </div>
                <h3 className="mt-4 font-display text-lg font-semibold text-white">{step.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-zinc-400">{step.desc}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Customer Testimonials & Direct Studio CTA */}
      <section className="border-t border-white/10 bg-[#0b0b12] py-20">
        <div className="mx-auto max-w-[1280px] px-6 md:px-10">
          <p className="text-xs font-medium tracking-[0.18em] text-[#d4af37]">Client Stories</p>
          <h2 className="mt-2 font-display text-3xl font-semibold text-white">
            Trusted by Collectors &amp; Architects
          </h2>

          <div className="mt-10 grid gap-8 md:grid-cols-3">
            {TESTIMONIALS.map((t) => (
              <blockquote
                key={t.name}
                className="flex flex-col justify-between rounded-xl border border-white/10 bg-[#11111a] p-6"
              >
                <p className="text-sm leading-relaxed text-zinc-300">“{t.quote}”</p>
                <footer className="mt-6 border-t border-white/10 pt-4">
                  <p className="text-sm font-semibold text-white">{t.name}</p>
                  <p className="mt-0.5 text-xs text-zinc-400">
                    {t.role} · {t.city}
                  </p>
                  <p className="mt-1 text-xs text-[#d4af37]/85">{t.item}</p>
                </footer>
              </blockquote>
            ))}
          </div>

          <div className="mt-16 flex flex-col items-start justify-between gap-6 rounded-xl border border-[#d4af37]/25 bg-gradient-to-r from-[#14111e] via-[#101018] to-[#171410] p-8 md:flex-row md:items-center md:p-10">
            <div>
              <h3 className="font-display text-2xl font-semibold text-white">
                Have a custom sculpture or CAD model in mind?
              </h3>
              <p className="mt-2 max-w-xl text-sm text-zinc-300">
                Upload your STL, GLB, or reference photograph and let our studio engineer your bespoke 3D creation.
              </p>
            </div>
            <div className="flex flex-wrap gap-3 shrink-0">
              <button
                type="button"
                onClick={() => onNavigate('customize')}
                className="rounded-lg bg-[#d4af37] px-5 py-2.5 text-sm font-semibold text-[#0b0b10] transition-colors hover:bg-[#f0d27a] whitespace-nowrap"
              >
                Start Custom Order
              </button>
              <button
                type="button"
                onClick={() => onNavigate('contact')}
                className="rounded-lg border border-white/20 px-5 py-2.5 text-sm font-medium text-zinc-200 transition-colors hover:border-[#d4af37]/60 hover:text-white whitespace-nowrap"
              >
                Contact Studio
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
