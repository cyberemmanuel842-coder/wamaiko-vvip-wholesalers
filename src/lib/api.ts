import { FunctionsHttpError } from '@supabase/supabase-js';
import { supabase } from './supabase';

/**
 * Call an Edge Function and surface its JSON error code ({ error: 'CODE' })
 * as a thrown Error whose message is that code (see errors.ts).
 */
export async function callFunction<T>(name: string, body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke<T>(name, { body });
  if (error) {
    if (error instanceof FunctionsHttpError) {
      const payload = await error.context.json().catch(() => null);
      throw new Error(payload?.error ?? payload?.message ?? 'REQUEST_FAILED');
    }
    throw new Error(error.message);
  }
  return data as T;
}
