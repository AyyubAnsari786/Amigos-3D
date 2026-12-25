import express from 'express';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import multer from 'multer';
import dotenv from 'dotenv';
import { z } from 'zod';
import { Resend } from 'resend';
import { initializeApp, getApps, getApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { createServer as createViteServer } from 'vite';
import firebaseConfig from './firebase-applet-config.json' with { type: 'json' };

dotenv.config();

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

// Initialize Firebase Admin strictly for zero-IAM verifyIdToken verification.
const adminApp = getApps().length
  ? getApp()
  : initializeApp({
      projectId: firebaseConfig.projectId,
    });
const adminAuth = getAuth(adminApp);

const BOOTSTRAPPED_ADMIN_EMAIL = 'iamayyubansari@gmail.com';

const app = express();
app.set('trust proxy', true);
app.use(express.json({ limit: '1mb' }));

// Security headers
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

// Safe uploads directory
const uploadsDir = path.resolve(process.cwd(), 'uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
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

const storage = multer.memoryStorage();
const upload = multer({
  storage,
  limits: {
    fileSize: 25 * 1024 * 1024, // 25MB max for 3D models
  },
});

// Simple sliding-window rate limiter per IP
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

// Idempotency cache for order notifications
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

function escapeHtml(raw: string): string {
  return String(raw)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeImageBufferHeader(ext: string, buf: Buffer): boolean {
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
    const trimmed = buf.subarray(0, 128).toString('utf8').trimStart();
    return trimmed.startsWith('{');
  }
  if (ext === '.stl') {
    // STL can be binary (80-byte header + uint32 triangle count) or ASCII ("solid ...")
    if (buf.length >= 84) return true;
    const head = buf.subarray(0, 16).toString('utf8').trimStart().toLowerCase();
    return head.startsWith('solid');
  }
  return false;
}

function isAuthorizedAdminToken(email?: string, emailVerified?: boolean): boolean {
  if (!email || !emailVerified) return false;
  const normalized = email.trim().toLowerCase();
  const configuredAdmin = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  return normalized === BOOTSTRAPPED_ADMIN_EMAIL || (Boolean(configuredAdmin) && normalized === configuredAdmin);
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
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    if (!isAuthorizedAdminToken(decoded.email, decoded.email_verified)) {
      res.status(403).json({ error: 'Admin privileges required.' });
      return;
    }
    next();
  } catch (err) {
    console.error('Token verification failed:', err instanceof Error ? err.message : 'unknown');
    res.status(401).json({ error: 'Invalid or expired session token.' });
  }
}

function saveValidatedUpload(file: Express.Multer.File, prefix: string): { url: string; format: string; size: number } {
  const ext = path.extname(file.originalname || '').toLowerCase();
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    throw new Error('Unsupported file type. Allowed: JPG, PNG, WEBP, GLB, GLTF, STL.');
  }
  const isImage = ext === '.jpg' || ext === '.jpeg' || ext === '.png' || ext === '.webp';
  const maxBytes = isImage ? 5 * 1024 * 1024 : 25 * 1024 * 1024;
  if (file.size > maxBytes) {
    throw new Error(isImage ? 'Images must be 5 MB or smaller.' : '3D model files must be 25 MB or smaller.');
  }
  if (!sanitizeImageBufferHeader(ext, file.buffer)) {
    throw new Error('File contents do not match the declared file extension.');
  }

  const safeName = `${prefix}${crypto.randomUUID()}${ext}`;
  const targetPath = path.resolve(uploadsDir, safeName);
  if (!targetPath.startsWith(uploadsDir + path.sep)) {
    throw new Error('Invalid destination path.');
  }
  fs.writeFileSync(targetPath, file.buffer);
  return {
    url: `/uploads/${safeName}`,
    format: ext.replace('.', ''),
    size: file.size,
  };
}

// Serve uploaded images and 3D models safely with strict filename regex & path confinement
app.get('/uploads/:filename', (req, res) => {
  const filename = req.params.filename || '';
  if (!/^[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp|glb|gltf|stl)$/.test(filename)) {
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

// Safe public status (never exposes secrets or admin email address)
app.get('/api/status', (_req, res) => {
  const emailConfigured = Boolean(process.env.RESEND_API_KEY && process.env.ADMIN_EMAIL);
  res.json({
    ok: true,
    emailConfigured,
    whatsappConfigured: Boolean(process.env.STORE_WHATSAPP),
  });
});

// Admin file upload (product images + GLB/GLTF/STL 3D models)
app.post('/api/upload', requireAdmin, upload.single('file'), (req, res) => {
  try {
    if (!req.file) {
      res.status(400).json({ error: 'No file uploaded.' });
      return;
    }
    const result = saveValidatedUpload(req.file, 'asset-');
    res.status(201).json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Upload failed.' });
  }
});

// Customer custom 3D print reference file upload (rate-limited)
app.post('/api/upload/custom', (req, res, next) => {
  const ip = req.ip || 'unknown';
  if (isRateLimited(`upload:${ip}`, 10, 15 * 60 * 1000)) {
    res.status(429).json({ error: 'Too many uploads. Please wait a few minutes.' });
    return;
  }
  next();
}, upload.single('file'), (req, res) => {
  try {
    if (!req.file) {
      res.status(400).json({ error: 'No file uploaded.' });
      return;
    }
    const result = saveValidatedUpload(req.file, 'custom-');
    res.status(201).json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Upload failed.' });
  }
});

const orderItemSchema = z.object({
  productName: z.string().min(1).max(160),
  quantity: z.number().int().min(1).max(200),
  unitPrice: z.number().min(0).max(10000000),
  lineTotal: z.number().min(0).max(100000000),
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
  currencySymbol: z.string().min(1).max(8).default('₹'),
  subtotal: z.number().positive().max(100000000),
  shippingFee: z.number().min(0).max(100000),
  totalAmount: z.number().positive().max(100000000),
  items: z.array(orderItemSchema).min(1).max(50),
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

  const order = parsed.data;
  if (!markOrderNotified(order.orderNumber)) {
    res.json({ emailSent: true, status: 'sent', duplicate: true });
    return;
  }

  const apiKey = process.env.RESEND_API_KEY?.trim();
  const adminEmail = process.env.ADMIN_EMAIL?.trim();
  const fromEmail = process.env.RESEND_FROM_EMAIL?.trim() || 'onboarding@resend.dev';

  if (!apiKey || !adminEmail) {
    // Allow retries later once configured
    notifiedOrders.delete(order.orderNumber);
    res.json({
      emailSent: false,
      status: 'unconfigured',
      message: 'Order saved in database. Set RESEND_API_KEY and ADMIN_EMAIL in environment secrets to enable automatic admin email alerts.',
    });
    return;
  }

  const sym = escapeHtml(order.currencySymbol);
  const itemRows = order.items
    .map((item) => {
      const specs = [item.selectedSize, item.selectedColor, item.selectedMaterial]
        .filter((s): s is string => Boolean(s))
        .map(escapeHtml)
        .join(' · ');
      const notes = item.customizationNotes ? `<div style="font-size:12px;color:#666;margin-top:4px;">Note: ${escapeHtml(item.customizationNotes)}</div>` : '';
      return `
        <tr>
          <td style="padding:10px 8px;border-bottom:1px solid #e5e7eb;">
            <strong>${escapeHtml(item.productName)}</strong>
            ${specs ? `<div style="font-size:12px;color:#555;">${specs}</div>` : ''}
            ${notes}
          </td>
          <td style="padding:10px 8px;border-bottom:1px solid #e5e7eb;text-align:center;">${item.quantity}</td>
          <td style="padding:10px 8px;border-bottom:1px solid #e5e7eb;text-align:right;">${sym}${item.unitPrice.toLocaleString('en-IN')}</td>
          <td style="padding:10px 8px;border-bottom:1px solid #e5e7eb;text-align:right;"><strong>${sym}${item.lineTotal.toLocaleString('en-IN')}</strong></td>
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

        <h2 style="font-size:15px;margin:24px 0 8px;color:#111827;">Ordered Creations</h2>
        <table style="width:100%;border-collapse:collapse;font-size:14px;">
          <thead>
            <tr style="background:#f9fafb;text-align:left;">
              <th style="padding:8px;border-bottom:1px solid #d1d5db;">Product</th>
              <th style="padding:8px;border-bottom:1px solid #d1d5db;text-align:center;">Qty</th>
              <th style="padding:8px;border-bottom:1px solid #d1d5db;text-align:right;">Price</th>
              <th style="padding:8px;border-bottom:1px solid #d1d5db;text-align:right;">Total</th>
            </tr>
          </thead>
          <tbody>${itemRows}</tbody>
        </table>

        <div style="margin-top:16px;text-align:right;font-size:14px;">
          <p style="margin:4px 0;">Subtotal: ${sym}${order.subtotal.toLocaleString('en-IN')}</p>
          <p style="margin:4px 0;">Shipping: ${order.shippingFee === 0 ? 'Free' : `${sym}${order.shippingFee.toLocaleString('en-IN')}`}</p>
          <p style="margin:8px 0 0;font-size:17px;"><strong>Grand Total: ${sym}${order.totalAmount.toLocaleString('en-IN')}</strong></p>
        </div>
      </div>
    </div>
  `;

  try {
    const resend = new Resend(apiKey);
    const { error } = await resend.emails.send({
      from: `Amigos 3D Orders <${fromEmail}>`,
      to: [adminEmail],
      subject: `New 3D Order ${order.orderNumber} — ${order.customerName} (${order.currencySymbol}${order.totalAmount.toLocaleString('en-IN')})`,
      html,
    });
    if (error) {
      notifiedOrders.delete(order.orderNumber);
      console.error('Resend API error:', error);
      res.json({ emailSent: false, status: 'failed', error: 'Email provider rejected the notification.' });
      return;
    }
    res.json({ emailSent: true, status: 'sent' });
  } catch (err) {
    notifiedOrders.delete(order.orderNumber);
    console.error('Email dispatch error:', err instanceof Error ? err.message : 'unknown');
    res.json({ emailSent: false, status: 'failed', error: 'Unable to reach email service.' });
  }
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
  const adminEmail = process.env.ADMIN_EMAIL?.trim();
  const fromEmail = process.env.RESEND_FROM_EMAIL?.trim() || 'onboarding@resend.dev';

  if (!apiKey || !adminEmail) {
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

// Mount Vite in dev or static build in production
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
