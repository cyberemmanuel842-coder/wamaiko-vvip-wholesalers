'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import type { Order } from '@/lib/types';
import { FULFILLMENT_LABEL, formatDate, kes } from '@/lib/format';
import { useAuth } from '@/providers/AuthProvider';
import { EmptyState, PageLoader } from '@/components/ui';
import { StatusBadge } from '@/components/OrderBits';
import { ChevronRight, QrIcon, ReceiptIcon } from '@/components/icons';

export default function OrdersPage() {
  const { user, ready, isGuest } = useAuth();
  const [orders, setOrders] = useState<Order[] | null>(null);

  useEffect(() => {
    if (!ready) return;
    if (!user) return setOrders([]);
    supabase
      .from('orders')
      .select('*')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .limit(50)
      .then(({ data }) => setOrders((data ?? []) as Order[]));
  }, [ready, user]);

  if (!orders) return <PageLoader />;
  if (!orders.length) {
    return (
      <EmptyState
        icon={<ReceiptIcon className="h-6 w-6" />}
        title="No orders yet"
        body={user ? 'Orders you place will show here with live tracking and pickup passes.' : 'Sign in to see orders placed on another device.'}
        action={
          <Link href={user ? '/shop/' : '/account/'} className="rounded-xl bg-brand-900 px-5 py-3 text-sm font-semibold text-white">
            {user ? 'Start shopping' : 'Sign in'}
          </Link>
        }
      />
    );
  }

  return (
    <div className="mx-auto max-w-2xl px-4 pt-6">
      <h1 className="section-title mb-4">My orders</h1>
      {isGuest && (
        <Link href="/account/" className="mb-4 block rounded-2xl bg-accent-50 p-3 text-sm text-accent-600">
          You’re shopping as a guest. <b>Create an account</b> to keep these orders on all your devices →
        </Link>
      )}
      <ul className="space-y-3">
        {orders.map((o) => {
          const pass = o.pickup_pin && (o.order_status === 'confirmed' || o.order_status === 'ready_for_pickup');
          return (
            <li key={o.id}>
              <Link
                href={o.order_status === 'pending_payment' ? `/pay/?order=${o.id}` : `/orders/detail/?id=${o.id}`}
                className="flex items-center gap-3 rounded-2xl border border-brand-100 p-4 hover:border-brand-300"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold">{o.order_number}</span>
                    <StatusBadge status={o.order_status} />
                  </div>
                  <p className="mt-1 text-xs text-brand-500">
                    {formatDate(o.created_at)} · {FULFILLMENT_LABEL[o.fulfillment_type]} · {kes(o.total_amount_kes)}
                  </p>
                  {o.order_status === 'pending_payment' && <p className="mt-1 text-xs font-semibold text-mpesa-700">Tap to complete M-Pesa payment</p>}
                </div>
                {pass && <QrIcon className="h-6 w-6 text-brand-700" />}
                <ChevronRight className="h-5 w-5 text-brand-300" />
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
