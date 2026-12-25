import path from 'path';
import crypto from 'crypto';
import type { IncomingMessage, ServerResponse } from 'http';
import multer from 'multer';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export const BOOTSTRAPPED_ADMIN_EMAILS = new Set(['iamayyubansari@gmail.com', 'amigos3dworld@gmail.com']);
export const DEFAULT_OWNER_EMAIL = 'amigos3dworld@gmail.com';
export const PRODUCT_ASSETS_BUCKET = 'product-assets';
export const CUSTOM_REFERENCES_BUCKET = 'custom-references';

export interface VercelLikeRequest extends IncomingMessage {
  body?: unknown;
  query?: Record<string, string | string[] | undefined>;
  method?: string;
  headers: Record<string, string | string[] | undefined>;
  file?: Express.Multer.File;
}

export interface VercelLikeResponse extends ServerResponse {
  status(code: number): VercelLikeResponse;
  json(payload: unknown): VercelLikeResponse;
}

export function getSupabaseAdmin(): SupabaseClient | null {
  const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!url || !serviceKey) return null;
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export function getClientIp(req: VercelLikeRequest): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim();
  }
  return req.socket?.remoteAddress || 'unknown';
}

const rateBuckets = new Map<string, number[]>();
export function isRateLimited(key: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  const history = (rateBuckets.get(key) || []).filter((t) => now - t < windowMs);
  if (history.length >= maxRequests) {
    rateBuckets.set(key, history);
    return true;
  }
  history.push(now);
  rateBuckets.set(key, history);
  return false;
}

export function escapeHtml(raw: string): string {
  return String(raw)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function safeLinkUrl(raw?: string): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  if (trimmed.startsWith('/uploads/')) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return trimmed;
    }
    return '';
  } catch {
    return '';
  }
}

export function setSecurityHeaders(res: VercelLikeResponse): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
}

export function sendJson(res: VercelLikeResponse, statusCode: number, body: unknown): void {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(body));
}

export async function readJsonBody(req: VercelLikeRequest): Promise<unknown> {
  if (req.body && typeof req.body === 'object') {
    return req.body;
  }
  if (typeof req.body === 'string') {
    return JSON.parse(req.body);
  }
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    if (Buffer.concat(chunks).length > 1024 * 1024) {
      throw new Error('Request payload too large.');
    }
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  return raw ? JSON.parse(raw) : {};
}

const ALLOWED_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.glb', '.gltf', '.stl']);
const MIME_BY_EXT: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.stl': 'application/octet-stream',
};

function validateHeader(ext: string, buf: Buffer): boolean {
  if (ext === '.jpg' || ext === '.jpeg') {
    return buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (ext === '.png') {
    return buf.length >= 4 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  }
  if (ext === '.webp') {
    return buf.length >= 12 && buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP';
  }
  if (ext === '.glb') {
    return buf.length >= 4 && buf.subarray(0, 4).toString('ascii') === 'glTF';
  }
  if (ext === '.gltf') {
    return buf.subarray(0, 128).toString('utf8').trimStart().startsWith('{');
  }
  if (ext === '.stl') {
    if (buf.length >= 84) return true;
    return buf.subarray(0, 16).toString('utf8').trimStart().toLowerCase().startsWith('solid');
  }
  return false;
}

const uploadMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 25 * 1024 * 1024,
  },
}).single('file');

export function parseMultipartFile(req: VercelLikeRequest): Promise<Express.Multer.File> {
  return new Promise((resolve, reject) => {
    uploadMiddleware(req as unknown as Parameters<typeof uploadMiddleware>[0], {} as Parameters<typeof uploadMiddleware>[1], (err: unknown) => {
      if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          reject(new Error('File is too large. Images up to 5 MB and 3D models up to 25 MB are supported.'));
        } else {
          reject(new Error(err.message || 'Upload error.'));
        }
        return;
      }
      if (err) {
        reject(err instanceof Error ? err : new Error('Unable to parse uploaded file.'));
        return;
      }
      if (!req.file) {
        reject(new Error('No file uploaded.'));
        return;
      }
      resolve(req.file);
    });
  });
}

export async function uploadToSupabaseStorage(
  file: Express.Multer.File,
  isPrivate: boolean,
  prefix: string,
): Promise<{ url: string; format: string; size: number; path: string }> {
  const ext = path.extname(file.originalname || '').toLowerCase();
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    throw new Error('Unsupported file type. Allowed: JPG, PNG, WEBP, GLB, GLTF, STL.');
  }
  const isImage = ext === '.jpg' || ext === '.jpeg' || ext === '.png' || ext === '.webp';
  const maxBytes = isImage ? 5 * 1024 * 1024 : 25 * 1024 * 1024;
  if (file.size > maxBytes) {
    throw new Error(isImage ? 'Images must be 5 MB or smaller.' : '3D model files must be 25 MB or smaller.');
  }
  if (!validateHeader(ext, file.buffer)) {
    throw new Error('File contents do not match the declared file extension.');
  }

  const sbAdmin = getSupabaseAdmin();
  if (!sbAdmin) {
    throw new Error(
      'Supabase Storage is not configured. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in Vercel Environment Variables.',
    );
  }

  const bucket = isPrivate ? CUSTOM_REFERENCES_BUCKET : PRODUCT_ASSETS_BUCKET;
  const safeName = `${prefix}${crypto.randomUUID()}${ext}`;
  const objectPath = `${isPrivate ? 'references' : 'catalog'}/${safeName}`;
  const mimeType = MIME_BY_EXT[ext] || 'application/octet-stream';

  const { error: uploadErr } = await sbAdmin.storage.from(bucket).upload(objectPath, file.buffer, {
    contentType: mimeType,
    cacheControl: '86400',
    upsert: false,
  });
  if (uploadErr) {
    throw new Error(`Storage upload failed: ${uploadErr.message}`);
  }

  if (isPrivate) {
    const { data: signedData, error: signErr } = await sbAdmin.storage
      .from(bucket)
      .createSignedUrl(objectPath, 60 * 60 * 24 * 7);
    if (signErr || !signedData?.signedUrl) {
      throw new Error('File uploaded, but signed URL generation failed.');
    }
    return { url: signedData.signedUrl, format: ext.replace('.', ''), size: file.size, path: objectPath };
  }

  const { data: pubData } = sbAdmin.storage.from(bucket).getPublicUrl(objectPath);
  return { url: pubData.publicUrl, format: ext.replace('.', ''), size: file.size, path: objectPath };
}

export async function verifyAdminRequest(req: VercelLikeRequest): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  const rawHeader = req.headers.authorization;
  const authHeader = typeof rawHeader === 'string' ? rawHeader : '';
  if (!authHeader.startsWith('Bearer ')) {
    return { ok: false, status: 401, error: 'Authentication required.' };
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    return { ok: false, status: 401, error: 'Missing authentication token.' };
  }

  const sbAdmin = getSupabaseAdmin();
  if (!sbAdmin) {
    return { ok: false, status: 503, error: 'Supabase server credentials are not configured.' };
  }

  try {
    const { data, error } = await sbAdmin.auth.getUser(token);
    if (error || !data.user) {
      return { ok: false, status: 401, error: 'Invalid or expired session token.' };
    }
    if (!data.user.email || !data.user.email_confirmed_at) {
      return { ok: false, status: 403, error: 'Verified email required.' };
    }
    const normalized = data.user.email.trim().toLowerCase();
    const configuredAdmin = (process.env.ADMIN_EMAIL || DEFAULT_OWNER_EMAIL).trim().toLowerCase();
    let authorized = BOOTSTRAPPED_ADMIN_EMAILS.has(normalized) || normalized === configuredAdmin;
    if (!authorized) {
      const { data: adminRow } = await sbAdmin
        .from('admins')
        .select('role')
        .eq('user_id', data.user.id)
        .maybeSingle();
      authorized = Boolean(adminRow);
    }
    if (!authorized) {
      return { ok: false, status: 403, error: 'Admin privileges required.' };
    }
    return { ok: true };
  } catch {
    return { ok: false, status: 401, error: 'Invalid or expired session token.' };
  }
}
