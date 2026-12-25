import { ArrowRight } from 'lucide-react';
import { IMAGES } from '../data/catalog';
import type { PageRoute } from '../types';

interface AboutPageProps {
  onNavigate: (route: PageRoute) => void;
}

const MATERIALS = [
  {
    name: 'High-Precision SLA Resin',
    detail: '25–50 micron layer fidelity for divine idol ornamentation, portrait busts, and miniature armor.',
  },
  {
    name: 'Silk Metallic PLA+',
    detail: 'Deep luster antique gold, bronze, violet, and dual-extrusion filaments for sculptural centerpiece drama.',
  },
  {
    name: 'Optical Lithophane Polymer',
    detail: 'Calibrated translucency engineered to transform personal photographs into warm amber relief art.',
  },
  {
    name: 'Carbon-Fiber & PETG Pro',
    detail: 'Structural rigidity and moisture resistance for executive desk accessories, planters, and prototypes.',
  },
];

export function AboutPage({ onNavigate }: AboutPageProps) {
  return (
    <section className="mx-auto max-w-[1200px] px-6 py-12 md:px-10 md:py-16">
      <div className="grid items-center gap-12 lg:grid-cols-12">
        <div className="lg:col-span-6">
          <p className="text-xs font-medium tracking-[0.18em] text-[#d4af37]">Our Story</p>
          <h1 className="mt-3 font-display text-3xl font-semibold leading-tight text-white md:text-5xl">
            Where Imagination Becomes Tangible Form
          </h1>
          <p className="mt-5 text-base leading-relaxed text-zinc-300">
            Amigos 3D Printing World is a creative fabrication studio dedicated to turning digital
            artistry, sacred iconography, architectural visions, and treasured memories into
            heirloom-quality 3D printed objects.
          </p>
          <p className="mt-4 text-sm leading-relaxed text-zinc-400">
            Every idol, sculpture, lithophane lamp, and scale model passes through careful slicing,
            precision resin or filament fabrication, hand-sanding, surface sealing, and double-box
            inspection before leaving our studio.
          </p>

          <div className="mt-8 flex flex-wrap gap-4">
            <button
              type="button"
              onClick={() => onNavigate('collection')}
              className="flex items-center gap-2 rounded-lg bg-[#d4af37] px-5 py-2.5 text-sm font-semibold text-[#0b0b10] transition-colors hover:bg-[#f0d27a]"
            >
              <span>Explore Creations</span>
              <ArrowRight className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('customize')}
              className="rounded-lg border border-white/20 px-5 py-2.5 text-sm font-medium text-zinc-200 transition-colors hover:border-[#d4af37]/60"
            >
              Custom Commission
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4 lg:col-span-6">
          <img
            src={IMAGES.ganesha}
            alt="Antique gold 3D printed Ganesha sculpture"
            referrerPolicy="no-referrer"
            className="aspect-[4/3] w-full rounded-xl border border-white/10 object-cover"
          />
          <img
            src={IMAGES.villa}
            alt="Precision architectural villa scale model"
            referrerPolicy="no-referrer"
            className="aspect-[4/3] w-full rounded-xl border border-white/10 object-cover"
          />
          <img
            src={IMAGES.lithophane}
            alt="Backlit photo lithophane relief lamp"
            referrerPolicy="no-referrer"
            className="aspect-[4/3] w-full rounded-xl border border-white/10 object-cover"
          />
          <img
            src={IMAGES.wolf}
            alt="Geometric iridescent purple and gold wolf sculpture"
            referrerPolicy="no-referrer"
            className="aspect-[4/3] w-full rounded-xl border border-white/10 object-cover"
          />
        </div>
      </div>

      <div className="mt-20 border-t border-white/10 pt-14">
        <p className="text-xs font-medium tracking-[0.18em] text-[#a78bfa]">Materials & Craft</p>
        <h2 className="mt-2 font-display text-3xl font-semibold text-white">Studio Standards</h2>

        <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {MATERIALS.map((mat) => (
            <div key={mat.name} className="rounded-xl border border-white/10 bg-[#101017] p-6">
              <h3 className="font-display text-lg font-semibold text-[#f0d27a]">{mat.name}</h3>
              <p className="mt-2 text-sm leading-relaxed text-zinc-400">{mat.detail}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
