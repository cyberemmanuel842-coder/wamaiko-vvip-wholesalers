'use client';

import { useState } from 'react';
import clsx from 'clsx';
import { supabase } from '@/lib/supabase';
import { callFunction } from '@/lib/api';
import { friendlyError } from '@/lib/errors';
import { FULFILLMENT_LABEL, kes } from '@/lib/format';
import type { Order, OrderItem } from '@/lib/types';
import { useToast } from '@/providers/ToastProvider';
import { Button } from '@/components/ui';
import { StatusBadge } from '@/components/OrderBits';

const METHODS = [
  { value: 'cash', label: 'Cash' },
  { value: 'mpesa_till', label: 'M-Pesa Till' },
  { value: 'card', label: 'Card' },
] as const;

/**
 * Hand-over panel: shows what to give the customer, collects any balance
 * (cash / till / card, or an STK push to their phone), and marks it Picked Up.
 */
export function PickupPanel({ order, items, onDone }: { order: Order; items: OrderItem[]; onDone: (o: Order) => void }) {
  const toast = useToast();
  const balance = Math.max(0, order.total_amount_kes - order.amount_paid_kes);
  const [method, setMethod] = useState<(typeof METHODS)[number]['value']>('cash');
  const [busy, setBusy] = useState(false);
  const collectable = order.order_status === 'confirmed' || order.order_status === 'ready_for_pickup';

  async function complete() {
    setBusy(true);
    const { data, error } = await supabase.rpc('admin_complete_pickup', {
      p_order_id: order.id,
      p_balance_collected_kes: balance,
      p_payment_method: method,
    });
    setBusy(false);
    if (error) return toast(friendlyError(error), 'error');
    toast(`${order.order_number} marked as picked up`, 'success');
    callFunction('send-notification', { order_id: order.id, event: 'completed' }).catch(() => {});
    onDone(data as Order);
  }

  async function stkBalance() {
    setBusy(true);
    try {
      await callFunction('stk-push', { order_id: order.id, purpose: 'balance' });
      toast('M-Pesa prompt sent to the customer’s phone. Complete pickup once it shows as paid.', 'info');
    } catch (e) {
      toast(friendlyError(e), 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-lg font-semibold">{order.order_number}</p>
          <p className="text-sm text-brand-500">
            {order.customer_name} · {FULFILLMENT_LABEL[order.fulfillment_type]}
          </p>
        </div>
        <StatusBadge status={order.order_status} />
      </div>
      <ul className="divide-y divide-brand-50 rounded-2xl bg-brand-50 px-3">
        {items.map((i) => (
          <li key={i.id} className="flex justify-between py-2 text-sm">
            <span>
              <b>{i.quantity}×</b> {i.product_name}
            </span>
            <span className="font-semibold">
              {i.size} · {i.color}
            </span>
          </li>
        ))}
      </ul>
      {order.stock_issue && <p className="rounded-xl bg-amber-50 p-2 text-sm text-amber-800">⚠ Stock issue flagged on this order — check items before handing over.</p>}
      {!collectable ? (
        <p className="rounded-xl bg-brand-50 p-3 text-sm">This order is {order.order_status.replace(/_/g, ' ')} and can’t be collected.</p>
      ) : (
        <>
          {balance > 0 ? (
            <div className="rounded-2xl border-2 border-accent-400 p-3">
              <p className="text-sm text-brand-600">Balance to collect</p>
              <p className="text-2xl font-semibold">{kes(balance)}</p>
              <div className="mt-2 flex gap-2">
                {METHODS.map((m) => (
                  <button key={m.value} onClick={() => setMethod(m.value)} className={clsx('chip text-xs', method === m.value && 'chip-active')}>
                    {m.label}
                  </button>
                ))}
              </div>
              <button onClick={stkBalance} disabled={busy} className="mt-2 text-xs text-mpesa-700 underline">
                Or send M-Pesa prompt to {order.customer_phone.replace(/^254/, '0')}
              </button>
            </div>
          ) : (
            <p className="rounded-xl bg-mpesa-500/10 p-3 text-sm font-medium text-mpesa-700">Fully paid ✓ {order.mpesa_receipt_number && `· ${order.mpesa_receipt_number}`}</p>
          )}
          <Button className="w-full py-4 text-base" onClick={complete} loading={busy}>
            {balance > 0 ? `Collected ${kes(balance)} — mark Picked Up` : 'Mark as Picked Up'}
          </Button>
        </>
      )}
    </div>
  );
}
