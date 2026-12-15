'use client';

import clsx from 'clsx';
import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import type { FulfillmentType, Order, OrderHistory, OrderStatus } from '@/lib/types';
import { formatDateTime, STATUS_LABEL } from '@/lib/format';
import { CheckIcon } from './icons';

const TONE: Record<OrderStatus, string> = {
  pending_payment: 'bg-amber-100 text-amber-800',
  confirmed: 'bg-blue-100 text-blue-800',
  ready_for_pickup: 'bg-violet-100 text-violet-800',
  out_for_delivery: 'bg-indigo-100 text-indigo-800',
  completed: 'bg-mpesa-500/15 text-mpesa-700',
  cancelled: 'bg-brand-100 text-brand-600',
  expired: 'bg-brand-100 text-brand-600',
};

export function StatusBadge({ status }: { status: OrderStatus }) {
  return <span className={clsx('rounded-full px-2.5 py-0.5 text-xs font-semibold', TONE[status])}>{STATUS_LABEL[status]}</span>;
}

function stepsFor(type: FulfillmentType): OrderStatus[] {
  return type === 'delivery'
    ? ['pending_payment', 'confirmed', 'out_for_delivery', 'completed']
    : ['pending_payment', 'confirmed', 'ready_for_pickup', 'completed'];
}

/** Pending Payment → Confirmed → Ready for Pickup / Out for Delivery → Completed */
export function OrderTimeline({ order, history }: { order: Order; history: OrderHistory[] }) {
  if (order.order_status === 'cancelled' || order.order_status === 'expired') {
    const last = history[history.length - 1];
    return (
      <div className="rounded-2xl bg-brand-50 p-4 text-sm text-brand-700">
        <StatusBadge status={order.order_status} />
        {last?.note && <p className="mt-2">{last.note}</p>}
      </div>
    );
  }
  const steps = stepsFor(order.fulfillment_type);
  const current = steps.indexOf(order.order_status);
  return (
    <ol className="relative space-y-5 pl-8">
      <span className="absolute bottom-2 left-[11px] top-2 w-0.5 bg-brand-100" aria-hidden />
      {steps.map((s, i) => {
        const done = i < current || order.order_status === 'completed';
        const active = i === current && order.order_status !== 'completed';
        const when = history.find((h) => h.status === s)?.created_at;
        return (
          <li key={s} className="relative">
            <span
              className={clsx(
                'absolute -left-8 top-0 flex h-6 w-6 items-center justify-center rounded-full border-2',
                done && 'border-mpesa-500 bg-mpesa-500 text-white',
                active && 'border-brand-900 bg-white',
                !done && !active && 'border-brand-200 bg-white',
              )}
            >
              {done ? <CheckIcon className="h-3.5 w-3.5" strokeWidth={3} /> : active ? <span className="h-2 w-2 rounded-full bg-brand-900" /> : null}
            </span>
            <p className={clsx('text-sm font-medium', done || active ? 'text-brand-900' : 'text-brand-400')}>{STATUS_LABEL[s]}</p>
            {when && <p className="text-xs text-brand-500">{formatDateTime(when)}</p>}
          </li>
        );
      })}
    </ol>
  );
}

/** Digital pickup pass: QR (opaque token) + 6-digit PIN fallback. */
export function QrPass({ order }: { order: Order }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    if (!order.pickup_qr_code) return;
    QRCode.toDataURL(`WAMAIKO-PICKUP:${order.pickup_qr_code}`, { margin: 1, width: 480, errorCorrectionLevel: 'M' }).then(setSrc);
  }, [order.pickup_qr_code]);
  if (!order.pickup_qr_code || !order.pickup_pin) return null;
  const collectable = order.order_status === 'confirmed' || order.order_status === 'ready_for_pickup';
  return (
    <div className={clsx('rounded-3xl border-2 border-dashed p-5 text-center', collectable ? 'border-brand-300 bg-white' : 'border-brand-100 opacity-60')}>
      <p className="text-xs font-semibold uppercase tracking-widest text-brand-500">Pickup pass · {order.order_number}</p>
      {src && <img src={src} alt="Pickup QR code" className="mx-auto my-4 h-52 w-52" />}
      <p className="text-xs text-brand-500">or tell the cashier your PIN</p>
      <p className="mt-1 font-mono text-3xl font-bold tracking-[0.35em] text-brand-900">{order.pickup_pin}</p>
      {order.reservation_expires_at && collectable && (
        <p className="mt-3 text-xs text-accent-600">Held until {formatDateTime(order.reservation_expires_at)}</p>
      )}
      {!collectable && <p className="mt-3 text-xs text-brand-500">This pass is no longer active.</p>}
    </div>
  );
}
