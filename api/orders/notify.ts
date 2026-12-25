import {
  getClientIp,
  isRateLimited,
  readJsonBody,
  sendJson,
  setSecurityHeaders,
  type VercelLikeRequest,
  type VercelLikeResponse,
} from '../_shared.js';
import { dispatchOrderNotificationEmails, orderNotifySchema } from '../_email.js';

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
    sendJson(res, 400, {
      emailSent: false,
      status: 'failed',
      error: 'Invalid order notification payload.',
    });
    return;
  }

  const proto = typeof req.headers['x-forwarded-proto'] === 'string' ? req.headers['x-forwarded-proto'] : 'https';
  const host = typeof req.headers.host === 'string' ? req.headers.host : '';
  const requestOrigin = host ? `${proto}://${host}` : '';

  const result = await dispatchOrderNotificationEmails(parsed.data, {
    forceRetry: false,
    requestOrigin,
  });
  sendJson(res, 200, result);
}
