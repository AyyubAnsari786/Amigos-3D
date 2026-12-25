import { safeUrl } from '../lib/supabase';
import type { PageRoute, SiteConfig } from '../types';

interface FooterProps {
  config: SiteConfig;
  onNavigate: (route: PageRoute) => void;
}

export function Footer({ config, onNavigate }: FooterProps) {
  const year = new Date().getFullYear();
  const rawWaDigits = config.whatsappNumber.replace(/[^0-9]/g, '');
  const waDigits = rawWaDigits.length === 10 ? `91${rawWaDigits}` : rawWaDigits;
  const rawPhoneDigits = config.businessPhone.replace(/[^0-9]/g, '');
  const telHref = rawPhoneDigits.length === 10 ? `tel:+91${rawPhoneDigits}` : `tel:+${rawPhoneDigits}`;

  return (
    <footer className="border-t border-white/10 bg-[#06060a] px-6 py-16 text-zinc-400 md:px-10">
      <div className="mx-auto grid max-w-[1200px] gap-12 md:grid-cols-4">
        <div className="md:col-span-2">
          <button
            type="button"
            onClick={() => onNavigate('home')}
            className="font-display text-xl font-semibold tracking-[0.14em] text-[#f0d27a]"
          >
            Amigos 3D Printing World
          </button>
          <p className="mt-4 max-w-md text-sm leading-relaxed text-zinc-400">
            A dedicated 3D fabrication studio crafting idols, spiritual sculptures, backlit photo
            lithophanes, architectural scale models, and personalized gifts with gallery-grade detail.
          </p>
          <div className="mt-5 flex flex-wrap items-center gap-4 text-xs text-zinc-400">
            {safeUrl(config.instagramUrl) && (
              <a
                href={safeUrl(config.instagramUrl)}
                target="_blank"
                rel="noopener noreferrer"
                className="transition-colors hover:text-[#f0d27a]"
              >
                Instagram
              </a>
            )}
            {safeUrl(config.youtubeUrl) && (
              <a
                href={safeUrl(config.youtubeUrl)}
                target="_blank"
                rel="noopener noreferrer"
                className="transition-colors hover:text-[#f0d27a]"
              >
                YouTube
              </a>
            )}
            {safeUrl(config.facebookUrl) && (
              <a
                href={safeUrl(config.facebookUrl)}
                target="_blank"
                rel="noopener noreferrer"
                className="transition-colors hover:text-[#f0d27a]"
              >
                Facebook
              </a>
            )}
            {waDigits && (
              <a
                href={`https://wa.me/${waDigits}`}
                target="_blank"
                rel="noopener noreferrer"
                className="transition-colors hover:text-[#f0d27a]"
              >
                WhatsApp Studio
              </a>
            )}
          </div>
        </div>

        <div>
          <h3 className="text-xs font-semibold tracking-[0.14em] text-zinc-200">Explore</h3>
          <ul className="mt-4 space-y-2.5 text-sm">
            <li>
              <button type="button" onClick={() => onNavigate('collection')} className="hover:text-white transition-colors">
                All Collections
              </button>
            </li>
            <li>
              <button type="button" onClick={() => onNavigate('customize')} className="hover:text-white transition-colors">
                Custom 3D Printing
              </button>
            </li>
            <li>
              <button type="button" onClick={() => onNavigate('about')} className="hover:text-white transition-colors">
                About Studio
              </button>
            </li>
            <li>
              <button type="button" onClick={() => onNavigate('contact')} className="hover:text-white transition-colors">
                Contact Us
              </button>
            </li>
          </ul>
        </div>

        <div>
          <h3 className="text-xs font-semibold tracking-[0.14em] text-zinc-200">Studio Contact</h3>
          <div className="mt-4 space-y-2 text-sm">
            <p className="text-zinc-300 tabular-nums">
              <a href={telHref} className="transition-colors hover:text-[#f0d27a]">
                {config.businessPhone}
              </a>
            </p>
            <p>
              <a
                href={`mailto:${config.businessEmail}`}
                className="transition-colors hover:text-[#f0d27a] break-all"
              >
                {config.businessEmail}
              </a>
            </p>
            <p className="text-xs leading-relaxed text-zinc-500">{config.businessAddress}</p>
          </div>
        </div>
      </div>

      <div className="mx-auto mt-14 flex max-w-[1200px] flex-col items-start justify-between gap-4 border-t border-white/10 pt-6 text-xs text-zinc-500 sm:flex-row sm:items-center">
        <p>© {year} Amigos 3D Printing World. All rights reserved.</p>
        <button
          type="button"
          onClick={() => onNavigate('admin')}
          className="text-zinc-500 transition-colors hover:text-[#f0d27a]"
        >
          Admin Dashboard
        </button>
      </div>
    </footer>
  );
}
