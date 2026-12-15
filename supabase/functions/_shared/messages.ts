/**
 * Message copy for every customer-facing event. `params` are the WhatsApp
 * template variables ({{1}}, {{2}} ...) in order — register templates in Meta
 * Business Manager with the same variable order (see docs/NOTIFICATIONS.md).
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Message } from './notify.ts';
import { notifyPhone } from './notify.ts';

export interface OrderRow {
  id: string;
  order_number: string;
  user_id: string;
  customer_name: string;
  customer_phone: string;
  fulfillment_type: 'delivery' | 'pickup' | 'reserve_try_on';
  delivery_zone: string | null;
  total_amount_kes: number;
  amount_paid_kes: number;
  mpesa_receipt_number: string | null;
  pickup_pin: string | null;
  reservation_expires_at: string | null;
  order_status: string;
}

interface StoreRow {
  store_name: string;
  address: string;
  opening_hours: string;
}

export const kes = (n: number) => `KES ${n.toLocaleString('en-KE')}`;

const siteUrl = () => Deno.env.get('SITE_URL') ?? '';
const trackUrl = (o: OrderRow) => (siteUrl() ? `${siteUrl()}/orders/detail/?id=${o.id}` : '');

function eatTime(iso: string | null): string {
  if (!iso) return '';
  return new Date(iso).toLocaleString('en-KE', {
    timeZone: 'Africa/Nairobi',
    weekday: 'short',
    hour: 'numeric',
    minute: '2-digit',
    day: 'numeric',
    month: 'short',
  });
}

export type OrderEvent =
  | 'order_confirmed'
  | 'reservation_confirmed'
  | 'payment_received'
  | 'ready_for_pickup'
  | 'out_for_delivery'
  | 'completed'
  | 'cancelled'
  | 'reservation_expired';

export function buildOrderMessage(event: OrderEvent, o: OrderRow, store: StoreRow, extra: { amount?: number } = {}): Message {
  const first = o.customer_name.split(' ')[0];
  const balance = Math.max(0, o.total_amount_kes - o.amount_paid_kes);
  const link = trackUrl(o);
  const tail = link ? `\nTrack: ${link}` : '';
  switch (event) {
    case 'order_confirmed': {
      const how =
        o.fulfillment_type === 'delivery'
          ? `We'll deliver to ${o.delivery_zone}. You'll get a message when the rider leaves.`
          : `Collect at ${store.address} (${store.opening_hours}). Show your QR pass or PIN ${o.pickup_pin}.`;
      return {
        event,
        title: 'Payment received ✅',
        params: [first, o.order_number, kes(o.amount_paid_kes), o.mpesa_receipt_number ?? '-', how],
        text: `Hi ${first}, payment of ${kes(o.amount_paid_kes)} for order ${o.order_number} received. M-Pesa ref: ${o.mpesa_receipt_number ?? 'pending'}. ${how}${tail}`,
      };
    }
    case 'reservation_confirmed':
      return {
        event,
        title: 'Reservation confirmed',
        params: [first, o.order_number, eatTime(o.reservation_expires_at), o.pickup_pin ?? '-', kes(balance)],
        text:
          `Hi ${first}, your try-on reservation ${o.order_number} is held until ${eatTime(o.reservation_expires_at)}. ` +
          `Visit ${store.address} and show PIN ${o.pickup_pin}. Balance at the counter: ${kes(balance)}.${tail}`,
      };
    case 'payment_received':
      return {
        event,
        title: 'Payment received',
        params: [first, kes(extra.amount ?? 0), o.order_number, o.mpesa_receipt_number ?? '-', kes(balance)],
        text: `Hi ${first}, we received ${kes(extra.amount ?? 0)} for order ${o.order_number} (M-Pesa ref ${o.mpesa_receipt_number ?? '-'}). Balance: ${kes(balance)}.`,
      };
    case 'ready_for_pickup':
      return {
        event,
        title: 'Ready for pickup 🛍️',
        params: [first, o.order_number, store.address, o.pickup_pin ?? '-'],
        text: `Hi ${first}, order ${o.order_number} is ready at ${store.address} (${store.opening_hours}). Show PIN ${o.pickup_pin} or your QR pass.${balance ? ` Balance due: ${kes(balance)}.` : ''}${tail}`,
      };
    case 'out_for_delivery':
      return {
        event,
        title: 'Out for delivery 🚚',
        params: [first, o.order_number, o.delivery_zone ?? ''],
        text: `Hi ${first}, order ${o.order_number} is on its way to ${o.delivery_zone}. Our rider will call you on arrival.${tail}`,
      };
    case 'completed':
      return {
        event,
        title: 'Order completed',
        params: [first, o.order_number, store.store_name],
        text: `Asante ${first}! Order ${o.order_number} is complete. Thank you for shopping with ${store.store_name}.`,
      };
    case 'cancelled':
      return {
        event,
        title: 'Order cancelled',
        params: [first, o.order_number],
        text: `Hi ${first}, order ${o.order_number} has been cancelled.${o.amount_paid_kes ? ' Any payment will be refunded to your M-Pesa within 48 hours.' : ''}`,
      };
    case 'reservation_expired':
      return {
        event,
        title: 'Reservation expired',
        params: [first, o.order_number],
        text: `Hi ${first}, your try-on reservation ${o.order_number} has expired and the items are back on the shelf. You can reserve again anytime.`,
      };
  }
}

export function restockMessage(productName: string, size: string, color: string, productId: string): Message {
  const link = siteUrl() ? ` ${siteUrl()}/product/?id=${productId}` : '';
  return {
    event: 'restock',
    title: 'Back in stock',
    params: [productName, size, color, link.trim()],
    text: `Good news! ${productName} (${size}, ${color}) is back in stock. Grab yours before it goes:${link}`,
  };
}

/** Load the order + store settings and notify the customer of `event`. */
export async function notifyOrderEvent(db: SupabaseClient, orderId: string, event: OrderEvent, extra: { amount?: number } = {}) {
  const [{ data: order }, { data: store }] = await Promise.all([
    db.from('orders').select('*').eq('id', orderId).single(),
    db.from('store_settings').select('store_name,address,opening_hours').eq('id', 1).single(),
  ]);
  if (!order || !store) return false;
  const msg = buildOrderMessage(event, order as OrderRow, store as StoreRow, extra);
  return notifyPhone(db, order.customer_phone, msg, { orderId, userId: order.user_id });
}
