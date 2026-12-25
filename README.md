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
- `RESEND_FROM_EMAIL` — Verified sender address in Resend (e.g., `orders@yourdomain.com`)
- `APP_URL` — Public site URL (e.g., `https://your-site.vercel.app`)
- `STORE_WHATSAPP` — Optional WhatsApp number in digits only (e.g., `919820000000`)

## Supabase Setup Steps

1. Create a new Supabase project.
2. Run both SQL migrations inside `supabase/migrations/` in the Supabase **SQL Editor** (or via `supabase db push`):
   - `20261225000000_initial_schema.sql` (tables, constraints, indexes, triggers, `create_order_with_items` RPC, full RLS policies, `product-assets` public bucket, `custom-references` private bucket, and Realtime publication)
   - `20261225000100_seed_store_config.sql` (initial storefront config with `amigos3dworld@gmail.com`, Instagram, and Yemmiganur, Andhra Pradesh, India)
3. Enable **Google OAuth** (optional) and **Email/Password** in **Supabase Dashboard → Authentication → Providers**.
4. Set your Vercel domain as the **Site URL** and **Redirect URL** under **Authentication → URL Configuration**.
5. Sign up / sign in with `amigos3dworld@gmail.com` or `iamayyubansari@gmail.com` and verify your email—the database trigger automatically grants `owner` access in `public.admins`.
6. Click **Seed 21 Categories & Products** in the Admin Dashboard to populate the starter catalog (or migrate exported Firestore records using `scripts/migrate-firestore-to-supabase.ts`).

## Migrating Existing Firestore Data

1. Export your existing Firestore collections to a JSON file (`firestore-export.json`).
2. Run:
   ```bash
   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... npx tsx scripts/migrate-firestore-to-supabase.ts ./firestore-export.json
   ```
3. For user accounts, send secure password-reset / invite emails through Supabase Auth instead of exporting password hashes.
4. Upload any legacy files to `product-assets` (public) or `custom-references` (private) in Supabase Storage.

## Local Development

```bash
npm install
npm run dev
```

## Contact Details
- **Email:** amigos3dworld@gmail.com
- **Instagram:** https://www.instagram.com/amigos_3d_printer/
- **Location:** Yemmiganur, Andhra Pradesh, India
