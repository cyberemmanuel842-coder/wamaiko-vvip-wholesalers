import type { Order, OrderItem } from '@/lib/types';
import { FULFILLMENT_LABEL, formatDateTime, kes, PAYMENT_LABEL, prettyPhone } from '@/lib/format';

/** Digital receipt with the M-Pesa transaction code. */
export function Receipt({ order, items, storeName }: { order: Order; items: OrderItem[]; storeName?: string }) {
  const balance = Math.max(0, order.total_amount_kes - order.amount_paid_kes);
  return (
    <div className="rounded-3xl border border-brand-100 bg-white p-5 text-sm">
      <div className="flex items-start justify-between">
        <div>
          <p className="font-display text-lg font-semibold">{storeName ?? 'Wamaiko VVIP Wholesalers'}</p>
          <p className="text-xs text-brand-500">Receipt · {order.order_number}</p>
        </div>
        <span className="rounded-full bg-brand-50 px-2.5 py-1 text-xs font-semibold">{PAYMENT_LABEL[order.payment_status]}</span>
      </div>

      {order.mpesa_receipt_number && (
        <div className="mt-4 rounded-2xl bg-mpesa-500/10 p-3">
          <p className="text-xs text-mpesa-700">M-Pesa transaction code</p>
          <p className="font-mono text-xl font-bold tracking-wider text-mpesa-700">{order.mpesa_receipt_number}</p>
          {order.paid_at && <p className="text-xs text-mpesa-700/80">{formatDateTime(order.paid_at)}</p>}
        </div>
      )}

      <ul className="mt-4 divide-y divide-brand-50">
        {items.map((i) => (
          <li key={i.id} className="flex justify-between gap-3 py-2">
            <span className="text-brand-700">
              {i.quantity}× {i.product_name} <span className="text-brand-400">({i.size}, {i.color})</span>
            </span>
            <span className="shrink-0">{kes(i.unit_price_kes * i.quantity)}</span>
          </li>
        ))}
      </ul>

      <dl className="mt-2 space-y-1 border-t border-brand-100 pt-3">
        <div className="flex justify-between"><dt className="text-brand-500">Subtotal</dt><dd>{kes(order.subtotal_kes)}</dd></div>
        {order.discount_kes > 0 && (
          <div className="flex justify-between text-mpesa-700"><dt>Outfit discount</dt><dd>−{kes(order.discount_kes)}</dd></div>
        )}
        {order.fulfillment_type === 'delivery' && (
          <div className="flex justify-between"><dt className="text-brand-500">Delivery · {order.delivery_zone}</dt><dd>{kes(order.delivery_fee_kes)}</dd></div>
        )}
        <div className="flex justify-between font-semibold"><dt>Total</dt><dd>{kes(order.total_amount_kes)}</dd></div>
        <div className="flex justify-between"><dt className="text-brand-500">Paid</dt><dd>{kes(order.amount_paid_kes)}</dd></div>
        {balance > 0 && (
          <div className="flex justify-between font-semibold text-accent-600"><dt>Balance at counter</dt><dd>{kes(balance)}</dd></div>
        )}
      </dl>

      <p className="mt-4 text-xs text-brand-500">
        {FULFILLMENT_LABEL[order.fulfillment_type]} · {order.customer_name} · {prettyPhone(order.customer_phone)} · {formatDateTime(order.created_at)}
      </p>
    </div>
  );
}
