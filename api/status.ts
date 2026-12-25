import { sendJson, setSecurityHeaders, type VercelLikeRequest, type VercelLikeResponse } from './_shared.js';

export default function handler(req: VercelLikeRequest, res: VercelLikeResponse) {
  setSecurityHeaders(res);
  if (req.method !== 'GET') {
    sendJson(res, 405, { error: 'Method not allowed.' });
    return;
  }
  const supabaseReady = Boolean(
    (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL)?.trim() &&
      process.env.SUPABASE_SERVICE_ROLE_KEY?.trim(),
  );
  const fromEmail = process.env.RESEND_FROM_EMAIL?.trim() || 'onboarding@resend.dev';
  sendJson(res, 200, {
    ok: true,
    supabaseConfigured: supabaseReady,
    emailConfigured: Boolean(process.env.RESEND_API_KEY?.trim()),
    emailSenderConfigured: fromEmail !== 'onboarding@resend.dev',
    uploadConfigured: supabaseReady,
    whatsappConfigured: Boolean(process.env.STORE_WHATSAPP?.trim()),
  });
}
