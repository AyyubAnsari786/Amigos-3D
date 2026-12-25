import { useState } from 'react';
import { Phone, Mail, MapPin, MessageCircle, Loader2, CheckCircle2 } from 'lucide-react';
import { submitContactInquiry } from '../lib/storeService';
import { safeUrl } from '../lib/supabase';
import type { SiteConfig } from '../types';

interface ContactPageProps {
  config: SiteConfig;
}

export function ContactPage({ config }: ContactPageProps) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const rawWaDigits = config.whatsappNumber.replace(/[^0-9]/g, '');
  const waDigits = rawWaDigits.length === 10 ? `91${rawWaDigits}` : rawWaDigits;
  const rawPhoneDigits = config.businessPhone.replace(/[^0-9]/g, '');
  const telHref = rawPhoneDigits.length === 10 ? `tel:+91${rawPhoneDigits}` : `tel:+${rawPhoneDigits}`;
  const mapUrl = safeUrl(config.mapEmbedUrl);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await submitContactInquiry({
        name: name.trim(),
        email: email.trim(),
        phone: phone.trim() || undefined,
        subject: subject.trim() || undefined,
        message: message.trim(),
      });
      setSubmitted(true);
      setName('');
      setEmail('');
      setPhone('');
      setSubject('');
      setMessage('');
    } catch {
      setError('Unable to send your message right now. Please reach us via phone or WhatsApp.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="mx-auto max-w-[1200px] px-6 py-12 md:px-10 md:py-16">
      <div className="max-w-2xl border-b border-white/10 pb-8">
        <p className="text-xs font-medium tracking-[0.18em] text-[#d4af37]">Contact</p>
        <h1 className="mt-2 font-display text-3xl font-semibold text-white md:text-4xl">
          Connect With Our Studio
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-zinc-300">
          Ask about bulk gifting, custom idols, architectural models, or tracking an existing order.
        </p>
      </div>

      <div className="mt-10 grid gap-10 lg:grid-cols-12">
        {/* Form */}
        <form onSubmit={handleSubmit} className="space-y-5 rounded-xl border border-white/10 bg-[#101017] p-6 md:p-8 lg:col-span-7">
          {submitted ? (
            <div className="py-10 text-center">
              <CheckCircle2 className="mx-auto h-10 w-10 text-[#d4af37]" />
              <h2 className="mt-4 font-display text-2xl font-semibold text-white">Message Received</h2>
              <p className="mt-2 text-sm text-zinc-400">
                Thank you for reaching out. Our studio team will respond shortly.
              </p>
              <button
                type="button"
                onClick={() => setSubmitted(false)}
                className="mt-6 rounded-lg border border-white/15 px-5 py-2 text-xs font-medium text-zinc-200 hover:border-[#d4af37]/50"
              >
                Send Another Message
              </button>
            </div>
          ) : (
            <>
              <div className="grid gap-5 sm:grid-cols-2">
                <div>
                  <label htmlFor="c-name" className="block text-xs font-medium text-zinc-400">
                    Your Name *
                  </label>
                  <input
                    id="c-name"
                    type="text"
                    required
                    minLength={2}
                    maxLength={120}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-white/12 bg-[#0c0c13] px-3.5 py-2.5 text-sm text-zinc-100 focus:border-[#d4af37]/60 focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="c-email" className="block text-xs font-medium text-zinc-400">
                    Email Address *
                  </label>
                  <input
                    id="c-email"
                    type="email"
                    required
                    maxLength={160}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-white/12 bg-[#0c0c13] px-3.5 py-2.5 text-sm text-zinc-100 focus:border-[#d4af37]/60 focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="c-phone" className="block text-xs font-medium text-zinc-400">
                    Phone / WhatsApp
                  </label>
                  <input
                    id="c-phone"
                    type="tel"
                    maxLength={24}
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-white/12 bg-[#0c0c13] px-3.5 py-2.5 text-sm text-zinc-100 focus:border-[#d4af37]/60 focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="c-subject" className="block text-xs font-medium text-zinc-400">
                    Subject
                  </label>
                  <input
                    id="c-subject"
                    type="text"
                    maxLength={160}
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    placeholder="Custom gift, bulk order, support…"
                    className="mt-1.5 w-full rounded-lg border border-white/12 bg-[#0c0c13] px-3.5 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-[#d4af37]/60 focus:outline-none"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="c-msg" className="block text-xs font-medium text-zinc-400">
                    Message *
                  </label>
                  <textarea
                    id="c-msg"
                    required
                    rows={4}
                    minLength={5}
                    maxLength={2000}
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-white/12 bg-[#0c0c13] px-3.5 py-2.5 text-sm text-zinc-100 focus:border-[#d4af37]/60 focus:outline-none"
                  />
                </div>
              </div>

              {error && <p className="text-xs text-rose-400">{error}</p>}

              <button
                type="submit"
                disabled={submitting}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#d4af37] px-5 py-3 text-sm font-semibold text-[#0b0b10] transition-colors hover:bg-[#f0d27a] disabled:opacity-60"
              >
                {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                <span>{submitting ? 'Sending…' : 'Send Message'}</span>
              </button>
            </>
          )}
        </form>

        {/* Studio Details */}
        <div className="space-y-6 lg:col-span-5">
          <div className="rounded-xl border border-white/10 bg-[#0d0d14] p-6 space-y-5">
            <div className="flex items-start gap-3">
              <Phone className="mt-0.5 h-4 w-4 text-[#d4af37]" />
              <div>
                <p className="text-xs text-zinc-500">Business Phone</p>
                <a
                  href={telHref}
                  className="mt-0.5 block text-sm text-zinc-100 tabular-nums transition-colors hover:text-[#f0d27a]"
                >
                  {config.businessPhone}
                </a>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <Mail className="mt-0.5 h-4 w-4 text-[#d4af37]" />
              <div>
                <p className="text-xs text-zinc-500">Business Email</p>
                <a
                  href={`mailto:${config.businessEmail}`}
                  className="mt-0.5 block text-sm text-zinc-100 transition-colors hover:text-[#f0d27a] break-all"
                >
                  {config.businessEmail}
                </a>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <MapPin className="mt-0.5 h-4 w-4 text-[#d4af37]" />
              <div>
                <p className="text-xs text-zinc-500">Studio Location</p>
                <p className="mt-0.5 text-sm leading-relaxed text-zinc-200">{config.businessAddress}</p>
              </div>
            </div>

            {safeUrl(config.instagramUrl) && (
              <a
                href={safeUrl(config.instagramUrl)}
                target="_blank"
                rel="noopener noreferrer"
                className="flex w-full items-center justify-center gap-2 rounded-lg border border-white/15 bg-white/5 px-4 py-2.5 text-sm font-medium text-zinc-100 transition-colors hover:border-[#d4af37]/50 hover:text-[#f0d27a]"
              >
                <span>Follow on Instagram</span>
              </a>
            )}

            {waDigits && (
              <a
                href={`https://wa.me/${waDigits}`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex w-full items-center justify-center gap-2 rounded-lg border border-[#d4af37]/50 bg-[#d4af37]/10 px-4 py-2.5 text-sm font-semibold text-[#f0d27a] transition-colors hover:bg-[#d4af37]/20"
              >
                <MessageCircle className="h-4 w-4" />
                <span>Chat on WhatsApp</span>
              </a>
            )}
          </div>

          {mapUrl && (
            <div className="overflow-hidden rounded-xl border border-white/10 bg-[#0d0d14]">
              <iframe
                src={mapUrl}
                title="Amigos 3D Printing World Location Map"
                className="h-64 w-full border-0"
                loading="lazy"
                referrerPolicy="no-referrer-when-downgrade"
              />
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
