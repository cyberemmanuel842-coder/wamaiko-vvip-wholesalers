import { supabase } from './supabase';
import { MPESA_TXN_COLUMNS, type MpesaTxn, type Order, type OrderHistory, type OrderItem } from './types';

export interface OrderBundle {
  order: Order;
  items: OrderItem[];
  history: OrderHistory[];
  transactions: MpesaTxn[];
}

export async function fetchOrderBundle(id: string): Promise<OrderBundle | null> {
  const [o, i, h, t] = await Promise.all([
    supabase.from('orders').select('*').eq('id', id).maybeSingle(),
    supabase.from('order_items').select('*').eq('order_id', id),
    supabase.from('order_status_history').select('id, status, note, created_at').eq('order_id', id).order('created_at'),
    supabase.from('mpesa_transactions').select(MPESA_TXN_COLUMNS).eq('order_id', id).order('created_at', { ascending: false }),
  ]);
  if (!o.data) return null;
  return {
    order: o.data as Order,
    items: (i.data ?? []) as OrderItem[],
    history: (h.data ?? []) as OrderHistory[],
    transactions: (t.data ?? []) as MpesaTxn[],
  };
}

/** Subscribe to changes on one order and its M-Pesa attempts (RLS-scoped). */
export function subscribeOrder(id: string, onChange: () => void) {
  const channel = supabase
    .channel(`order-${id}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'orders', filter: `id=eq.${id}` }, onChange)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'mpesa_transactions', filter: `order_id=eq.${id}` }, onChange)
    .subscribe();
  return () => {
    supabase.removeChannel(channel);
  };
}
