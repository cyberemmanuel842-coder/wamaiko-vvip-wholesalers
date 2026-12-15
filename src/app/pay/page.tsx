'use client';

import Link from 'next/link';
import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { callFunction } from '@/lib/api';
import { fetchOrderBundle, subscribeOrder, type OrderBundle } from '@/lib/orders';
import { friendlyError } from '@/lib/errors';
import { kes, prettyPhone } from '@/lib/format';
import { useCart } from '@/providers/CartProvider';
import { useStore } from '@/providers/StoreProvider';
import { Button, EmptyState, Field, PageLoader } from '@/components/ui';
import { Receipt } from '@/components/Receipt';
import { QrPass } from '@/components/OrderBits';
import { CheckIcon, PhoneIcon } from '@/components/icons';

const PROMPT_TIMEOUT_S = 90; // Safaricom cancels unanswered prompts after ~60–90s
const FAIL_COPY: Record<string, string> = {
  cancelled: 'You cancelled the M-Pesa prompt.',
  timeout: 'The M-Pesa prompt timed out before a PIN was entered.',
  failed: 'M-Pesa could not complete the payment.',
};

function PayInner() {
  const params = useSearchParams();
  const orderId = params.get('order') ?? '';
  const { refresh: refreshCart } = useCart();
  const { settings } = useStore();

  const [data, setData] = useState<OrderBundle | null | undefined>(undefined);
  const [phone, setPhone] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [waitingSince, setWaitingSince] = useState<number | null>(params.get('sent') ? Date.now() : null);
  const [now, setNow] = useState(Date.now());
  const pollRef = useRef<ReturnType<typeof setInterval>>();

  const load = useCallback(async () => {
    const b = await fetchOrderBundle(orderId);
    setData(b);
    if (b && !phone) setPhone('0' + b.order.customer_phone.slice(3));
    return b;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderId]);

  useEffect(() => {
    load();
    return subscribeOrder(orderId, load); // Realtime: instant update when the callback lands
  }, [orderId, load]);

  const order = data?.order;
  const latest = data?.transactions[0];
  const paid = !!order && order.order_status !== 'pending_payment' && order.order_status !== 'expired' && order.amount_paid_kes >= order.amount_due_online_kes;
  const waiting = !paid && !!waitingSince && (!latest || latest.status === 'initiated');
  const failed = !paid && latest && latest.status !== 'initiated' && latest.status !== 'success';

  // Fallback poll: asks the server to STK-Query Safaricom if the callback is late.
  useEffect(() => {
    if (!waiting) return;
    const tick = setInterval(() => setNow(Date.now()), 1000);
    pollRef.current = setInterval(async () => {
      try {
        await callFunction('payment-status', { order_id: orderId });
      } catch {
        /* ignore transient errors */
      }
      load();
    }, 5000);
    return () => {
      clearInterval(tick);
      clearInterval(pollRef.current);
    };
  }, [waiting, orderId, load]);

  useEffect(() => {
    if (paid) refreshCart();
  }, [paid, refreshCart]);

  async function sendPrompt() {
    setError(null);
    setSending(true);
    try {
      await callFunction('stk-push', { order_id: orderId, phone });
      setWaitingSince(Date.now());
      await load();
    } catch (e) {
      const msg = friendlyError(e);
      setError(msg);
      if ((e as Error).message === 'PROMPT_ALREADY_SENT') setWaitingSince(Date.now());
    } finally {
      setSending(false);
    }
  }

  if (data === undefined) return <PageLoader />;
  if (!data || !order) return <EmptyState title="Order not found" action={<Link className="underline" href="/orders/">My orders</Link>} />;

  // ---------- Success ----------
  if (paid) {
    return (
      <div className="mx-auto max-w-md space-y-5 px-4 pt-8">
        <div className="text-center">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-mpesa-500 text-white">
            <CheckIcon className="h-8 w-8" strokeWidth={3} />
          </div>
          <h1 className="mt-4 text-2xl font-semibold">{order.fulfillment_type === 'reserve_try_on' ? 'Reservation confirmed' : 'Payment received'}</h1>
          <p className="mt-1 text-sm text-brand-500">We’ve sent a confirmation to {prettyPhone(order.customer_phone)}.</p>
        </div>
        {order.stock_issue && (
          <p className="rounded-2xl bg-amber-50 p-3 text-sm text-amber-800">
            One item sold out while you were paying. Our team will contact you shortly to swap it or refund you.
          </p>
        )}
        {order.fulfillment_type !== 'delivery' && <QrPass order={order} />}
        <Receipt order={order} items={data.items} storeName={settings?.store_name} />
        <Link href={`/orders/detail/?id=${order.id}`}>
          <Button className="mt-2 w-full">Track order</Button>
        </Link>
      </div>
    );
  }

  if (order.order_status === 'expired' || order.order_status === 'cancelled') {
    return (
      <EmptyState
        title={`Order ${order.order_status}`}
        body="This order can no longer be paid. Your items are still in your cart if available."
        action={<Link href="/cart/" className="underline">Back to cart</Link>}
      />
    );
  }

  const due = order.amount_due_online_kes - order.amount_paid_kes;
  const remaining = waitingSince ? Math.max(0, PROMPT_TIMEOUT_S - Math.floor((now - waitingSince) / 1000)) : 0;

  // ---------- Waiting for PIN ----------
  if (waiting) {
    return (
      <div className="mx-auto max-w-md px-4 pt-12 text-center">
        <div className="relative mx-auto h-28 w-28">
          <span className="absolute inset-0 animate-pulse-ring rounded-full bg-mpesa-500/40" />
          <span className="relative flex h-28 w-28 items-center justify-center rounded-full bg-mpesa-500 text-white">
            <PhoneIcon className="h-12 w-12" />
          </span>
        </div>
        <h1 className="mt-8 text-xl font-semibold">Waiting for M-Pesa PIN confirmation…</h1>
        <p className="mt-2 text-sm text-brand-600">
          Check your phone <b>{phone}</b> and enter your M-Pesa PIN to pay{' '}
          <b>{kes(due)}</b> to {settings?.store_name ?? 'the shop'}.
        </p>
        <p className="mt-6 text-xs text-brand-400">{remaining > 0 ? `Prompt expires in ${remaining}s` : 'Still checking with M-Pesa…'}</p>
        {remaining === 0 && (
          <Button variant="secondary" className="mt-4" onClick={sendPrompt} loading={sending}>
            Didn’t get it? Resend prompt
          </Button>
        )}
        <p className="mt-8 text-xs text-brand-400">Order {order.order_number} · Don’t close this screen — it updates automatically.</p>
      </div>
    );
  }

  // ---------- Not sent yet / failed ----------
  return (
    <div className="mx-auto max-w-md px-4 pt-8">
      <h1 className="text-xl font-semibold">Pay with M-Pesa</h1>
      <p className="mt-1 text-sm text-brand-500">Order {order.order_number}</p>

      {failed && (
        <div className="mt-4 rounded-2xl bg-red-50 p-4 text-sm text-red-700">
          {FAIL_COPY[latest!.status] ?? 'Payment failed.'} {latest!.result_desc && <span className="block text-xs opacity-80">{latest!.result_desc}</span>}
        </div>
      )}

      <div className="mt-6 rounded-2xl bg-brand-50 p-4">
        <p className="text-sm text-brand-500">{order.fulfillment_type === 'reserve_try_on' ? 'Commitment deposit' : 'Amount to pay'}</p>
        <p className="text-3xl font-semibold">{kes(due)}</p>
      </div>

      <Field
        className="mt-6"
        label="M-Pesa phone number"
        type="tel"
        inputMode="tel"
        value={phone}
        onChange={(e) => setPhone(e.target.value)}
        error={error}
      />
      <Button variant="mpesa" className="mt-4 w-full py-4 text-base" onClick={sendPrompt} loading={sending}>
        {failed ? 'Try again' : 'Send M-Pesa prompt'}
      </Button>
      <ol className="mt-6 space-y-1 text-xs text-brand-500">
        <li>1. Tap the button — an M-Pesa pop-up appears on your phone.</li>
        <li>2. Enter your M-Pesa PIN and confirm.</li>
        <li>3. This page updates automatically with your receipt.</li>
      </ol>
    </div>
  );
}

export default function PayPage() {
  return (
    <Suspense fallback={<PageLoader />}>
      <PayInner />
    </Suspense>
  );
}
