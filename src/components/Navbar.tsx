import { useState } from 'react';
import { ShoppingBag, Menu, X } from 'lucide-react';
import type { PageRoute } from '../types';

interface NavbarProps {
  activeRoute: PageRoute;
  cartCount: number;
  announcementText?: string;
  onNavigate: (route: PageRoute) => void;
  onOpenCart: () => void;
}

const NAV_ITEMS: { route: PageRoute; label: string }[] = [
  { route: 'home', label: 'Home' },
  { route: 'collection', label: 'Collection' },
  { route: 'customize', label: 'Customize' },
  { route: 'about', label: 'About' },
  { route: 'contact', label: 'Contact' },
];

export function Navbar({
  activeRoute,
  cartCount,
  announcementText,
  onNavigate,
  onOpenCart,
}: NavbarProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [bannerDismissed, setBannerDismissed] = useState(false);

  const handleNav = (route: PageRoute) => {
    setMobileMenuOpen(false);
    onNavigate(route);
  };

  return (
    <div className="sticky top-0 z-40 w-full">
      {announcementText && !bannerDismissed && (
        <div className="flex items-center justify-center border-b border-white/10 bg-[#101018] px-4 py-1.5 text-center text-[12px] text-zinc-300">
          <span className="truncate">{announcementText}</span>
          <button
            type="button"
            onClick={() => setBannerDismissed(true)}
            aria-label="Dismiss announcement"
            className="ml-3 shrink-0 text-zinc-500 transition-colors hover:text-zinc-200"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Strict 3-zone top bar contract */}
      <header className="flex items-center justify-between gap-8 border-b border-white/10 bg-[#07070b]/95 px-5 py-3.5 backdrop-blur-md md:px-10">
        {/* Zone 1: Single text element wordmark */}
        <button
          type="button"
          onClick={() => handleNav('home')}
          className="font-display text-lg font-semibold tracking-[0.14em] text-[#f0d27a] transition-colors hover:text-white whitespace-nowrap shrink-0 md:text-xl"
        >
          Amigos 3D
        </button>

        {/* Zone 2: 5 concise single-line nav links */}
        <nav className="hidden items-center gap-7 md:flex" aria-label="Primary navigation">
          {NAV_ITEMS.map((item) => {
            const isActive =
              activeRoute === item.route ||
              (item.route === 'collection' && activeRoute === 'product');
            return (
              <button
                key={item.route}
                type="button"
                onClick={() => handleNav(item.route)}
                className={`relative pb-0.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'text-[#f0d27a]'
                    : 'text-zinc-300 hover:text-white'
                }`}
              >
                {item.label}
                {isActive && (
                  <span className="absolute right-0 -bottom-1 left-0 h-px bg-[#d4af37]" />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: 1 primary action */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenCart}
            className="flex items-center gap-2 rounded-lg border border-[#d4af37]/50 bg-[#d4af37]/10 px-4 py-2 text-xs font-semibold text-[#f4df9a] transition-all hover:border-[#f0d27a] hover:bg-[#d4af37]/20 whitespace-nowrap shrink-0"
            aria-label={`Open shopping cart with ${cartCount} items`}
          >
            <ShoppingBag className="h-4 w-4" />
            <span className="tabular-nums">Cart ({cartCount})</span>
          </button>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 text-zinc-200 transition-colors hover:border-white/25 md:hidden"
            aria-label="Toggle navigation menu"
          >
            {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>
      </header>

      {mobileMenuOpen && (
        <nav
          className="flex flex-col border-b border-white/10 bg-[#0d0d14] px-5 py-4 md:hidden"
          aria-label="Mobile navigation"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = activeRoute === item.route;
            return (
              <button
                key={item.route}
                type="button"
                onClick={() => handleNav(item.route)}
                className={`py-2.5 text-left text-sm font-medium transition-colors ${
                  isActive ? 'text-[#f0d27a]' : 'text-zinc-300'
                }`}
              >
                {item.label}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => handleNav('admin')}
            className="mt-2 border-t border-white/10 pt-3 text-left text-xs text-zinc-400 hover:text-zinc-200"
          >
            Admin Portal
          </button>
        </nav>
      )}
    </div>
  );
}
