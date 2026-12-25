import { useState } from 'react';
import { Box } from 'lucide-react';
import { safeUrl } from '../lib/supabase';

interface ProductMediaProps {
  src?: string;
  alt: string;
  categoryLabel?: string;
  className?: string;
}

export function ProductMedia({ src, alt, categoryLabel, className = 'h-full w-full' }: ProductMediaProps) {
  const [failed, setFailed] = useState(false);
  const validSrc = safeUrl(src);

  if (!validSrc || failed) {
    return (
      <div
        className={`relative flex flex-col items-center justify-center overflow-hidden bg-gradient-to-br from-[#191627] via-[#101018] to-[#1a1610] p-6 text-center ${className}`}
      >
        <svg
          viewBox="0 0 120 120"
          className="h-24 w-24 text-[#d4af37]/50"
          fill="none"
          aria-hidden="true"
        >
          <polygon points="60,12 104,36 104,84 60,108 16,84 16,36" stroke="currentColor" strokeWidth="1.2" />
          <polygon points="60,12 104,36 60,60 16,36" stroke="url(#gradTop)" strokeWidth="1" fill="rgba(124,58,237,0.12)" />
          <line x1="60" y1="60" x2="60" y2="108" stroke="currentColor" strokeWidth="1.2" />
          <circle cx="60" cy="60" r="10" stroke="#a78bfa" strokeWidth="1.2" />
          <defs>
            <linearGradient id="gradTop" x1="16" y1="12" x2="104" y2="60">
              <stop offset="0%" stopColor="#a78bfa" />
              <stop offset="100%" stopColor="#d4af37" />
            </linearGradient>
          </defs>
        </svg>
        <div className="mt-2 flex items-center gap-1.5 text-xs text-zinc-400">
          <Box className="h-3.5 w-3.5 text-[#d4af37]/70" />
          <span>{categoryLabel || '3D Sculpture Preview'}</span>
        </div>
      </div>
    );
  }

  return (
    <img
      src={validSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`object-cover ${className}`}
    />
  );
}
