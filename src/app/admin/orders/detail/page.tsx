'use client';

import Link from 'next/link';
import { Suspense, useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { callFunction } from '@/lib/api';
import { fetchOrderBundle, subscribeOrder, type OrderBundle } from '@/lib/orders';
import { friendlyError } from '@/lib/errors';
import { formatDateTime, kes, prettyPhone, STATUS_LABEL } from '@/lib/format';
import type { Order, OrderStatus } from '@/lib/types';
import { useToast } from '@/providers/ToastProvider';
import { Button, EmptyState, PageLoader } from '@/components/ui';
import { OrderTimeline } from '@/components/OrderBits';
import { Receipt } from '@/components/Receipt';
import { PickupPanel } from '@/components/admin/PickupPanel';
import { ChevronLeft, PhoneIcon, WhatsAppIcon } from '@/components/icons';

/** Next allowed actions per state (mirrors admin_update_order_status). */
function actionsFor(o: Order): { status: OrderStatus; label: string; variant?: 'danger' | 'secondary' }[] {
  const a: { status: OrderStatus; label: string; variant?: 'danger' | 'secondary' }[] = [];
  if (o.order_status === 'confirmed' && o.fulfillment_type === 'delivery') a.push({ status: 'out_for_delivery', label: 'Dispatch rider (Out for Delivery)' });
  if (o.order_status === 'confirmed' && o.fulfillment_type !== 'delivery') a.push({ status: 'ready_for_pickup', label: 'Packed — Ready for Pickup' });
  if (o.order_status === 'out_for_delivery') a.push({ status: 'completed', label: 'Delivered — Complete order' });
  if (['pending_payment', 'confirmed', 'ready_for_pickup', 'out_for_delivery'].includes(o.order_status))
    a.push({ status: 'cancelled', label: 'Cancel order', variant: 'danger' });
  return a;
}

function AdminOrderInner() {
  const id = useSearchParams().get('id') ?? '';
  const toast = useToast();
  const [data, setData] = useState<OrderBundle | null | undefined>(undefined);
  const [busy, setBusy] = useState<OrderStatus | null>(null);
  const [note, setNote] = useState('');

  const load = useCallback(() => fetchOrderBundle(id).then(setData), [id]);
  useEffect(() => {
    load();
    return subscribeOrder(id, load);
  }, [id, load]);

  if (data === undefined) return <PageLoader />;
  if (!data) return <EmptyState title="Order not found" />;
  const { order, items, history, transactions } = data;

  async function change(status: OrderStatus) {
    if (status === 'cancelled' && !confirm(`Cancel ${order.order_number}? Stock will be returned.${order.amount_paid_kes ? ' Remember to refund the customer via M-Pesa.' : ''}`)) return;
    setBusy(status);
    const { error } = await supabase.rpc('admin_update_order_status', { p_order_id: order.id, p_status: status, p_note: note || null });
    setBusy(null);
    if (error) return toast(friendlyError(error), 'error');
    setNote('');
    toast(`Marked ${STATUS_LABEL[status]}`, 'success');
    // WhatsApp/SMS the customer
    callFunction<{ delivered: boolean }>('send-notification', { order_id: order.id, event: status })
      .then((r) => !r.delivered && toast('Status saved, but the customer message could not be delivered', 'error'))
      .catch(() => {});
    load();
  }

  const isCollect = order.fulfillment_type !== 'delivery';

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <Link href="/admin/orders/" className="inline-flex items-center gap-1 text-sm text-brand-500">
        <ChevronLeft className="h-4 w-4" /> Orders
      </Link>

      <div className="card space-y-1 text-sm">
        <p className="font-semibold">{order.customer_name}</p>
        <div className="flex gap-4">
          <a href={`tel:+${order.customer_phone}`} className="inline-flex items-center gap-1 underline">
            <PhoneIcon className="h-4 w-4" /> {prettyPhone(order.customer_phone)}
          </a>
          <a href={`https://wa.me/${order.customer_phone}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 underline">
            <WhatsAppIcon className="h-4 w-4" /> WhatsApp
          </a>
        </div>
        {order.fulfillment_type === 'delivery' && (
          <p className="pt-1">
            <b>Deliver to:</b> {order.delivery_address} · {order.delivery_zone}
            {order.delivery_notes && <span className="block text-brand-500">“{order.delivery_notes}”</span>}
          </p>
        )}
        {order.reservation_expires_at && <p className="text-accent-600">Reservation held until {formatDateTime(order.reservation_expires_at)}</p>}
      </div>

      {isCollect && (order.order_status === 'confirmed' || order.order_status === 'ready_for_pickup') ? (
        <div className="card">
          <PickupPanel order={order} items={items} onDone={() => load()} />
        </div>
      ) : null}

      {actionsFor(order).length > 0 && (
        <div className="card space-y-2">
          <h2 className="font-semibold">Update status</h2>
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note (e.g. rider name) — optional" className="w-full rounded-xl border border-brand-200 px-3 py-2 text-sm" />
          {actionsFor(order).map((a) => (
            <Button key={a.status} variant={a.variant ?? 'primary'} className="w-full" onClick={() => change(a.status)} loading={busy === a.status}>
              {a.label}
            </Button>
          ))}
          <p className="text-xs text-brand-500">The customer is notified on WhatsApp/SMS automatically.</p>
        </div>
      )}

      <div className="card">
        <h2 className="mb-4 font-semibold">Timeline</h2>
        <OrderTimeline order={order} history={history} />
        <ul className="mt-4 space-y-1 border-t border-brand-50 pt-3 text-xs text-brand-500">
          {history.map((h) => (
            <li key={h.id}>
              {formatDateTime(h.created_at)} · {STATUS_LABEL[h.status]}
              {h.note && ` — ${h.note}`}
            </li>
          ))}
        </ul>
      </div>

      <Receipt order={order} items={items} />

      {transactions.length > 0 && (
        <div className="card">
          <h2 className="mb-2 font-semibold">M-Pesa attempts</h2>
          <ul className="divide-y divide-brand-50 text-sm">
            {transactions.map((t) => (
              <li key={t.id} className="flex justify-between py-2">
                <span>
                  {formatDateTime(t.created_at)} · {t.purpose}
                  <span className="block text-xs text-brand-500">{t.result_desc ?? 'Waiting for customer'}</span>
                </span>
                <span className="text-right">
                  {kes(t.amount_kes)}
                  <span className="block text-xs font-semibold">{t.mpesa_receipt_number ?? t.status}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

export default function AdminOrderPage() {
  return (
    <Suspense fallback={<PageLoader />}>
      <AdminOrderInner />
    </Suspense>
  );
}
