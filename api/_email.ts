import { z } from 'zod';
import { Resend } from 'resend';
import { DEFAULT_OWNER_EMAIL, escapeHtml, getSupabaseAdmin, safeLinkUrl } from './_shared.js';

export const orderItemNotifySchema = z.object({
  productName: z.string().min(1).max(160),
  quantity: z.number().int().min(1).max(200),
  imageUrl: z.string().max(600).optional(),
  unitPrice: z.number().min(0).max(10000000).optional(),
  lineTotal: z.number().min(0).max(100000000).optional(),
  selectedSize: z.string().max(60).optional(),
  selectedColor: z.string().max(60).optional(),
  selectedMaterial: z.string().max(80).optional(),
  customizationNotes: z.string().max(600).optional(),
  referenceFileUrl: z.string().max(600).optional(),
});

export const orderNotifySchema = z.object({
  orderId: z.string().max(128).optional(),
  orderNumber: z.string().min(6).max(40).regex(/^[A-Z0-9-]+$/),
  customerName: z.string().min(2).max(120),
  customerEmail: z.string().email().max(160).optional().or(z.literal('')),
  mobile: z.string().min(7).max(24),
  whatsapp: z.string().max(24).optional(),
  address: z.string().min(8).max(400),
  city: z.string().min(2).max(80),
  state: z.string().min(2).max(80),
  pinCode: z.string().min(4).max(12),
  orderNotes: z.string().max(1000).optional(),
  paymentMethod: z.string().max(80).optional(),
  paymentStatus: z.string().max(40).optional(),
  orderStatus: z.string().max(40).optional(),
  subtotal: z.number().min(0).max(100000000).optional(),
  shippingFee: z.number().min(0).max(100000).optional(),
  totalAmount: z.number().min(0).max(100000000).optional(),
  createdAt: z.string().max(60).optional(),
  items: z.array(orderItemNotifySchema).min(1).max(50),
});

export type OrderNotifyPayload = z.infer<typeof orderNotifySchema>;

export interface OrderEmailDispatchResult {
  emailSent: boolean;
  status: 'sent' | 'failed' | 'unconfigured';
  customerEmailSent?: boolean;
  customerEmailStatus?: 'sent' | 'failed' | 'skipped' | 'unconfigured';
  duplicate?: boolean;
  resendMessageId?: string;
  error?: string;
  message?: string;
}

const inMemorySentCache = new Map<string, number>();

function cleanMemoryCache(): void {
  const now = Date.now();
  for (const [k, ts] of inMemorySentCache.entries()) {
    if (now - ts > 24 * 60 * 60 * 1000) inMemorySentCache.delete(k);
  }
}

function formatInr(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `₹${safe.toLocaleString('en-IN')}`;
}

function formatIstDateTime(raw?: string): string {
  const d = raw ? new Date(raw) : new Date();
  const valid = Number.isNaN(d.getTime()) ? new Date() : d;
  return valid.toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    dateStyle: 'medium',
    timeStyle: 'short',
  }) + ' IST';
}

function resolveAbsoluteUrl(raw: string | undefined, baseUrl: string): string {
  const safe = safeLinkUrl(raw);
  if (!safe) return '';
  if (safe.startsWith('/')) {
    return baseUrl ? `${baseUrl}${safe}` : '';
  }
  return safe;
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

function isRetryableResendError(statusCode?: number, message?: string): boolean {
  if (statusCode === 429 || (statusCode !== undefined && statusCode >= 500)) return true;
  const m = (message || '').toLowerCase();
  return m.includes('rate limit') || m.includes('timeout') || m.includes('temporarily') || m.includes('network');
}

async function sendViaResendWithRetry(
  resend: Resend,
  params: Parameters<Resend['emails']['send']>[0],
  maxAttempts = 3,
): Promise<{ ok: boolean; id?: string; error?: string }> {
  let lastError = 'Unknown email provider error.';
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const resp = await resend.emails.send(params);
      if (!resp.error && resp.data?.id) {
        return { ok: true, id: resp.data.id };
      }
      const errObj = resp.error as { message?: string; statusCode?: number } | null;
      lastError = errObj?.message || 'Email provider rejected the request.';
      if (attempt < maxAttempts && isRetryableResendError(errObj?.statusCode, lastError)) {
        await sleep(350 * attempt);
        continue;
      }
      return { ok: false, error: lastError };
    } catch (err) {
      lastError = err instanceof Error ? err.message : 'Unable to reach email provider.';
      if (attempt < maxAttempts) {
        await sleep(350 * attempt);
        continue;
      }
      return { ok: false, error: lastError };
    }
  }
  return { ok: false, error: lastError };
}

async function persistEmailStatusToDb(
  orderNumber: string,
  update: {
    emailStatus: 'sent' | 'failed' | 'unconfigured';
    customerEmailStatus: 'sent' | 'failed' | 'skipped' | 'unconfigured';
    error?: string;
    resendId?: string;
  },
): Promise<void> {
  const sbAdmin = getSupabaseAdmin();
  if (!sbAdmin) return;
  try {
    const { data: existing } = await sbAdmin
      .from('orders')
      .select('email_attempts')
      .eq('order_number', orderNumber)
      .maybeSingle();

    const nextAttempts = Number((existing as { email_attempts?: number } | null)?.email_attempts || 0) + 1;
    const extendedPayload: Record<string, unknown> = {
      email_status: update.emailStatus,
      customer_email_status: update.customerEmailStatus,
      email_error: (update.error || '').slice(0, 1000),
      email_attempts: nextAttempts,
      ...(update.resendId ? { resend_message_id: update.resendId.slice(0, 120) } : {}),
      ...(update.emailStatus === 'sent' ? { email_sent_at: new Date().toISOString() } : {}),
    };

    const { error } = await sbAdmin
      .from('orders')
      .update(extendedPayload)
      .eq('order_number', orderNumber);

    if (error) {
      // Fallback for databases that have not yet run migration 20261225020000_order_email_tracking.sql
      await sbAdmin
        .from('orders')
        .update({ email_status: update.emailStatus })
        .eq('order_number', orderNumber);
    }
  } catch (err) {
    console.error('[orders/email] Failed to persist email status in Supabase:', err instanceof Error ? err.message : err);
  }
}

export function buildOrderEmailHtml(
  order: OrderNotifyPayload,
  options: { baseUrl: string; audience: 'admin' | 'customer' },
): string {
  const totalItems = order.items.reduce((sum, i) => sum + i.quantity, 0);
  const computedSubtotal = order.items.reduce((sum, i) => {
    const unit = Number(i.unitPrice || 0);
    const line = Number(i.lineTotal || unit * i.quantity);
    return sum + (line > 1 ? line : 0);
  }, 0);
  const subtotal = (order.subtotal || 0) > 1 ? Number(order.subtotal) : computedSubtotal;
  const shippingFee = Number(order.shippingFee || 0);
  const grandTotal =
    (order.totalAmount || 0) > 1
      ? Number(order.totalAmount)
      : subtotal > 0
        ? subtotal + shippingFee
        : 0;
  const showPrices = grandTotal > 1;
  const adminDashboardUrl = options.baseUrl ? `${options.baseUrl}/admin` : '';
  const orderDateText = formatIstDateTime(order.createdAt);

  const itemRows = order.items
    .map((item) => {
      const specs = [item.selectedSize, item.selectedColor, item.selectedMaterial]
        .filter((s): s is string => Boolean(s))
        .map(escapeHtml)
        .join(' · ');
      const notes = item.customizationNotes
        ? `<div style="font-size:12px;color:#6b7280;margin-top:4px;"><strong>Custom:</strong> ${escapeHtml(item.customizationNotes)}</div>`
        : '';
      const imgAbs = resolveAbsoluteUrl(item.imageUrl, options.baseUrl);
      const thumbHtml = imgAbs
        ? `<img src="${escapeHtml(imgAbs)}" alt="${escapeHtml(item.productName)}" width="56" height="56" style="width:56px;height:56px;object-fit:cover;border-radius:6px;border:1px solid #e5e7eb;display:block;" />`
        : `<div style="width:56px;height:56px;border-radius:6px;background:#f3f4f6;border:1px solid #e5e7eb;text-align:center;line-height:56px;font-size:11px;color:#6b7280;">3D</div>`;
      const refAbs = resolveAbsoluteUrl(item.referenceFileUrl, options.baseUrl);
      const refHtml = refAbs
        ? `<div style="font-size:12px;margin-top:4px;"><a href="${escapeHtml(refAbs)}" style="color:#6d28d9;text-decoration:underline;">View Reference File</a></div>`
        : '';
      const unitPrice = Number(item.unitPrice || 0);
      const lineTotal = Number(item.lineTotal || unitPrice * item.quantity);

      return `
        <tr>
          <td style="padding:12px 8px;border-bottom:1px solid #e5e7eb;vertical-align:top;width:68px;">${thumbHtml}</td>
          <td style="padding:12px 8px;border-bottom:1px solid #e5e7eb;vertical-align:top;">
            <div style="font-size:14px;font-weight:600;color:#111827;">${escapeHtml(item.productName)}</div>
            ${specs ? `<div style="font-size:12px;color:#4b5563;margin-top:2px;">${specs}</div>` : ''}
            ${notes}
            ${refHtml}
            <div style="font-size:12px;color:#6b7280;margin-top:4px;">Qty: <strong>${item.quantity}</strong>${showPrices && unitPrice > 1 ? ` × ${formatInr(unitPrice)}` : ''}</div>
          </td>
          ${
            showPrices
              ? `<td style="padding:12px 8px;border-bottom:1px solid #e5e7eb;vertical-align:top;text-align:right;white-space:nowrap;font-size:13px;font-weight:600;color:#111827;">${lineTotal > 1 ? formatInr(lineTotal) : '—'}</td>`
              : ''
          }
        </tr>`;
    })
    .join('');

  const heading =
    options.audience === 'admin'
      ? 'New Order Received'
      : `Thank You for Your Order, ${escapeHtml(order.customerName)}`;
  const subheading =
    options.audience === 'admin'
      ? 'A customer has placed an order on Amigos 3D Printing World.'
      : 'We have received your custom 3D print order. Our studio team in Yemmiganur will confirm your dispatch schedule shortly.';

  const adminCta =
    options.audience === 'admin' && adminDashboardUrl
      ? `<div style="margin-top:24px;text-align:center;">
          <a href="${escapeHtml(adminDashboardUrl)}" style="display:inline-block;background:#d4af37;color:#0b0b10;font-weight:700;font-size:14px;padding:12px 24px;border-radius:8px;text-decoration:none;">View Order in Admin Dashboard</a>
        </div>`
      : '';

  return `
  <!doctype html>
  <html>
    <body style="margin:0;padding:16px;background:#f3f4f6;font-family:Arial,Helvetica,sans-serif;color:#111827;">
      <div style="max-width:640px;margin:0 auto;background:#ffffff;border:1px solid #e5e7eb;border-radius:12px;overflow:hidden;">
        <div style="background:#0b0b12;color:#ffffff;padding:24px 28px;border-bottom:3px solid #d4af37;">
          <div style="font-size:11px;letter-spacing:2px;text-transform:uppercase;color:#d4af37;">Amigos 3D Printing World</div>
          <h1 style="margin:8px 0 4px;font-size:22px;color:#ffffff;">${heading}</h1>
          <p style="margin:0;font-size:13px;color:#d1d5db;">${subheading}</p>
        </div>

        <div style="padding:24px 28px;">
          <table style="width:100%;border-collapse:collapse;background:#f9fafb;border:1px solid #e5e7eb;border-radius:8px;margin-bottom:20px;">
            <tr>
              <td style="padding:12px 14px;font-size:13px;">
                <div style="color:#6b7280;font-size:11px;text-transform:uppercase;">Order ID</div>
                <div style="font-weight:700;color:#111827;font-family:monospace;font-size:15px;">${escapeHtml(order.orderNumber)}</div>
              </td>
              <td style="padding:12px 14px;font-size:13px;text-align:right;">
                <div style="color:#6b7280;font-size:11px;text-transform:uppercase;">Order Date</div>
                <div style="color:#111827;font-weight:600;">${escapeHtml(orderDateText)}</div>
              </td>
            </tr>
            <tr>
              <td style="padding:0 14px 12px;font-size:12px;color:#374151;">
                <strong>Status:</strong> ${escapeHtml(order.orderStatus || 'Pending Confirmation')}
              </td>
              <td style="padding:0 14px 12px;font-size:12px;color:#374151;text-align:right;">
                <strong>Payment:</strong> ${escapeHtml(order.paymentMethod || 'Studio Confirmation / COD')} (${escapeHtml(order.paymentStatus || 'Pending')})
              </td>
            </tr>
          </table>

          <h2 style="font-size:14px;text-transform:uppercase;letter-spacing:0.8px;color:#374151;margin:0 0 10px;border-bottom:1px solid #e5e7eb;padding-bottom:6px;">Customer &amp; Delivery Details</h2>
          <p style="margin:4px 0;font-size:14px;"><strong>Name:</strong> ${escapeHtml(order.customerName)}</p>
          <p style="margin:4px 0;font-size:14px;"><strong>Phone:</strong> <a href="tel:${escapeHtml(order.mobile)}" style="color:#111827;text-decoration:none;">${escapeHtml(order.mobile)}</a></p>
          ${order.whatsapp ? `<p style="margin:4px 0;font-size:14px;"><strong>WhatsApp:</strong> ${escapeHtml(order.whatsapp)}</p>` : ''}
          ${order.customerEmail ? `<p style="margin:4px 0;font-size:14px;"><strong>Email:</strong> ${escapeHtml(order.customerEmail)}</p>` : ''}
          <p style="margin:4px 0;font-size:14px;"><strong>Delivery Address:</strong> ${escapeHtml(order.address)}, ${escapeHtml(order.city)}, ${escapeHtml(order.state)} - ${escapeHtml(order.pinCode)}</p>
          ${order.orderNotes ? `<p style="margin:10px 0 0;font-size:13px;background:#fffbeb;border:1px solid #fde68a;padding:10px 12px;border-radius:6px;color:#92400e;"><strong>Customer Notes:</strong> ${escapeHtml(order.orderNotes)}</p>` : ''}

          <h2 style="font-size:14px;text-transform:uppercase;letter-spacing:0.8px;color:#374151;margin:24px 0 8px;border-bottom:1px solid #e5e7eb;padding-bottom:6px;">Ordered Items (${totalItems})</h2>
          <table style="width:100%;border-collapse:collapse;">
            <tbody>${itemRows}</tbody>
          </table>

          ${
            showPrices
              ? `<div style="margin-top:16px;text-align:right;font-size:14px;color:#374151;">
                  <div>Subtotal: <strong>${formatInr(subtotal)}</strong></div>
                  ${shippingFee > 0 ? `<div style="margin-top:4px;">Shipping: <strong>${formatInr(shippingFee)}</strong></div>` : ''}
                  <div style="margin-top:8px;font-size:17px;color:#111827;">Total: <strong style="color:#92400e;">${formatInr(grandTotal)}</strong></div>
                </div>`
              : `<div style="margin-top:16px;text-align:right;font-size:14px;color:#374151;">Total Items: <strong>${totalItems}</strong></div>`
          }

          ${adminCta}
        </div>

        <div style="background:#f9fafb;border-top:1px solid #e5e7eb;padding:16px 28px;font-size:12px;color:#6b7280;text-align:center;">
          Amigos 3D Printing World · Yemmiganur, Andhra Pradesh, India<br />
          <a href="tel:+918341646378" style="color:#6d28d9;text-decoration:none;">8341646378</a> ·
          <a href="https://wa.me/918341646378" style="color:#6d28d9;text-decoration:none;">WhatsApp</a> ·
          <a href="mailto:amigos3dworld@gmail.com" style="color:#6d28d9;text-decoration:none;">amigos3dworld@gmail.com</a> ·
          <a href="https://www.instagram.com/amigos_3d_printer/" style="color:#6d28d9;text-decoration:none;">Instagram</a>
        </div>
      </div>
    </body>
  </html>`;
}

export async function dispatchOrderNotificationEmails(
  input: OrderNotifyPayload,
  options: { forceRetry?: boolean; requestOrigin?: string } = {},
): Promise<OrderEmailDispatchResult> {
  cleanMemoryCache();
  const forceRetry = Boolean(options.forceRetry);
  const sbAdmin = getSupabaseAdmin();

  let orderData: OrderNotifyPayload = input;

  // Verify the order actually exists in Supabase & prevent duplicate sends across serverless instances
  if (sbAdmin) {
    try {
      const { data: dbOrder, error: dbErr } = await sbAdmin
        .from('orders')
        .select('*')
        .eq('order_number', input.orderNumber)
        .maybeSingle();

      if (dbErr) {
        console.error('[orders/email] Supabase lookup warning:', dbErr.message);
      } else if (!dbOrder) {
        console.error(`[orders/email] Blocked email for non-existent order_number=${input.orderNumber}`);
        return {
          emailSent: false,
          status: 'failed',
          error: 'Order could not be verified in the database.',
        };
      } else {
        const row = dbOrder as Record<string, unknown>;
        if (!forceRetry && row.email_status === 'sent') {
          return {
            emailSent: true,
            status: 'sent',
            duplicate: true,
            customerEmailStatus: (row.customer_email_status as OrderEmailDispatchResult['customerEmailStatus']) || 'skipped',
          };
        }

        const { data: dbItems } = await sbAdmin
          .from('order_items')
          .select('*')
          .eq('order_id', String(row.id));

        if (dbItems && dbItems.length > 0) {
          orderData = {
            orderId: String(row.id),
            orderNumber: String(row.order_number),
            customerName: String(row.customer_name || input.customerName),
            customerEmail: String(row.customer_email || input.customerEmail || ''),
            mobile: String(row.mobile || input.mobile),
            whatsapp: String(row.whatsapp || input.whatsapp || ''),
            address: String(row.address || input.address),
            city: String(row.city || input.city),
            state: String(row.state || input.state),
            pinCode: String(row.pin_code || input.pinCode),
            orderNotes: String(row.order_notes || input.orderNotes || ''),
            paymentMethod: String(row.payment_method || input.paymentMethod || 'Studio Confirmation / COD'),
            paymentStatus: String(row.payment_status || input.paymentStatus || 'Pending'),
            orderStatus: String(row.status || input.orderStatus || 'Pending Confirmation'),
            subtotal: Number(row.subtotal ?? input.subtotal ?? 0),
            shippingFee: Number(row.shipping_fee ?? input.shippingFee ?? 0),
            totalAmount: Number(row.total_amount ?? input.totalAmount ?? 0),
            createdAt: String(row.created_at || input.createdAt || new Date().toISOString()),
            items: dbItems.map((it) => {
              const itemRow = it as Record<string, unknown>;
              return {
                productName: String(itemRow.product_name),
                quantity: Number(itemRow.quantity || 1),
                imageUrl: String(itemRow.image_url || ''),
                unitPrice: Number(itemRow.unit_price || 0),
                lineTotal: Number(itemRow.line_total || 0),
                selectedSize: String(itemRow.selected_size || ''),
                selectedColor: String(itemRow.selected_color || ''),
                selectedMaterial: String(itemRow.selected_material || ''),
                customizationNotes: String(itemRow.customization_notes || ''),
                referenceFileUrl: String(itemRow.reference_file_url || ''),
              };
            }),
          };
        }
      }
    } catch (err) {
      console.error('[orders/email] DB verification error:', err instanceof Error ? err.message : err);
    }
  } else if (!forceRetry && inMemorySentCache.has(orderData.orderNumber)) {
    return { emailSent: true, status: 'sent', duplicate: true };
  }

  const apiKey = process.env.RESEND_API_KEY?.trim();
  const adminEmail = process.env.ADMIN_EMAIL?.trim() || DEFAULT_OWNER_EMAIL;
  const fromEmail = process.env.RESEND_FROM_EMAIL?.trim() || 'onboarding@resend.dev';
  const baseUrl = (process.env.APP_URL || options.requestOrigin || '').trim().replace(/\/$/, '');

  if (!apiKey) {
    console.warn(`[orders/email] RESEND_API_KEY not configured for order ${orderData.orderNumber}`);
    await persistEmailStatusToDb(orderData.orderNumber, {
      emailStatus: 'unconfigured',
      customerEmailStatus: orderData.customerEmail ? 'unconfigured' : 'skipped',
      error: 'RESEND_API_KEY is not configured in server environment variables.',
    });
    return {
      emailSent: false,
      status: 'unconfigured',
      customerEmailStatus: orderData.customerEmail ? 'unconfigured' : 'skipped',
      message: 'Order saved in database. Set RESEND_API_KEY on the server to enable automatic email alerts.',
    };
  }

  const resend = new Resend(apiKey);
  const totalItems = orderData.items.reduce((sum, i) => sum + i.quantity, 0);
  const adminHtml = buildOrderEmailHtml(orderData, { baseUrl, audience: 'admin' });

  const adminSend = await sendViaResendWithRetry(resend, {
    from: `Amigos 3D Orders <${fromEmail}>`,
    to: [adminEmail],
    replyTo: orderData.customerEmail || undefined,
    subject: `New 3D Order ${orderData.orderNumber} — ${orderData.customerName} (${totalItems} ${totalItems === 1 ? 'Item' : 'Items'})`,
    html: adminHtml,
  });

  if (!adminSend.ok) {
    const adminErr = adminSend.error || 'Unknown email provider error.';
    console.error(
      `[orders/email] Admin email FAILED for ${orderData.orderNumber} (to=${adminEmail}, from=${fromEmail}): ${adminErr}`,
    );
    await persistEmailStatusToDb(orderData.orderNumber, {
      emailStatus: 'failed',
      customerEmailStatus: orderData.customerEmail ? 'failed' : 'skipped',
      error: adminErr,
    });
    return {
      emailSent: false,
      status: 'failed',
      customerEmailStatus: orderData.customerEmail ? 'failed' : 'skipped',
      error: `Email provider error: ${adminErr}`,
    };
  }

  inMemorySentCache.set(orderData.orderNumber, Date.now());
  console.log(`[orders/email] Admin email SENT for ${orderData.orderNumber} -> ${adminEmail} (id=${adminSend.id})`);

  // Send optional customer confirmation email when a valid customer email was supplied
  let customerEmailStatus: OrderEmailDispatchResult['customerEmailStatus'] = 'skipped';
  let customerEmailSent = false;
  if (orderData.customerEmail && orderData.customerEmail.includes('@')) {
    const custHtml = buildOrderEmailHtml(orderData, { baseUrl, audience: 'customer' });
    const custSend = await sendViaResendWithRetry(resend, {
      from: `Amigos 3D Printing World <${fromEmail}>`,
      to: [orderData.customerEmail],
      replyTo: adminEmail,
      subject: `Order Confirmed: ${orderData.orderNumber} — Amigos 3D Printing World`,
      html: custHtml,
    });
    if (custSend.ok) {
      customerEmailSent = true;
      customerEmailStatus = 'sent';
      console.log(`[orders/email] Customer confirmation SENT for ${orderData.orderNumber} -> ${orderData.customerEmail} (id=${custSend.id})`);
    } else {
      customerEmailStatus = 'failed';
      console.warn(`[orders/email] Customer confirmation FAILED for ${orderData.orderNumber} (from=${fromEmail}): ${custSend.error}`);
    }
  }

  await persistEmailStatusToDb(orderData.orderNumber, {
    emailStatus: 'sent',
    customerEmailStatus,
    resendId: adminSend.id,
  });

  return {
    emailSent: true,
    status: 'sent',
    customerEmailSent,
    customerEmailStatus,
    resendMessageId: adminSend.id,
  };
}
