# Amigos 3D Printing World

Luxury 3D e-commerce storefront powered by **React + Vite**, **Supabase** (PostgreSQL, Auth, Storage, Realtime), **Three.js**, and **Vercel** serverless functions with **Resend** order email alerts.

## Environment Variables

Copy `.env.example` to `.env` locally (never commit `.env`), and add the same variables in **Vercel → Project Settings → Environment Variables**:

### Frontend (public / safe to expose in browser)
- `VITE_SUPABASE_URL` — Your Supabase Project URL
- `VITE_SUPABASE_ANON_KEY` — Your Supabase Publishable / Anon Key

### Server-Only (NEVER prefix with `VITE_`)
- `SUPABASE_URL` — Same Supabase Project URL (used by `server.ts` and `/api/*`)
- `SUPABASE_SERVICE_ROLE_KEY` — Supabase Service Role Secret Key (used strictly on server for admin token verification, private file uploads, signed URLs, and updating `orders.email_status`)
- `RESEND_API_KEY` — Resend API key for order & contact email notifications
- `ADMIN_EMAIL` — Recipient owner email (defaults to `amigos3dworld@gmail.com`)
- `RESEND_FROM_EMAIL` — **Verified** sender address in Resend (e.g., `orders@yourdomain.com`). The default sandbox address `onboarding@resend.dev` can only send to your own Resend account email—verify a custom domain in Resend to deliver reliably to `amigos3dworld@gmail.com` and customer confirmation addresses.
- `APP_URL` — Public site URL (e.g., `https://your-site.vercel.app`)
- `STORE_WHATSAPP` — Optional WhatsApp number in digits only (e.g., `919820000000`)

## Supabase Setup Steps

1. Create a new Supabase project.
2. Run all four SQL migrations inside `supabase/migrations/` in order in the Supabase **SQL Editor** (or via `supabase db push`):
   - `20261225000000_initial_schema.sql` (base tables, constraints, indexes, triggers, `create_order_with_items` RPC, RLS policies, `product-assets` and `custom-references` buckets)
   - `20261225000100_seed_store_config.sql` (initial storefront config with `amigos3dworld@gmail.com`, Instagram, and Yemmiganur, Andhra Pradesh, India)
   - `20261225010000_live_inventory_media_upgrade.sql` (locks admin access strictly to `amigos3dworld@gmail.com`, adds `product_media`, `printer_inventory`, `inventory`, `inventory_movements`, atomic RPCs `adjust_product_inventory` and `update_order_status_atomic`, creates `product-images`, `product-videos`, `printer-images`, `inventory-media` buckets, and enables Realtime)
   - `20261225020000_order_email_tracking.sql` (adds `customer_email`, `payment_method`, `payment_status`, `email_error`, `email_attempts`, `email_sent_at`, `resend_message_id`, and `customer_email_status` to `orders`, and updates `create_order_with_items`)
3. Enable **Google OAuth** in **Supabase Dashboard → Authentication → Providers → Google** (add your Google Cloud OAuth Client ID and Secret).
4. Under **Authentication → URL Configuration**, set your production Vercel domain as **Site URL** and add both `https://your-site.vercel.app/admin` and `http://localhost:3000/admin` to **Redirect URLs**.
5. Sign in at `/admin` using **Google OAuth** with `amigos3dworld@gmail.com`. All other accounts are blocked by UI, API JWT checks, and PostgreSQL RLS (`public.is_admin()`).
6. Click **Seed Starter Catalog** in the Admin Dashboard to populate the starter catalog (or migrate exported Firestore records using `scripts/migrate-firestore-to-supabase.ts`).

## Migrating Existing Firestore Data

1. Export your existing Firestore collections to a JSON file (`firestore-export.json`).
2. Run:
   ```bash
   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... npx tsx scripts/migrate-firestore-to-supabase.ts ./firestore-export.json
   ```
3. Upload media files via the Admin Dashboard **Media Library** into `product-images`, `product-videos` (WEBM), `printer-images`, or `inventory-media`.

## Local Development & Vercel Build

This repository uses **Bun** (`bun.lock` is the sole lockfile) and **TypeScript 5.9.x** for compatibility with Vite 8 and Vercel `@vercel/node` serverless functions (`api/tsconfig.json`).

```bash
bun install
bun run dev
```

Vercel uses `vercel.json` (`framework: "vite"`, `buildCommand: "vite build"`, `outputDirectory: "dist"`).

## Contact Details
- **Email:** amigos3dworld@gmail.com
- **Instagram:** https://www.instagram.com/amigos_3d_printer/
- **Location:** Yemmiganur, Andhra Pradesh, India
