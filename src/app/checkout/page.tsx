'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import clsx from 'clsx';
import { supabase } from '@/lib/supabase';
import { callFunction } from '@/lib/api';
import { cartPayload, useQuote } from '@/lib/quote';
import { friendlyError } from '@/lib/errors';
import { kes, normalizeKePhone } from '@/lib/format';
import type { FulfillmentType } from '@/lib/types';
import { useAuth } from '@/providers/AuthProvider';
import { useCart } from '@/providers/CartProvider';
import { useStore } from '@/providers/StoreProvider';
import { useToast } from '@/providers/ToastProvider';
import { Button, EmptyState, Field, PageLoader } from '@/components/ui';
import { ClockIcon, HangerIcon, MapPinIcon, StoreIcon, TruckIcon } from '@/components/icons';

const OPTIONS: { value: FulfillmentType; title: string; blurb: string; Icon: typeof TruckIcon }[] = [
  { value: 'delivery', title: 'Doorstep Delivery', blurb: 'Anywhere in Kenya', Icon: TruckIcon },
  { value: 'pickup', title: 'In-Store Pickup', blurb: 'Free · Supreme Centre, Bungoma', Icon: StoreIcon },
  { value: 'reserve_try_on', title: 'Reserve & Try On', blurb: 'Pay after fitting', Icon: HangerIcon },
];

export default function CheckoutPage() {
  const router = useRouter();
  const toast = useToast();
  const { profile, ensureSession } = useAuth();
  const { lines, loading } = useCart();
  const { settings, zones } = useStore();

  const [fulfillment, setFulfillment] = useState<FulfillmentType>('delivery');
  const [zoneId, setZoneId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [notes, setNotes] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (profile?.full_name && !name) setName(profile.full_name);
    if (profile?.phone_number && !phone) setPhone('0' + profile.phone_number.slice(3));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile]);

  const quote = useQuote(lines, fulfillment, fulfillment === 'delivery' ? zoneId : null);
  const zone = zones.find((z) => z.id === zoneId);
  const regions = useMemo(() => Array.from(new Set(zones.map((z) => z.region))), [zones]);

  if (loading && !lines.length) return <PageLoader />;
  if (!lines.length) {
    return <EmptyState title="Your cart is empty" action={<Link href="/shop/" className="underline">Continue shopping</Link>} />;
  }

  const depositLabel =
    settings?.reservation_deposit_type === 'fixed'
      ? `a ${kes(settings.reservation_deposit_value)} M-Pesa commitment deposit`
      : settings?.reservation_deposit_type === 'percent'
        ? `a ${settings.reservation_deposit_value}% M-Pesa commitment deposit`
        : 'no deposit — it’s free';

  function validate() {
    const e: Record<string, string> = {};
    if (name.trim().length < 2) e.name = 'Enter your name';
    if (!normalizeKePhone(phone)) e.phone = 'Enter a valid M-Pesa number, e.g. 0712 345 678';
    if (fulfillment === 'delivery') {
      if (!zoneId) e.zone = 'Choose your delivery zone';
      if (address.trim().length < 5) e.address = 'Building, street & landmark help our rider find you';
    }
    setErrors(e);
    return Object.keys(e).length === 0;
  }

  async function placeOrder() {
    if (!validate()) return;
    setSubmitting(true);
    try {
      await ensureSession();
      const { data, error } = await supabase.rpc('place_order', {
        p_items: cartPayload(lines),
        p_fulfillment: fulfillment,
        p_customer_name: name,
        p_customer_phone: phone,
        p_delivery_zone_id: fulfillment === 'delivery' ? zoneId : null,
        p_delivery_address: fulfillment === 'delivery' ? address : null,
        p_delivery_notes: notes || null,
      });
      if (error) throw error;
      const order = data as { order_id: string; requires_payment: boolean };

      if (!order.requires_payment) {
        toast('Reservation confirmed!', 'success');
        router.replace(`/orders/detail/?id=${order.order_id}&new=1`);
        return;
      }
      // Fire the STK push right away; the pay screen handles waiting & retries.
      try {
        await callFunction('stk-push', { order_id: order.order_id, phone });
        router.replace(`/pay/?order=${order.order_id}&sent=1`);
      } catch (e) {
        toast(friendlyError(e), 'error');
        router.replace(`/pay/?order=${order.order_id}`);
      }
    } catch (e) {
      toast(friendlyError(e), 'error');
      setSubmitting(false);
    }
  }

  const due = quote?.amount_due_online_kes ?? 0;
  const cta =
    fulfillment === 'reserve_try_on' && due === 0 ? 'Reserve now' : `Pay ${kes(due)} with M-Pesa`;

  return (
    <div className="mx-auto max-w-4xl px-4 pt-6 md:grid md:grid-cols-[1fr_340px] md:gap-8">
      <div className="space-y-8">
        <h1 className="section-title">Checkout</h1>

        <section>
          <h2 className="mb-3 font-semibold">How would you like to get it?</h2>
          <div className="grid grid-cols-3 gap-2">
            {OPTIONS.map(({ value, title, blurb, Icon }) => (
              <button
                key={value}
                type="button"
                onClick={() => setFulfillment(value)}
                className={clsx(
                  'flex flex-col items-start gap-1 rounded-2xl border-2 p-3 text-left transition',
                  fulfillment === value ? 'border-brand-900 bg-brand-50' : 'border-brand-100',
                )}
              >
                <Icon className="h-5 w-5" />
                <span className="text-[13px] font-semibold leading-tight">{title}</span>
                <span className="text-[11px] text-brand-500">{blurb}</span>
              </button>
            ))}
          </div>

          {fulfillment === 'delivery' && (
            <div className="mt-4 space-y-4">
              <label className="block">
                <span className="mb-1 block text-sm font-medium">Delivery zone</span>
                <select
                  value={zoneId ?? ''}
                  onChange={(e) => setZoneId(e.target.value || null)}
                  className={clsx('w-full rounded-xl border bg-white px-3 py-2.5 text-[15px]', errors.zone ? 'border-red-400' : 'border-brand-200')}
                >
                  <option value="">Select where we’re delivering…</option>
                  {regions.map((r) => (
                    <optgroup key={r} label={r}>
                      {zones
                        .filter((z) => z.region === r)
                        .map((z) => (
                          <option key={z.id} value={z.id}>
                            {z.name} — {kes(z.fee_kes)} ({z.eta})
                          </option>
                        ))}
                    </optgroup>
                  ))}
                </select>
                {errors.zone && <span className="mt-1 block text-xs text-red-600">{errors.zone}</span>}
              </label>
              <Field
                label="Delivery address"
                placeholder="e.g. Ngong Rd, Prestige Plaza, 3rd floor"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                error={errors.address}
              />
              <Field label="Notes for the rider (optional)" placeholder="Gate code, landmark…" value={notes} onChange={(e) => setNotes(e.target.value)} />
            </div>
          )}

          {fulfillment !== 'delivery' && settings && (
            <div className="mt-4 overflow-hidden rounded-2xl border border-brand-100">
              {settings.latitude && settings.longitude && (
                <iframe
                  title="Shop location"
                  className="h-44 w-full"
                  loading="lazy"
                  src={`https://maps.google.com/maps?q=${settings.latitude},${settings.longitude}&z=16&output=embed`}
                />
              )}
              <div className="space-y-1.5 p-4 text-sm">
                <p className="flex gap-2">
                  <MapPinIcon className="h-4 w-4 shrink-0" /> {settings.address}
                </p>
                <p className="flex gap-2">
                  <ClockIcon className="h-4 w-4 shrink-0" /> {settings.opening_hours}
                </p>
                {settings.google_maps_url && (
                  <a className="inline-block pt-1 font-semibold underline" href={settings.google_maps_url} target="_blank" rel="noreferrer">
                    Open in Google Maps
                  </a>
                )}
                {fulfillment === 'reserve_try_on' ? (
                  <p className="mt-2 rounded-xl bg-accent-50 p-3 text-accent-600">
                    We’ll hold your items for <b>{settings.reservation_hours} hours</b> with {depositLabel}. Try them on in-store and pay the
                    balance at the counter. Unclaimed reservations are released automatically.
                  </p>
                ) : (
                  <p className="mt-2 rounded-xl bg-mpesa-500/10 p-3 text-mpesa-700">No delivery fee. You’ll get a QR pickup pass + PIN once paid.</p>
                )}
              </div>
            </div>
          )}
        </section>

        <section className="space-y-4">
          <h2 className="font-semibold">Your details</h2>
          <Field label="Full name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} error={errors.name} />
          <Field
            label="M-Pesa phone number"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            placeholder="07XX XXX XXX or 01XX XXX XXX"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            error={errors.phone}
            hint="We’ll send the M-Pesa prompt and order updates to this number."
          />
        </section>
      </div>

      <aside className="mt-8 md:mt-14">
        <div className="card sticky top-20 space-y-2 text-sm">
          <h2 className="mb-2 font-semibold">Order summary</h2>
          <p className="text-brand-500">{lines.reduce((n, l) => n + l.quantity, 0)} items</p>
          <div className="flex justify-between">
            <span className="text-brand-500">Subtotal</span>
            <span>{kes(quote?.subtotal_kes)}</span>
          </div>
          {!!quote?.discount_kes && (
            <div className="flex justify-between text-mpesa-700">
              <span>Outfit discount</span>
              <span>−{kes(quote.discount_kes)}</span>
            </div>
          )}
          <div className="flex justify-between">
            <span className="text-brand-500">Delivery</span>
            <span>{fulfillment === 'delivery' ? (zone ? kes(zone.fee_kes) : '—') : 'Free'}</span>
          </div>
          <div className="flex justify-between border-t border-brand-100 pt-2 text-base font-semibold">
            <span>Total</span>
            <span>{kes(quote?.total_amount_kes)}</span>
          </div>
          {fulfillment === 'reserve_try_on' && quote && (
            <div className="rounded-xl bg-brand-50 p-3 text-xs">
              <div className="flex justify-between">
                <span>Pay now (deposit)</span>
                <b>{kes(quote.amount_due_online_kes)}</b>
              </div>
              <div className="mt-1 flex justify-between text-brand-500">
                <span>Pay at the counter</span>
                <span>{kes(quote.total_amount_kes - quote.amount_due_online_kes)}</span>
              </div>
            </div>
          )}
          <Button
            variant={due > 0 ? 'mpesa' : 'primary'}
            className="mt-3 w-full py-4 text-base"
            onClick={placeOrder}
            loading={submitting}
            disabled={!quote}
          >
            {cta}
          </Button>
          {due > 0 && <p className="text-center text-xs text-brand-500">You’ll get an M-Pesa prompt on your phone. Enter your PIN to pay.</p>}
        </div>
      </aside>
    </div>
  );
}
