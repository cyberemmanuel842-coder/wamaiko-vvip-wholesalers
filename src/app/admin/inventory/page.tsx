'use client';

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import clsx from 'clsx';
import { supabase } from '@/lib/supabase';
import { PRODUCT_SELECT, sortSizes } from '@/lib/catalog';
import type { ProductWithVariants, Variant } from '@/lib/types';
import { friendlyError } from '@/lib/errors';
import { imageUrl } from '@/lib/format';
import { useStore } from '@/providers/StoreProvider';
import { useToast } from '@/providers/ToastProvider';
import { PageLoader } from '@/components/ui';
import { MinusIcon, PlusIcon } from '@/components/icons';

/**
 * Real-time inventory. "−" records a walk-in (in-shop) sale, "+" a restock,
 * both via audited RPCs, so online stock never oversells what's on the rail.
 */
function InventoryInner() {
  const params = useSearchParams();
  const toast = useToast();
  const { settings } = useStore();
  const [products, setProducts] = useState<ProductWithVariants[] | null>(null);
  const [q, setQ] = useState('');
  const [lowOnly, setLowOnly] = useState(params.get('low') === '1');
  const [busy, setBusy] = useState<string | null>(null);
  const threshold = settings?.low_stock_threshold ?? 3;

  const load = useCallback(async () => {
    const { data } = await supabase.from('products').select(PRODUCT_SELECT).eq('is_active', true).order('name');
    setProducts((data ?? []) as unknown as ProductWithVariants[]);
  }, []);

  useEffect(() => {
    load();
    const ch = supabase
      .channel('admin-inventory')
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'product_variants' }, (payload) => {
        const v = payload.new as Variant;
        setProducts((ps) => ps?.map((p) => (p.id === v.product_id ? { ...p, product_variants: p.product_variants.map((x) => (x.id === v.id ? { ...x, ...v } : x)) } : p)) ?? ps);
      })
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [load]);

  async function adjust(v: Variant, delta: number) {
    setBusy(v.id);
    const { data, error } = await supabase.rpc('admin_adjust_stock', {
      p_variant_id: v.id,
      p_delta: delta,
      p_reason: delta < 0 ? 'walk_in_sale' : 'restock',
    });
    setBusy(null);
    if (error) return toast(friendlyError(error), 'error');
    setProducts((ps) => ps?.map((p) => ({ ...p, product_variants: p.product_variants.map((x) => (x.id === v.id ? { ...x, stock_quantity: data as number } : x)) })) ?? ps);
    if (delta > 0 && v.stock_quantity === 0) {
      supabase.functions
        .invoke('restock-alerts', { body: { variant_ids: [v.id] } })
        .then(({ data: r }) => r?.sent && toast(`Restock alert sent to ${r.sent} customer(s)`, 'success'));
    }
  }

  const shown = useMemo(() => {
    return (products ?? [])
      .filter((p) => p.name.toLowerCase().includes(q.toLowerCase()))
      .map((p) => ({ ...p, product_variants: p.product_variants.filter((v) => !lowOnly || v.stock_quantity <= threshold) }))
      .filter((p) => p.product_variants.length > 0);
  }, [products, q, lowOnly, threshold]);

  if (!products) return <PageLoader />;
  return (
    <div className="space-y-4">
      <h1 className="section-title">Stock</h1>
      <div className="flex gap-2">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find product" className="min-w-0 flex-1 rounded-xl border border-brand-200 px-3 py-2.5 text-[15px]" />
        <button onClick={() => setLowOnly((x) => !x)} className={clsx('chip shrink-0', lowOnly && 'chip-active')}>
          Low stock
        </button>
      </div>
      <p className="text-xs text-brand-500">Tap − when you sell an item in the shop, + when new stock arrives.</p>
      <ul className="space-y-3">
        {shown.map((p) => (
          <li key={p.id} className="card p-3">
            <div className="mb-2 flex items-center gap-3">
              <img src={imageUrl(p.images[0], 100)} alt="" className="h-10 w-8 rounded object-cover" />
              <p className="truncate text-sm font-semibold">{p.name}</p>
            </div>
            <ul className="divide-y divide-brand-50">
              {sortVariants(p.product_variants).map((v) => (
                <li key={v.id} className="flex items-center justify-between py-1.5">
                  <span className="text-sm">
                    <b>{v.size}</b> <span className="text-brand-500">· {v.color}</span>
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => adjust(v, -1)}
                      disabled={busy === v.id || v.stock_quantity === 0}
                      className="rounded-xl bg-brand-50 p-2.5 disabled:opacity-30"
                      aria-label={`Sold one ${v.size} ${v.color}`}
                    >
                      <MinusIcon className="h-4 w-4" />
                    </button>
                    <span
                      className={clsx(
                        'w-10 text-center text-base font-semibold tabular-nums',
                        v.stock_quantity === 0 ? 'text-red-600' : v.stock_quantity <= threshold ? 'text-amber-700' : '',
                      )}
                    >
                      {v.stock_quantity}
                    </span>
                    <button onClick={() => adjust(v, 1)} disabled={busy === v.id} className="rounded-xl bg-brand-900 p-2.5 text-white disabled:opacity-30" aria-label={`Add one ${v.size} ${v.color}`}>
                      <PlusIcon className="h-4 w-4" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </div>
  );
}

function sortVariants(vs: Variant[]) {
  const order = sortSizes(Array.from(new Set(vs.map((v) => v.size))));
  return [...vs].sort((a, b) => a.color.localeCompare(b.color) || order.indexOf(a.size) - order.indexOf(b.size));
}

export default function InventoryPage() {
  return (
    <Suspense fallback={<PageLoader />}>
      <InventoryInner />
    </Suspense>
  );
}
