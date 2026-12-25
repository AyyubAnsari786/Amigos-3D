import { z } from 'zod';
import { Resend } from 'resend';
import {
  DEFAULT_OWNER_EMAIL,
  escapeHtml,
  getClientIp,
  getSupabaseAdmin,
  isRateLimited,
  readJsonBody,
  safeLinkUrl,
  sendJson,
  setSecurityHeaders,
  type VercelLikeRequest,
  type VercelLikeResponse,
} from '../_shared';

const notifiedOrders = new Map<string, number>();
function markOrderNotified(orderNumber: string): boolean {
  const now = Date.now();
  for (const [k, t] of notifiedOrders.entries()) {
    if (now - t > 24 * 60 * 60 * 1000) notifiedOrders.delete(k);
  }
  if (notifiedOrders.has(orderNumber)) return false;
  notifiedOrders.set(orderNumber, now);
  return true;
}

const orderItemSchema = z.object({
  productName: z.string().min(1).max(160),
  quantity: z.number().int().min(1).max(200),
  unitPrice: z.number().min(0).max(10000000).optional(),
  lineTotal: z.number().min(0).max(100000000).optional(),
  selectedSize: z.string().max(60).optional(),
  selectedColor: z.string().max(60).optional(),
  selectedMaterial: z.string().max(80).optional(),
  customizationNotes: z.string().max(600).optional(),
  referenceFileUrl: z.string().max(600).optional(),
});

const orderNotifySchema = z.object({
  orderNumber: z.string().min(6).max(40).regex(/^[A-Z0-9-]+$/),
  customerName: z.string().min(2).max(120),
  mobile: z.string().min(7).max(24),
  whatsapp: z.string().max(24).optional(),
  address: z.string().min(8).max(400),
  city: z.string().min(2).max(80),
  state: z.string().min(2).max(80),
  pinCode: z.string().min(4).max(12),
  orderNotes: z.string().max(1000).optional(),
  items: z.array(orderItemSchema).min(1).max(50),
});

export default async function handler(req: VercelLikeRequest, res: VercelLikeResponse) {
  setSecurityHeaders(res);
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed.' });
    return;
  }
  const ip = getClientIp(req);
  if (isRateLimited(`order:${ip}`, 15, 10 * 60 * 1000)) {
    sendJson(res, 429, { emailSent: false, status: 'failed', error: 'Too many requests. Please wait shortly.' });
    return;
  }

  let body: unknown;
  try {
    body = await readJsonBody(req);
  } catch {
    sendJson(res, 400, { emailSent: false, status: 'failed', error: 'Invalid JSON request body.' });
    return;
  }

  const parsed = orderNotifySchema.safeParse(body);
  if (!parsed.success) {
    sendJson(res, 400, { emailSent: false, status: 'failed', error: 'Invalid order notification payload.' });
    return;
  }

  const order = parsed.data;
  if (!markOrderNotified(order.orderNumber)) {
    sendJson(res, 200, { emailSent: true, status: 'sent', duplicate: true });
    return;
  }

  const apiKey = process.env.RESEND_API_KEY?.trim();
  const adminEmail = process.env.ADMIN_EMAIL?.trim() || DEFAULT_OWNER_EMAIL;
  const fromEmail = process.env.RESEND_FROM_EMAIL?.trim() || 'onboarding@resend.dev';

  if (!apiKey) {
    notifiedOrders.delete(order.orderNumber);
    sendJson(res, 200, {
      emailSent: false,
      status: 'unconfigured',
      message: 'Order saved in database. Add RESEND_API_KEY in Vercel Environment Variables to send automatic email alerts.',
    });
    return;
  }

  const totalItems = order.items.reduce((sum, i) => sum + i.quantity, 0);
  const computedTotal = order.items.reduce((sum, i) => {
    const unit = Number(i.unitPrice || 0);
    const line = Number(i.lineTotal || unit * i.quantity);
    return sum + (line > 1 ? line : 0);
  }, 0);
  const showPriceColumn = computedTotal > 0;
  const baseUrl = (process.env.APP_URL || '').replace(/\/$/, '');

  const itemRows = order.items
    .map((item) => {
      const specs = [item.selectedSize, item.selectedColor, item.selectedMaterial]
        .filter((s): s is string => Boolean(s))
        .map(escapeHtml)
        .join(' · ');
      const notes = item.customizationNotes
        ? `<div style="font-size:12px;color:#555;margin-top:4px;">Note: ${escapeHtml(item.customizationNotes)}</div>`
        : '';
      const rawRef = safeLinkUrl(item.referenceFileUrl);
      const fullRef = rawRef ? (rawRef.startsWith('/') && baseUrl ? `${baseUrl}${rawRef}` : rawRef) : '';
      const refHtml = fullRef
        ? `<div style="font-size:12px;margin-top:4px;"><a href="${escapeHtml(fullRef)}" style="color:#6d28d9;">View Attached Reference File</a></div>`
        : '';
      const lineTotal = Number(item.lineTotal || (item.unitPrice || 0) * item.quantity);
      const priceCell = showPriceColumn
        ? `<td style="padding:10px 8px;border-bottom:1px solid #e5e7eb;text-align:right;white-space:nowrap;">${lineTotal > 1 ? `₹${lineTotal.toLocaleString('en-IN')}` : '—'}</td>`
        : '';
      return `
        <tr>
          <td style="padding:10px 8px;border-bottom:1px solid #e5e7eb;">
            <strong>${escapeHtml(item.productName)}</strong>
            ${specs ? `<div style="font-size:12px;color:#555;">${specs}</div>` : ''}
            ${notes}
            ${refHtml}
          </td>
          <td style="padding:10px 8px;border-bottom:1px solid #e5e7eb;text-align:center;">${item.quantity}</td>
          ${priceCell}
        </tr>`;
    })
    .join('');

  const html = `
    <div style="font-family:Arial,sans-serif;max-width:640px;margin:0 auto;color:#111827;background:#ffffff;border:1px solid #e5e7eb;border-radius:8px;overflow:hidden;">
      <div style="background:#0b0b12;color:#f0d27a;padding:24px;">
        <h1 style="margin:0;font-size:20px;">New Order — Amigos 3D Printing World</h1>
        <p style="margin:6px 0 0;color:#d1d5db;font-size:14px;">Order ID: <strong>${escapeHtml(order.orderNumber)}</strong></p>
      </div>
      <div style="padding:24px;">
        <h2 style="font-size:15px;margin:0 0 12px;color:#111827;">Customer Details</h2>
        <p style="margin:4px 0;font-size:14px;"><strong>Name:</strong> ${escapeHtml(order.customerName)}</p>
        <p style="margin:4px 0;font-size:14px;"><strong>Mobile:</strong> ${escapeHtml(order.mobile)}</p>
        ${order.whatsapp ? `<p style="margin:4px 0;font-size:14px;"><strong>WhatsApp:</strong> ${escapeHtml(order.whatsapp)}</p>` : ''}
        <p style="margin:4px 0;font-size:14px;"><strong>Address:</strong> ${escapeHtml(order.address)}, ${escapeHtml(order.city)}, ${escapeHtml(order.state)} - ${escapeHtml(order.pinCode)}</p>
        ${order.orderNotes ? `<p style="margin:8px 0 0;font-size:14px;background:#f9fafb;padding:10px;border-radius:6px;"><strong>Order Notes:</strong> ${escapeHtml(order.orderNotes)}</p>` : ''}

        <h2 style="font-size:15px;margin:24px 0 8px;color:#111827;">Ordered Creations (${totalItems} ${totalItems === 1 ? 'Item' : 'Items'})</h2>
        <table style="width:100%;border-collapse:collapse;font-size:14px;">
          <thead>
            <tr style="background:#f9fafb;text-align:left;">
              <th style="padding:8px;border-bottom:1px solid #d1d5db;">Product &amp; Specifications</th>
              <th style="padding:8px;border-bottom:1px solid #d1d5db;text-align:center;">Qty</th>
              ${showPriceColumn ? '<th style="padding:8px;border-bottom:1px solid #d1d5db;text-align:right;">Total</th>' : ''}
            </tr>
          </thead>
          <tbody>${itemRows}</tbody>
        </table>
        ${showPriceColumn ? `<p style="margin:12px 0 0;text-align:right;font-size:15px;"><strong>Order Total: ₹${computedTotal.toLocaleString('en-IN')}</strong></p>` : ''}
      </div>
    </div>
  `;

  try {
    const resend = new Resend(apiKey);
    const { error } = await resend.emails.send({
      from: `Amigos 3D Orders <${fromEmail}>`,
      to: [adminEmail],
      subject: `New 3D Order ${order.orderNumber} — ${order.customerName} (${totalItems} ${totalItems === 1 ? 'Item' : 'Items'})`,
      html,
    });
    const sbAdmin = getSupabaseAdmin();
    if (error) {
      notifiedOrders.delete(order.orderNumber);
      if (sbAdmin) {
        await sbAdmin.from('orders').update({ email_status: 'failed' }).eq('order_number', order.orderNumber);
      }
      console.error('Resend API error:', error.message || 'rejected');
      sendJson(res, 200, {
        emailSent: false,
        status: 'failed',
        error: 'Email provider rejected the notification. Check RESEND_API_KEY and sender domain verification.',
      });
      return;
    }
    if (sbAdmin) {
      await sbAdmin.from('orders').update({ email_status: 'sent' }).eq('order_number', order.orderNumber);
    }
    sendJson(res, 200, { emailSent: true, status: 'sent' });
  } catch (err) {
    notifiedOrders.delete(order.orderNumber);
    console.error('Email dispatch error:', err instanceof Error ? err.message : 'unknown');
    sendJson(res, 200, { emailSent: false, status: 'failed', error: 'Unable to reach email service.' });
  }
}
