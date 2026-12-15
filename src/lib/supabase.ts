import { createClient } from '@supabase/supabase-js';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (!url || !anonKey) {
  // Fail loudly in dev; in a static build the values are inlined at build time.
  console.error('Missing NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY — copy .env.example to .env.local');
}

/**
 * Single browser client for web + Capacitor. Only the anon key is shipped;
 * every privileged action is enforced by RLS or by Edge Functions.
 */
export const supabase = createClient(url ?? 'http://localhost:54321', anonKey ?? 'missing-anon-key', {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    storageKey: 'wamaiko-auth',
  },
  realtime: { params: { eventsPerSecond: 5 } },
});

export const STORAGE_BUCKET = 'product-images';
