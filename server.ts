import express from 'express';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import multer from 'multer';
import dotenv from 'dotenv';
import { z } from 'zod';
import { Resend } from 'resend';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { createServer as createViteServer } from 'vite';
import { dispatchOrderNotificationEmails, orderNotifySchema } from './api/_email.js';

dotenv.config();

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

const AUTHORIZED_ADMIN_EMAIL = 'amigos3dworld@gmail.com';
const DEFAULT_OWNER_EMAIL = 'amigos3dworld@gmail.com';
const PUBLIC_MEDIA_BUCKETS = new Set([
  'product-images',
  'product-videos',
  'printer-images',
  'inventory-media',
  'product-assets',
]);
const PRODUCT_ASSETS_BUCKET = 'product-images';
const CUSTOM_REFERENCES_BUCKET = 'custom-references';

function getSupabaseAdmin(): SupabaseClient | null {
  const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!url || !serviceKey) return null;
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function getSupabasePublicServer(): SupabaseClient | null {
  const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
  const anonKey = (process.env.VITE_SUPABASE_ANON_KEY || '').trim();
  if (!url || !anonKey) return null;
  return createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

const app = express();
app.set('trust proxy', true);
app.use(express.json({ limit: '1mb' }));

// Security headers
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

// Local fallback directory (used only in non-serverless preview when Supabase Storage isn't configured)
const uploadsDir = path.resolve(process.cwd(), 'uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

const ALLOWED_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.webm', '.glb', '.gltf', '.stl']);
const MIME_BY_EXT: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.webm': 'video/webm',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.stl': 'application/octet-stream',
};

const storage = multer.memoryStorage();
const upload = multer({
  storage,
  limits: {
    fileSize: 50 * 1024 * 1024, // 50MB max for WEBM videos
  },
});

function handleSingleUpload(req: express.Request, res: express.Response, next: express.NextFunction) {
  upload.single('file')(req, res, (err: unknown) => {
    if (err instanceof multer.MulterError) {
      const msg =
        err.code === 'LIMIT_FILE_SIZE'
          ? 'File is too large. Images up to 8 MB, 3D models up to 25 MB, and WEBM videos up to 50 MB are supported.'
          : err.message || 'Upload error.';
      res.status(err.code === 'LIMIT_FILE_SIZE' ? 413 : 400).json({ error: msg });
      return;
    }
    if (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to parse uploaded file.' });
      return;
    }
    next();
  });
}

// Sliding-window rate limiter per IP
const rateBuckets = new Map<string, number[]>();
function isRateLimited(key: string, maxRequests: number, windowMs: number): boolean {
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

function escapeHtml(raw: string): string {
  return String(raw)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function validateFileBufferHeader(ext: string, buf: Buffer): boolean {
  if (ext === '.jpg' || ext === '.jpeg') {
    return buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (ext === '.png') {
    return buf.length >= 4 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  }
  if (ext === '.webp') {
    return buf.length >= 12 && buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP';
  }
  if (ext === '.webm') {
    // EBML header magic bytes for Matroska / WebM: 0x1A 0x45 0xDF 0xA3
    return buf.length >= 4 && buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3;
  }
  if (ext === '.glb') {
    return buf.length >= 4 && buf.subarray(0, 4).toString('ascii') === 'glTF';
  }
  if (ext === '.gltf') {
    const trimmed = buf.subarray(0, 128).toString('utf8').trimStart();
    return trimmed.startsWith('{');
  }
  if (ext === '.stl') {
    if (buf.length >= 84) return true;
    const head = buf.subarray(0, 16).toString('utf8').trimStart().toLowerCase();
    return head.startsWith('solid');
  }
  return false;
}

async function requireAdmin(req: express.Request, res: express.Response, next: express.NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Missing authentication token.' });
    return;
  }

  const client = getSupabaseAdmin() || getSupabasePublicServer();
  if (!client) {
    res.status(503).json({ error: 'Supabase authentication is not configured on the server.' });
    return;
  }

  try {
    const { data, error } = await client.auth.getUser(token);
    if (error || !data.user) {
      res.status(401).json({ error: 'Invalid or expired session token.' });
      return;
    }

    const user = data.user;
    if (!user.email || !user.email_confirmed_at) {
      res.status(403).json({ error: 'Verified email address required.' });
      return;
    }

    const normalized = user.email.trim().toLowerCase();
    const authorized = normalized === AUTHORIZED_ADMIN_EMAIL;

    if (!authorized) {
      res.status(403).json({ error: 'Only the authorized studio account may access admin endpoints.' });
      return;
    }

    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired session token.' });
  }
}

async function saveValidatedUpload(
  file: Express.Multer.File,
  isPrivate: boolean,
  prefix: string,
  requestedBucket?: string,
): Promise<{ url: string; format: string; size: number; path?: string; bucket?: string }> {
  const ext = path.extname(file.originalname || '').toLowerCase();
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    throw new Error('Unsupported file type. Allowed: JPG, JPEG, PNG, WEBP, WEBM, GLB, GLTF, STL.');
  }
  const isImage = ext === '.jpg' || ext === '.jpeg' || ext === '.png' || ext === '.webp';
  const isVideo = ext === '.webm';
  const maxBytes = isImage ? 8 * 1024 * 1024 : isVideo ? 50 * 1024 * 1024 : 25 * 1024 * 1024;
  if (file.size > maxBytes) {
    throw new Error(
      isImage
        ? 'Images must be 8 MB or smaller.'
        : isVideo
          ? 'WEBM videos must be 50 MB or smaller.'
          : '3D model files must be 25 MB or smaller.',
    );
  }
  if (!validateFileBufferHeader(ext, file.buffer)) {
    throw new Error('File contents do not match the declared file extension.');
  }

  const safeName = `${prefix}${crypto.randomUUID()}${ext}`;
  const mimeType = MIME_BY_EXT[ext] || 'application/octet-stream';
  const sbAdmin = getSupabaseAdmin();

  const resolvedBucket = isPrivate
    ? CUSTOM_REFERENCES_BUCKET
    : requestedBucket && PUBLIC_MEDIA_BUCKETS.has(requestedBucket)
      ? requestedBucket
      : isVideo
        ? 'product-videos'
        : PRODUCT_ASSETS_BUCKET;

  if (sbAdmin) {
    const folder = isPrivate ? 'references' : isVideo ? 'videos' : isImage ? 'images' : 'models';
    const objectPath = `${folder}/${safeName}`;
    const { error: uploadErr } = await sbAdmin.storage.from(resolvedBucket).upload(objectPath, file.buffer, {
      contentType: mimeType,
      cacheControl: '86400',
      upsert: false,
    });
    if (uploadErr) {
      throw new Error(`Supabase Storage upload failed: ${uploadErr.message}`);
    }

    if (isPrivate) {
      // Private files receive a 7-day signed URL instead of exposing the bucket publicly
      const { data: signedData, error: signErr } = await sbAdmin.storage
        .from(resolvedBucket)
        .createSignedUrl(objectPath, 60 * 60 * 24 * 7);
      if (signErr || !signedData?.signedUrl) {
        throw new Error('Uploaded file securely, but failed to generate signed preview link.');
      }
      return { url: signedData.signedUrl, format: ext.replace('.', ''), size: file.size, path: objectPath, bucket: resolvedBucket };
    }

    const { data: pubData } = sbAdmin.storage.from(resolvedBucket).getPublicUrl(objectPath);
    return { url: pubData.publicUrl, format: ext.replace('.', ''), size: file.size, path: objectPath, bucket: resolvedBucket };
  }

  // Local Express fallback strictly confined to ./uploads (for preview before Supabase keys are set)
  const targetPath = path.resolve(uploadsDir, safeName);
  if (!targetPath.startsWith(uploadsDir + path.sep)) {
    throw new Error('Invalid destination path.');
  }
  fs.writeFileSync(targetPath, file.buffer);
  return {
    url: `/uploads/${safeName}`,
    format: ext.replace('.', ''),
    size: file.size,
    bucket: resolvedBucket,
  };
}

// Serve local preview uploads safely with strict filename regex & path confinement
app.get('/uploads/:filename', (req, res) => {
  const filename = req.params.filename || '';
  if (!/^[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp|webm|glb|gltf|stl)$/.test(filename)) {
    res.status(400).json({ error: 'Invalid file name.' });
    return;
  }
  const resolved = path.resolve(uploadsDir, filename);
  if (!resolved.startsWith(uploadsDir + path.sep) || !fs.existsSync(resolved)) {
    res.status(404).json({ error: 'File not found.' });
    return;
  }
  const ext = path.extname(filename).toLowerCase();
  res.setHeader('Content-Type', MIME_BY_EXT[ext] || 'application/octet-stream');
  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.sendFile(resolved);
});

// Safe public status (never exposes secrets)
app.get('/api/status', (_req, res) => {
  const fromEmail = process.env.RESEND_FROM_EMAIL?.trim() || 'onboarding@resend.dev';
  res.json({
    ok: true,
    supabaseConfigured: Boolean((process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL) && process.env.SUPABASE_SERVICE_ROLE_KEY),
    emailConfigured: Boolean(process.env.RESEND_API_KEY?.trim()),
    emailSenderConfigured: fromEmail !== 'onboarding@resend.dev',
    uploadConfigured: true,
    whatsappConfigured: Boolean(process.env.STORE_WHATSAPP?.trim()),
  });
});

// Admin file upload (product images, WEBM videos, printer/inventory media, GLB/GLTF/STL models)
app.post('/api/upload', requireAdmin, handleSingleUpload, async (req, res) => {
  try {
    if (!req.file) {
      res.status(400).json({ error: 'No file uploaded.' });
      return;
    }
    const bucketParam = typeof req.query.bucket === 'string' ? req.query.bucket.trim() : undefined;
    const result = await saveValidatedUpload(req.file, false, 'asset-', bucketParam);
    res.status(201).json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Upload failed.' });
  }
});

// Customer custom 3D print reference file upload (private bucket + signed URL, rate-limited)
app.post('/api/upload/custom', (req, res, next) => {
  const ip = req.ip || 'unknown';
  if (isRateLimited(`upload:${ip}`, 10, 15 * 60 * 1000)) {
    res.status(429).json({ error: 'Too many uploads. Please wait a few minutes.' });
    return;
  }
  next();
}, handleSingleUpload, async (req, res) => {
  try {
    if (!req.file) {
      res.status(400).json({ error: 'No file uploaded.' });
      return;
    }
    const result = await saveValidatedUpload(req.file, true, 'custom-');
    res.status(201).json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Upload failed.' });
  }
});

app.post('/api/orders/notify', async (req, res) => {
  const ip = req.ip || 'unknown';
  if (isRateLimited(`order:${ip}`, 15, 10 * 60 * 1000)) {
    res.status(429).json({ emailSent: false, status: 'failed', error: 'Too many requests. Please wait shortly.' });
    return;
  }

  const parsed = orderNotifySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ emailSent: false, status: 'failed', error: 'Invalid order notification payload.' });
    return;
  }

  const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol || 'https';
  const host = req.get('host') || '';
  const requestOrigin = host ? `${proto}://${host}` : '';

  const result = await dispatchOrderNotificationEmails(parsed.data, {
    forceRetry: false,
    requestOrigin,
  });
  res.json(result);
});

const retryEmailSchema = z.object({
  orderNumber: z.string().min(6).max(40).regex(/^[A-Z0-9-]+$/),
});

app.post('/api/orders/retry-email', requireAdmin, async (req, res) => {
  const parsed = retryEmailSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid order number.' });
    return;
  }

  const sbAdmin = getSupabaseAdmin();
  if (!sbAdmin) {
    res.status(503).json({ error: 'Supabase server credentials are not configured.' });
    return;
  }

  const { data: orderRow, error: orderErr } = await sbAdmin
    .from('orders')
    .select('*')
    .eq('order_number', parsed.data.orderNumber)
    .maybeSingle();

  if (orderErr || !orderRow) {
    res.status(404).json({ error: 'Order not found.' });
    return;
  }

  const row = orderRow as Record<string, unknown>;
  const { data: itemRows } = await sbAdmin
    .from('order_items')
    .select('*')
    .eq('order_id', String(row.id));

  const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol || 'https';
  const host = req.get('host') || '';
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

  res.json(result);
});

const contactNotifySchema = z.object({
  name: z.string().min(2).max(120),
  email: z.string().email().max(160),
  phone: z.string().max(24).optional(),
  subject: z.string().max(160).optional(),
  message: z.string().min(5).max(2000),
});

app.post('/api/contact/notify', async (req, res) => {
  const ip = req.ip || 'unknown';
  if (isRateLimited(`contact:${ip}`, 10, 15 * 60 * 1000)) {
    res.status(429).json({ emailSent: false, error: 'Too many messages. Please try again later.' });
    return;
  }

  const parsed = contactNotifySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ emailSent: false, error: 'Please complete all required fields.' });
    return;
  }

  const apiKey = process.env.RESEND_API_KEY?.trim();
  const adminEmail = process.env.ADMIN_EMAIL?.trim() || DEFAULT_OWNER_EMAIL;
  const fromEmail = process.env.RESEND_FROM_EMAIL?.trim() || 'onboarding@resend.dev';

  if (!apiKey) {
    res.json({ emailSent: false, status: 'unconfigured' });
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
      res.json({ emailSent: false, status: 'failed' });
      return;
    }
    res.json({ emailSent: true, status: 'sent' });
  } catch {
    res.json({ emailSent: false, status: 'failed' });
  }
});

// Return JSON 404 for unknown API paths instead of falling through to SPA HTML
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

async function startServer() {
  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Amigos 3D Printing World server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
