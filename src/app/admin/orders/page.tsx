'use client';

import Link from 'next/link';
import { Suspense, useCallback, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import clsx from 'clsx';
import { supabase } from '@/lib/supabase';
import type { Order } from '@/lib/types';
import { FULFILLMENT_LABEL, formatDateTime, kes, PAYMENT_LABEL } from '@/lib/format';
import { EmptyState, PageLoader } from '@/components/ui';
import { StatusBadge } from '@/components/OrderBits';

const TABS = [
  { value: 'delivery', label: 'Needs Delivery' },
  { value: 'pickup', label: 'In-Store Pickup' },
  { value: 'reserve_try_on', label: 'Reserved to Try On' },
  { value: 'pending', label: 'Awaiting payment' },
  { value: 'issues', label: 'Stock issues' },
  { value: 'done', label: 'Completed' },
  { value: 'all', label: 'All' },
] as const;
type Tab = (typeof TABS)[number]['value'];

function OrdersInner() {
  const params = useSearchParams();
  const router = useRouter();
  const tab = (params.get('tab') as Tab) ?? 'delivery';
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [q, setQ] = useState('');

  const load = useCallback(async () => {
    let query = supabase.from('orders').select('*').order('created_at', { ascending: false }).limit(200);
    if (tab === 'delivery') query = query.eq('fulfillment_type', 'delivery').in('order_status', ['confirmed', 'out_for_delivery']);
    if (tab === 'pickup') query = query.eq('fulfillment_type', 'pickup').in('order_status', ['confirmed', 'ready_for_pickup']);
    if (tab === 'reserve_try_on') query = query.eq('fulfillment_type', 'reserve_try_on').in('order_status', ['confirmed', 'ready_for_pickup']);
    if (tab === 'pending') query = query.eq('order_status', 'pending_payment');
    if (tab === 'issues') query = query.eq('stock_issue', true).not('order_status', 'in', '(cancelled,completed)');
    if (tab === 'done') query = query.in('order_status', ['completed', 'cancelled', 'expired']);
    if (q.trim()) {
      const term = q.trim().replace(/[%,()]/g, '');
      query = query.or(`order_number.ilike.%${term}%,customer_name.ilike.%${term}%,customer_phone.ilike.%${term.replace(/^0/, '254')}%,mpesa_receipt_number.ilike.%${term}%`);
    }
    const { data } = await query;
    setOrders((data ?? []) as Order[]);
  }, [tab, q]);

  useEffect(() => {
    load();
    const ch = supabase
      .channel('admin-orders')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, () => load())
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [load]);

  return (
    <div className="space-y-4">
      <h1 className="section-title">Orders</h1>
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search order #, name, phone, M-Pesa code"
        className="w-full rounded-xl border border-brand-200 px-3 py-2.5 text-[15px]"
      />
      <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 md:mx-0 md:flex-wrap md:px-0">
        {TABS.map((t) => (
          <button key={t.value} onClick={() => router.replace(`/admin/orders/?tab=${t.value}`)} className={clsx('chip shrink-0 text-xs', tab === t.value && 'chip-active')}>
            {t.label}
          </button>
        ))}
      </div>
      {!orders ? (
        <PageLoader />
      ) : orders.length === 0 ? (
        <EmptyState title="Nothing here" body="New orders appear instantly." />
      ) : (
        <ul className="space-y-2">
          {orders.map((o) => (
            <li key={o.id}>
              <Link href={`/admin/orders/detail/?id=${o.id}`} className="block rounded-2xl border border-brand-100 p-3 hover:border-brand-300">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold">{o.order_number}</span>
                  <StatusBadge status={o.order_status} />
                </div>
                <p className="mt-1 text-sm">
                  {o.customer_name} · <span className="text-brand-500">{FULFILLMENT_LABEL[o.fulfillment_type]}</span>
                  {o.delivery_zone && <span className="text-brand-500"> · {o.delivery_zone}</span>}
                </p>
                <p className="mt-0.5 flex justify-between text-xs text-brand-500">
                  <span>{formatDateTime(o.created_at)}</span>
                  <span>
                    {kes(o.total_amount_kes)} · {PAYMENT_LABEL[o.payment_status]}
                    {o.stock_issue && <b className="ml-1 text-amber-700">· stock issue</b>}
                  </span>
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function AdminOrdersPage() {
  return (
    <Suspense fallback={<PageLoader />}>
      <OrdersInner />
    </Suspense>
  );
}
