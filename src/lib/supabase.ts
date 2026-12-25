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

export const BOOTSTRAPPED_ADMIN_EMAILS = ['iamayyubansari@gmail.com', 'amigos3dworld@gmail.com'];

export const PRODUCT_ASSETS_BUCKET = 'product-assets';
export const CUSTOM_REFERENCES_BUCKET = 'custom-references';

export function requireSupabase(): SupabaseClient {
  if (!supabase) {
    throw new Error(
      'Supabase is not configured yet. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in your environment variables.',
    );
  }
  return supabase;
}

export async function signInWithGoogle() {
  const client = requireSupabase();
  return client.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: window.location.origin,
      queryParams: { prompt: 'select_account' },
    },
  });
}

export async function signInWithEmail(email: string, password: string) {
  const client = requireSupabase();
  return client.auth.signInWithPassword({ email: email.trim(), password });
}

export async function signUpWithEmail(email: string, password: string, fullName?: string) {
  const client = requireSupabase();
  return client.auth.signUp({
    email: email.trim(),
    password,
    options: {
      emailRedirectTo: window.location.origin,
      data: fullName ? { full_name: fullName.trim() } : undefined,
    },
  });
}

export async function requestPasswordReset(email: string) {
  const client = requireSupabase();
  return client.auth.resetPasswordForEmail(email.trim(), {
    redirectTo: window.location.origin,
  });
}

export async function updateUserPassword(newPassword: string) {
  const client = requireSupabase();
  return client.auth.updateUser({ password: newPassword });
}

export async function resendVerificationEmail(email: string) {
  const client = requireSupabase();
  return client.auth.resend({
    type: 'signup',
    email: email.trim(),
    options: { emailRedirectTo: window.location.origin },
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
    throw new Error('Admin sign-in required.');
  }
  return data.session.access_token;
}

export async function authFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const token = await getCurrentAccessToken();
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  return fetch(input, { ...init, headers });
}

export async function isCurrentUserAdmin(user: User | null): Promise<boolean> {
  if (!user || !supabase) return false;
  // Always confirm against database-enforced admins table (RLS allows reading own membership)
  const { data, error } = await supabase
    .from('admins')
    .select('role')
    .eq('user_id', user.id)
    .maybeSingle();

  if (!error && data) return true;

  // Fallback check if trigger hasn't fired yet on a freshly confirmed owner email
  const emailVerified = Boolean(user.email_confirmed_at);
  const email = (user.email || '').trim().toLowerCase();
  return emailVerified && BOOTSTRAPPED_ADMIN_EMAILS.includes(email);
}

export async function testSupabaseConnection(): Promise<boolean> {
  if (!supabase) return false;
  try {
    const { error } = await supabase.from('site_config').select('id').eq('id', 'store').maybeSingle();
    if (error && error.message.toLowerCase().includes('fetch')) {
      console.warn('Supabase appears unreachable:', error.message);
      return false;
    }
    return true;
  } catch {
    return false;
  }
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
