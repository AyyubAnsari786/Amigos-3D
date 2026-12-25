import { z } from 'zod';
import { Resend } from 'resend';
import {
  DEFAULT_OWNER_EMAIL,
  escapeHtml,
  getClientIp,
  isRateLimited,
  readJsonBody,
  sendJson,
  setSecurityHeaders,
  type VercelLikeRequest,
  type VercelLikeResponse,
} from '../_shared.js';

const contactNotifySchema = z.object({
  name: z.string().min(2).max(120),
  email: z.string().email().max(160),
  phone: z.string().max(24).optional(),
  subject: z.string().max(160).optional(),
  message: z.string().min(5).max(2000),
});

export default async function handler(req: VercelLikeRequest, res: VercelLikeResponse) {
  setSecurityHeaders(res);
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed.' });
    return;
  }
  const ip = getClientIp(req);
  if (isRateLimited(`contact:${ip}`, 10, 15 * 60 * 1000)) {
    sendJson(res, 429, { emailSent: false, error: 'Too many messages. Please try again later.' });
    return;
  }

  let body: unknown;
  try {
    body = await readJsonBody(req);
  } catch {
    sendJson(res, 400, { emailSent: false, error: 'Invalid JSON request body.' });
    return;
  }

  const parsed = contactNotifySchema.safeParse(body);
  if (!parsed.success) {
    sendJson(res, 400, { emailSent: false, error: 'Please complete all required fields.' });
    return;
  }

  const apiKey = process.env.RESEND_API_KEY?.trim();
  const adminEmail = process.env.ADMIN_EMAIL?.trim() || DEFAULT_OWNER_EMAIL;
  const fromEmail = process.env.RESEND_FROM_EMAIL?.trim() || 'onboarding@resend.dev';

  if (!apiKey) {
    sendJson(res, 200, { emailSent: false, status: 'unconfigured' });
    return;
  }

  const data = parsed.data;
  try {
    const resend = new Resend(apiKey);
    const { error } = await resend.emails.send({
      from: `Amigos 3D Contact <${fromEmail}>`,
      to: [adminEmail],
      replyTo: data.email,
      subject: `Contact Inquiry: ${data.subject || 'General Message'} — ${data.name}`,
      html: `
        <div style="font-family:Arial,sans-serif;max-width:600px;color:#111827;">
          <h2>New Inquiry — Amigos 3D Printing World</h2>
          <p><strong>Name:</strong> ${escapeHtml(data.name)}</p>
          <p><strong>Email:</strong> ${escapeHtml(data.email)}</p>
          ${data.phone ? `<p><strong>Phone:</strong> ${escapeHtml(data.phone)}</p>` : ''}
          ${data.subject ? `<p><strong>Subject:</strong> ${escapeHtml(data.subject)}</p>` : ''}
          <p><strong>Message:</strong><br/>${escapeHtml(data.message).replace(/\n/g, '<br/>')}</p>
        </div>
      `,
    });
    if (error) {
      console.error('[contact/notify] Resend error:', error.message || error);
      sendJson(res, 200, { emailSent: false, status: 'failed', error: error.message });
      return;
    }
    sendJson(res, 200, { emailSent: true, status: 'sent' });
  } catch (err) {
    console.error('[contact/notify] Unexpected error:', err instanceof Error ? err.message : err);
    sendJson(res, 200, { emailSent: false, status: 'failed' });
  }
}
