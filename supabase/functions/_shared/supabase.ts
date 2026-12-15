import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';
import { HttpError, requireEnv } from './http.ts';

/** Service-role client: bypasses RLS. Only ever used server-side. */
export function adminClient(): SupabaseClient {
  return createClient(requireEnv('SUPABASE_URL'), requireEnv('SUPABASE_SERVICE_ROLE_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export interface Caller {
  user: User;
  isAdmin: boolean;
}

/** Resolve the caller from the bearer JWT; throws 401 if absent/invalid. */
export async function requireCaller(req: Request, db: SupabaseClient): Promise<Caller> {
  const auth = req.headers.get('authorization') ?? '';
  const token = auth.replace(/^Bearer\s+/i, '');
  if (!token) throw new HttpError(401, 'NOT_AUTHENTICATED');
  const { data, error } = await db.auth.getUser(token);
  if (error || !data.user) throw new HttpError(401, 'NOT_AUTHENTICATED');
  const { data: profile } = await db.from('users').select('role').eq('id', data.user.id).maybeSingle();
  return { user: data.user, isAdmin: profile?.role === 'admin' };
}

export async function requireAdmin(req: Request, db: SupabaseClient): Promise<Caller> {
  const caller = await requireCaller(req, db);
  if (!caller.isAdmin) throw new HttpError(403, 'FORBIDDEN');
  return caller;
}
