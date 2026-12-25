import {
  parseMultipartFile,
  sendJson,
  setSecurityHeaders,
  uploadToSupabaseStorage,
  verifyAdminRequest,
  type VercelLikeRequest,
  type VercelLikeResponse,
} from './_shared.js';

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
  const authResult = await verifyAdminRequest(req);
  if (!authResult.ok) {
    sendJson(res, authResult.status, { error: authResult.error });
    return;
  }
  try {
    const file = await parseMultipartFile(req);
    const rawBucket = req.query?.bucket;
    const requestedBucket =
      typeof rawBucket === 'string'
        ? rawBucket.trim()
        : Array.isArray(rawBucket)
          ? rawBucket[0]?.trim()
          : undefined;
    const result = await uploadToSupabaseStorage(file, false, 'asset-', requestedBucket);
    sendJson(res, 201, result);
  } catch (err) {
    sendJson(res, 400, { error: err instanceof Error ? err.message : 'Upload failed.' });
  }
}
