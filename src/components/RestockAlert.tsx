'use client';

import { useState } from 'react';
import { supabase } from '@/lib/supabase';
import { friendlyError } from '@/lib/errors';
import { normalizeKePhone } from '@/lib/format';
import { Button } from './ui';
import { BellIcon } from './icons';

/** "Notify me on WhatsApp/SMS when this size is back" — works logged out. */
export function RestockAlert({ variantId, label }: { variantId: string; label: string }) {
  const [phone, setPhone] = useState('');
  const [state, setState] = useState<'idle' | 'saving' | 'done'>('idle');
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!normalizeKePhone(phone)) return setError('Enter a number like 0712 345 678 or 0110 123 456');
    setState('saving');
    const { error } = await supabase.rpc('request_restock_alert', { p_variant_id: variantId, p_phone: phone });
    if (error) {
      setError(friendlyError(error));
      setState('idle');
    } else setState('done');
  }

  if (state === 'done') {
    return (
      <div className="rounded-2xl bg-mpesa-500/10 p-4 text-sm text-mpesa-700">
        Done! We&apos;ll WhatsApp/SMS you the moment {label} is back in stock.
      </div>
    );
  }
  return (
    <form onSubmit={submit} className="rounded-2xl border border-brand-200 p-4">
      <p className="flex items-center gap-2 text-sm font-semibold">
        <BellIcon className="h-4 w-4" /> {label} is sold out
      </p>
      <p className="mt-1 text-xs text-brand-500">Get a WhatsApp/SMS alert when it&apos;s restocked.</p>
      <div className="mt-3 flex gap-2">
        <input
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          placeholder="07XX XXX XXX"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          className="min-w-0 flex-1 rounded-xl border border-brand-200 px-3 py-2.5 text-[15px] outline-none focus:border-brand-500"
        />
        <Button type="submit" loading={state === 'saving'}>
          Notify me
        </Button>
      </div>
      {error && <p className="mt-2 text-xs text-red-600">{error}</p>}
    </form>
  );
}
