import {
  getClientIp,
  isRateLimited,
  parseMultipartFile,
  sendJson,
  setSecurityHeaders,
  uploadToSupabaseStorage,
  type VercelLikeRequest,
  type VercelLikeResponse,
} from '../_shared.js';

export const config = {
  api: {
    bodyParser: false,
  },
};

export default async function handler(req: VercelLikeRequest, res: VercelLikeResponse) {
  setSecurityHeaders(res);
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed.' });
    return;
  }
  const ip = getClientIp(req);
  if (isRateLimited(`upload:${ip}`, 10, 15 * 60 * 1000)) {
    sendJson(res, 429, { error: 'Too many uploads. Please wait a few minutes.' });
    return;
  }
  try {
    const file = await parseMultipartFile(req);
    const result = await uploadToSupabaseStorage(file, true, 'custom-');
    sendJson(res, 201, result);
  } catch (err) {
    sendJson(res, 400, { error: err instanceof Error ? err.message : 'Upload failed.' });
  }
}
