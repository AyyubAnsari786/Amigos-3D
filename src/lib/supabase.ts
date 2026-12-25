import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL || '').trim();
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim();

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;

/**
 * STRICT SINGLE-ADMIN AUTHORIZATION
 * Only this verified Google account may access the Admin Dashboard and admin APIs.
 * Enforced simultaneously in PostgreSQL RLS (public.is_admin()), server JWT checks, and UI.
 */
export const AUTHORIZED_ADMIN_EMAIL = 'amigos3dworld@gmail.com';

export const STORAGE_BUCKETS = {
  productImages: 'product-images',
  productVideos: 'product-videos',
  printerImages: 'printer-images',
  inventoryMedia: 'inventory-media',
  productAssets: 'product-assets',
  customReferences: 'custom-references',
} as const;

export function requireSupabase(): SupabaseClient {
  if (!supabase) {
    throw new Error(
      'Supabase is not configured yet. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in your environment variables.',
    );
  }
  return supabase;
}

export function getOAuthRedirectUrl(path = '/admin'): string {
  const origin = window.location.origin.replace(/\/$/, '');
  return `${origin}${path.startsWith('/') ? path : `/${path}`}`;
}

export async function signInWithGoogle() {
  const client = requireSupabase();
  return client.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: getOAuthRedirectUrl('/admin'),
      queryParams: {
        prompt: 'select_account',
        access_type: 'offline',
      },
    },
  });
}

export async function logOutUser() {
  if (!supabase) return { error: null };
  return supabase.auth.signOut();
}

export async function getCurrentAccessToken(): Promise<string> {
  const client = requireSupabase();
  const { data, error } = await client.auth.getSession();
  if (error || !data.session?.access_token) {
    throw new Error('Your admin session has expired. Please sign in again with Google.');
  }
  return data.session.access_token;
}

export async function authFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const token = await getCurrentAccessToken();
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  return fetch(input, { ...init, headers });
}

export function isAuthorizedAdminEmail(email?: string | null): boolean {
  return Boolean(email && email.trim().toLowerCase() === AUTHORIZED_ADMIN_EMAIL);
}

export async function isCurrentUserAdmin(user: User | null): Promise<boolean> {
  if (!user || !supabase) return false;
  if (!user.email_confirmed_at || !isAuthorizedAdminEmail(user.email)) {
    return false;
  }
  // Verify against database-enforced admins table (RLS ensures only authorized row is readable)
  const { data, error } = await supabase
    .from('admins')
    .select('role, email')
    .eq('user_id', user.id)
    .maybeSingle();

  if (error) return false;
  return Boolean(data && isAuthorizedAdminEmail(data.email));
}

export async function testSupabaseConnection(): Promise<boolean> {
  if (!supabase) return false;
  try {
    const { error } = await supabase.from('site_config').select('id').eq('id', 'store').maybeSingle();
    if (error && error.message.toLowerCase().includes('fetch')) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function computeStockStatus(
  available: number,
  threshold = 5,
  isUnavailable = false,
): 'In Stock' | 'Low Stock' | 'Out of Stock' | 'Unavailable' {
  if (isUnavailable) return 'Unavailable';
  if (available <= 0) return 'Out of Stock';
  if (available <= threshold) return 'Low Stock';
  return 'In Stock';
}

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

export function safeUrl(url?: string): string {
  if (!url) return '';
  const trimmed = url.trim();
  if (trimmed.startsWith('/')) return trimmed;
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

export function formatCurrency(amount: number, symbol = '₹'): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `${symbol}${safe.toLocaleString('en-IN')}`;
}
