import { CheckCircle2, MessageCircle, Mail, ArrowRight } from 'lucide-react';
import type { ConfirmedOrderSummary, PageRoute, SiteConfig } from '../types';

interface ConfirmationPageProps {
  order: ConfirmedOrderSummary;
  config: SiteConfig;
  onNavigate: (route: PageRoute) => void;
}

export function ConfirmationPage({ order, config, onNavigate }: ConfirmationPageProps) {
  const rawWaDigits = config.whatsappNumber.replace(/[^0-9]/g, '');
  const waDigits = rawWaDigits.length === 10 ? `91${rawWaDigits}` : rawWaDigits;
  const rawPhoneDigits = config.businessPhone.replace(/[^0-9]/g, '');
  const telHref = rawPhoneDigits.length === 10 ? `tel:+91${rawPhoneDigits}` : `tel:+${rawPhoneDigits}`;
  const waText = encodeURIComponent(
    `Hello Amigos 3D Printing World! I just placed order ${order.orderNumber} (${order.itemCount} item(s)). Looking forward to confirmation.`,
  );

  return (
    <section className="mx-auto max-w-2xl px-6 py-16 md:py-24">
      <div className="rounded-xl border border-[#d4af37]/30 bg-[#101017] p-8 md:p-10">
        <div className="flex items-center gap-3">
          <CheckCircle2 className="h-8 w-8 text-[#d4af37]" />
          <div>
            <p className="text-xs font-medium tracking-[0.18em] text-[#d4af37]">Order Confirmed</p>
            <h1 className="font-display text-2xl font-semibold text-white md:text-3xl">
              Thank You, {order.customerName}
            </h1>
          </div>
        </div>

        <p className="mt-4 text-sm leading-relaxed text-zinc-300">
          Your order has been securely recorded in our studio system. Keep your order ID handy for
          dispatch updates or customization follow-ups.
        </p>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-lg border border-white/10 bg-[#0b0b12] px-5 py-4">
          <div>
            <p className="text-xs text-zinc-500">Order ID</p>
            <p className="mt-0.5 font-mono text-lg font-semibold text-[#f0d27a] tabular-nums">
              {order.orderNumber}
            </p>
          </div>
          <div className="text-right">
            <p className="text-xs text-zinc-500">Total Items</p>
            <p className="mt-0.5 font-mono text-lg font-semibold text-white tabular-nums">
              {order.itemCount}
            </p>
          </div>
        </div>

        <div className="mt-5 flex items-start gap-2.5 text-xs text-zinc-400">
          <Mail className="mt-0.5 h-4 w-4 shrink-0 text-[#a78bfa]" />
          <span>
            {order.emailStatus === 'sent'
              ? order.customerEmailStatus === 'sent' && order.customerEmail
                ? `Order notification delivered to our studio and confirmation sent to ${order.customerEmail}.`
                : 'An automatic order summary email has been delivered to the studio admin.'
              : (
                <>
                  Your order is safely saved in our admin dashboard. For instant confirmation, tap WhatsApp below or call{' '}
                  <a href={telHref} className="text-[#f0d27a] underline hover:text-white tabular-nums">
                    {config.businessPhone}
                  </a>
                  .
                </>
              )}
          </span>
        </div>

        <div className="mt-6 border-t border-white/10 pt-5">
          <h2 className="text-xs font-semibold tracking-[0.14em] text-zinc-400">Ordered Creations</h2>
          <ul className="mt-3 space-y-2 text-sm">
            {order.items.map((item) => (
              <li key={item.cartKey} className="flex justify-between gap-3 text-zinc-200">
                <span className="truncate">
                  {item.quantity} × {item.productName}{' '}
                  <span className="text-xs text-zinc-500">({item.selectedSize})</span>
                </span>
                <span className="text-xs text-zinc-400 shrink-0">{item.selectedColor}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="mt-8 flex flex-wrap gap-3">
          {waDigits && (
            <a
              href={`https://wa.me/${waDigits}?text=${waText}`}
              target="_blank"
              rel="noopener noreferrer"
              className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-[#d4af37] px-5 py-3 text-sm font-semibold text-[#0b0b10] transition-colors hover:bg-[#f0d27a] whitespace-nowrap"
            >
              <MessageCircle className="h-4 w-4" />
              <span>Follow Up on WhatsApp</span>
            </a>
          )}
          <button
            type="button"
            onClick={() => onNavigate('collection')}
            className="flex flex-1 items-center justify-center gap-2 rounded-lg border border-white/15 px-5 py-3 text-sm font-medium text-zinc-200 transition-colors hover:border-[#d4af37]/50 hover:text-white whitespace-nowrap"
          >
            <span>Continue Exploring</span>
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </div>
    </section>
  );
}
