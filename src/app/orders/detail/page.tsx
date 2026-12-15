'use client';

import Link from 'next/link';
import { Suspense, useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { fetchOrderBundle, subscribeOrder, type OrderBundle } from '@/lib/orders';
import { FULFILLMENT_LABEL, prettyPhone } from '@/lib/format';
import { useStore } from '@/providers/StoreProvider';
import { EmptyState, PageLoader } from '@/components/ui';
import { OrderTimeline, QrPass, StatusBadge } from '@/components/OrderBits';
import { Receipt } from '@/components/Receipt';
import { ChevronLeft, MapPinIcon, WhatsAppIcon } from '@/components/icons';

function OrderDetailInner() {
  const params = useSearchParams();
  const id = params.get('id') ?? '';
  const { settings } = useStore();
  const [data, setData] = useState<OrderBundle | null | undefined>(undefined);

  const load = useCallback(() => fetchOrderBundle(id).then(setData), [id]);
  useEffect(() => {
    load();
    return subscribeOrder(id, load); // live status updates
  }, [id, load]);

  if (data === undefined) return <PageLoader />;
  if (!data) return <EmptyState title="Order not found" action={<Link className="underline" href="/orders/">My orders</Link>} />;
  const { order, items, history } = data;
  const wa = settings?.whatsapp_number;

  return (
    <div className="mx-auto max-w-2xl space-y-6 px-4 pt-4">
      <Link href="/orders/" className="inline-flex items-center gap-1 text-sm text-brand-500">
        <ChevronLeft className="h-4 w-4" /> My orders
      </Link>
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold">{order.order_number}</h1>
          <p className="text-sm text-brand-500">{FULFILLMENT_LABEL[order.fulfillment_type]}</p>
        </div>
        <StatusBadge status={order.order_status} />
      </div>

      {params.get('new') && order.fulfillment_type === 'reserve_try_on' && (
        <p className="rounded-2xl bg-mpesa-500/10 p-3 text-sm text-mpesa-700">Your items are reserved! Show the pass below at the shop.</p>
      )}

      {order.order_status === 'pending_payment' && (
        <Link href={`/pay/?order=${order.id}`} className="block rounded-2xl bg-mpesa-500 p-4 text-center font-semibold text-white">
          Complete M-Pesa payment
        </Link>
      )}

      {order.fulfillment_type !== 'delivery' && <QrPass order={order} />}

      <section className="card">
        <h2 className="mb-4 font-semibold">Order status</h2>
        <OrderTimeline order={order} history={history} />
      </section>

      {order.fulfillment_type === 'delivery' ? (
        <section className="card text-sm">
          <h2 className="mb-2 font-semibold">Delivery</h2>
          <p className="flex gap-2"><MapPinIcon className="h-4 w-4 shrink-0" /> {order.delivery_address} · {order.delivery_zone}</p>
          {order.delivery_notes && <p className="mt-1 text-brand-500">“{order.delivery_notes}”</p>}
          <p className="mt-1 text-brand-500">Rider will call {prettyPhone(order.customer_phone)}</p>
        </section>
      ) : (
        settings && (
          <section className="card text-sm">
            <h2 className="mb-2 font-semibold">Pickup location</h2>
            <p>{settings.address}</p>
            <p className="text-brand-500">{settings.opening_hours}</p>
            {settings.google_maps_url && (
              <a href={settings.google_maps_url} target="_blank" rel="noreferrer" className="mt-2 inline-block font-semibold underline">
                Directions
              </a>
            )}
          </section>
        )
      )}

      <Receipt order={order} items={items} storeName={settings?.store_name} />

      {wa && (
        <a
          href={`https://wa.me/${wa}?text=${encodeURIComponent(`Hi, I have a question about order ${order.order_number}`)}`}
          target="_blank"
          rel="noreferrer"
          className="flex items-center justify-center gap-2 rounded-xl border border-brand-200 py-3 text-sm font-semibold"
        >
          <WhatsAppIcon className="h-5 w-5" /> Chat with us on WhatsApp
        </a>
      )}
    </div>
  );
}

export default function OrderDetailPage() {
  return (
    <Suspense fallback={<PageLoader />}>
      <OrderDetailInner />
    </Suspense>
  );
}
