import { z } from 'zod';
import {
  getSupabaseAdmin,
  readJsonBody,
  sendJson,
  setSecurityHeaders,
  verifyAdminRequest,
  type VercelLikeRequest,
  type VercelLikeResponse,
} from '../_shared.js';
import { dispatchOrderNotificationEmails } from '../_email.js';

const retrySchema = z.object({
  orderNumber: z.string().min(6).max(40).regex(/^[A-Z0-9-]+$/),
});

export default async function handler(req: VercelLikeRequest, res: VercelLikeResponse) {
  setSecurityHeaders(res);
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed.' });
    return;
  }
  const auth = await verifyAdminRequest(req);
  if (!auth.ok) {
    sendJson(res, auth.status, { error: auth.error });
    return;
  }

  let body: unknown;
  try {
    body = await readJsonBody(req);
  } catch {
    sendJson(res, 400, { error: 'Invalid JSON request body.' });
    return;
  }

  const parsed = retrySchema.safeParse(body);
  if (!parsed.success) {
    sendJson(res, 400, { error: 'Invalid order number.' });
    return;
  }

  const sbAdmin = getSupabaseAdmin();
  if (!sbAdmin) {
    sendJson(res, 503, { error: 'Supabase server credentials are not configured.' });
    return;
  }

  const { data: orderRow, error: orderErr } = await sbAdmin
    .from('orders')
    .select('*')
    .eq('order_number', parsed.data.orderNumber)
    .maybeSingle();

  if (orderErr || !orderRow) {
    sendJson(res, 404, { error: 'Order not found.' });
    return;
  }

  const row = orderRow as Record<string, unknown>;
  const { data: itemRows } = await sbAdmin
    .from('order_items')
    .select('*')
    .eq('order_id', String(row.id));

  const proto = typeof req.headers['x-forwarded-proto'] === 'string' ? req.headers['x-forwarded-proto'] : 'https';
  const host = typeof req.headers.host === 'string' ? req.headers.host : '';
  const requestOrigin = host ? `${proto}://${host}` : '';

  const result = await dispatchOrderNotificationEmails(
    {
      orderId: String(row.id),
      orderNumber: String(row.order_number),
      customerName: String(row.customer_name || ''),
      customerEmail: String(row.customer_email || ''),
      mobile: String(row.mobile || ''),
      whatsapp: String(row.whatsapp || ''),
      address: String(row.address || ''),
      city: String(row.city || ''),
      state: String(row.state || ''),
      pinCode: String(row.pin_code || ''),
      orderNotes: String(row.order_notes || ''),
      paymentMethod: String(row.payment_method || 'Studio Confirmation / COD'),
      paymentStatus: String(row.payment_status || 'Pending'),
      orderStatus: String(row.status || 'Pending Confirmation'),
      subtotal: Number(row.subtotal || 0),
      shippingFee: Number(row.shipping_fee || 0),
      totalAmount: Number(row.total_amount || 0),
      createdAt: String(row.created_at || new Date().toISOString()),
      items: (itemRows && itemRows.length > 0 ? itemRows : [{ product_name: '3D Print Order', quantity: 1 }]).map((it) => {
        const ir = it as Record<string, unknown>;
        return {
          productName: String(ir.product_name || '3D Creation'),
          quantity: Number(ir.quantity || 1),
          imageUrl: String(ir.image_url || ''),
          unitPrice: Number(ir.unit_price || 0),
          lineTotal: Number(ir.line_total || 0),
          selectedSize: String(ir.selected_size || ''),
          selectedColor: String(ir.selected_color || ''),
          selectedMaterial: String(ir.selected_material || ''),
          customizationNotes: String(ir.customization_notes || ''),
          referenceFileUrl: String(ir.reference_file_url || ''),
        };
      }),
    },
    { forceRetry: true, requestOrigin },
  );

  sendJson(res, 200, result);
}
