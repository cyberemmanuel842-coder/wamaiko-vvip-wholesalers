'use client';

import { useCallback, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { friendlyError } from '@/lib/errors';
import type { Order, OrderItem } from '@/lib/types';
import { useToast } from '@/providers/ToastProvider';
import { QrScanner } from '@/components/admin/QrScanner';
import { PickupPanel } from '@/components/admin/PickupPanel';
import { Button } from '@/components/ui';

interface Lookup {
  found: boolean;
  order?: Order;
  items?: OrderItem[];
}

/** Scan a customer's pickup pass (or type their 6-digit PIN) and hand over. */
export default function ScanPage() {
  const toast = useToast();
  const [pin, setPin] = useState('');
  const [result, setResult] = useState<Lookup | null>(null);
  const [busy, setBusy] = useState(false);
  const lastScan = useRef<string>('');

  const lookup = useCallback(
    async (code: string) => {
      if (busy) return;
      setBusy(true);
      const { data, error } = await supabase.rpc('admin_lookup_pickup', { p_code: code });
      setBusy(false);
      if (error) return toast(friendlyError(error), 'error');
      const r = data as Lookup;
      if (!r.found) {
        toast('No collectable order matches that code', 'error');
        lastScan.current = '';
        return;
      }
      navigator.vibrate?.(80);
      setResult(r);
    },
    [busy, toast],
  );

  const reset = () => {
    setResult(null);
    setPin('');
    lastScan.current = '';
  };

  return (
    <div className="mx-auto max-w-md space-y-5">
      <h1 className="section-title">Verify pickup</h1>
      {result?.order ? (
        <div className="card">
          <PickupPanel order={result.order} items={result.items ?? []} onDone={(o) => setResult({ ...result, order: o })} />
          <Button variant="secondary" className="mt-3 w-full" onClick={reset}>
            Scan next customer
          </Button>
        </div>
      ) : (
        <>
          <QrScanner
            paused={!!result}
            onResult={(text) => {
              if (text === lastScan.current) return;
              lastScan.current = text;
              lookup(text);
            }}
          />
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (/^\d{6}$/.test(pin)) lookup(pin);
              else toast('PIN is 6 digits', 'error');
            }}
          >
            <input
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
              inputMode="numeric"
              placeholder="Enter 6-digit PIN"
              className="min-w-0 flex-1 rounded-xl border border-brand-200 px-3 py-3 text-center font-mono text-lg tracking-[0.3em]"
              aria-label="Pickup PIN"
            />
            <Button type="submit" loading={busy}>
              Verify
            </Button>
          </form>
        </>
      )}
    </div>
  );
}
