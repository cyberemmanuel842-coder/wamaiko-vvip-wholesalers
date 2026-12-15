'use client';

import { useEffect, useState } from 'react';
import clsx from 'clsx';
import { supabase } from '@/lib/supabase';
import { friendlyError } from '@/lib/errors';
import { kes, normalizeKePhone } from '@/lib/format';
import type { DeliveryZone, StoreSettings } from '@/lib/types';
import { useStore } from '@/providers/StoreProvider';
import { useToast } from '@/providers/ToastProvider';
import { Button, Field, PageLoader } from '@/components/ui';
import { TrashIcon } from '@/components/icons';

/** Store info, Reserve & Try On rules, and delivery zones/fees. */
export default function SettingsPage() {
  const toast = useToast();
  const { reload } = useStore();
  const [s, setS] = useState<StoreSettings | null>(null);
  const [zones, setZones] = useState<DeliveryZone[]>([]);
  const [saving, setSaving] = useState(false);
  const [newZone, setNewZone] = useState({ name: '', region: 'Nairobi', fee_kes: '', eta: 'Same day' });

  const loadZones = () =>
    supabase
      .from('delivery_zones')
      .select('*')
      .order('sort_order')
      .then(({ data }) => setZones((data ?? []) as DeliveryZone[]));

  useEffect(() => {
    supabase
      .from('store_settings')
      .select('*')
      .eq('id', 1)
      .single()
      .then(({ data }) => setS(data as StoreSettings));
    loadZones();
  }, []);

  if (!s) return <PageLoader />;
  const set = <K extends keyof StoreSettings>(k: K, v: StoreSettings[K]) => setS({ ...s, [k]: v });

  async function saveSettings() {
    if (!s) return;
    for (const k of ['support_phone', 'whatsapp_number'] as const) {
      if (s[k] && !normalizeKePhone(s[k]!)) return toast(`Invalid ${k.replace('_', ' ')}`, 'error');
    }
    setSaving(true);
    const { error } = await supabase
      .from('store_settings')
      .update({
        store_name: s.store_name,
        address: s.address,
        latitude: s.latitude,
        longitude: s.longitude,
        google_maps_url: s.google_maps_url || null,
        opening_hours: s.opening_hours,
        support_phone: s.support_phone ? normalizeKePhone(s.support_phone) : null,
        whatsapp_number: s.whatsapp_number ? normalizeKePhone(s.whatsapp_number) : null,
        reservation_hours: s.reservation_hours,
        reservation_deposit_type: s.reservation_deposit_type,
        reservation_deposit_value: s.reservation_deposit_value,
        unpaid_order_ttl_minutes: s.unpaid_order_ttl_minutes,
        low_stock_threshold: s.low_stock_threshold,
      })
      .eq('id', 1);
    setSaving(false);
    if (error) return toast(friendlyError(error), 'error');
    toast('Settings saved', 'success');
    reload();
  }

  async function updateZone(z: DeliveryZone, patch: Partial<DeliveryZone>) {
    const { error } = await supabase.from('delivery_zones').update(patch).eq('id', z.id);
    if (error) toast(friendlyError(error), 'error');
    loadZones();
    reload();
  }

  async function addZone() {
    const fee = parseInt(newZone.fee_kes);
    if (!newZone.name.trim() || isNaN(fee)) return toast('Zone name and fee are required', 'error');
    const { error } = await supabase.from('delivery_zones').insert({
      name: newZone.name.trim(),
      region: newZone.region.trim() || 'Other',
      fee_kes: fee,
      eta: newZone.eta,
      sort_order: (zones.at(-1)?.sort_order ?? 0) + 10,
    });
    if (error) return toast(friendlyError(error), 'error');
    setNewZone({ name: '', region: newZone.region, fee_kes: '', eta: newZone.eta });
    loadZones();
    reload();
  }

  return (
    <div className="mx-auto max-w-2xl space-y-8 pb-10">
      <h1 className="section-title">Settings</h1>

      <section className="card space-y-4">
        <h2 className="font-semibold">Shop</h2>
        <Field label="Store name" value={s.store_name} onChange={(e) => set('store_name', e.target.value)} />
        <Field label="Physical address" value={s.address} onChange={(e) => set('address', e.target.value)} />
        <Field label="Opening hours" value={s.opening_hours} onChange={(e) => set('opening_hours', e.target.value)} />
        <div className="grid grid-cols-2 gap-3">
          <Field label="Latitude" inputMode="decimal" value={s.latitude ?? ''} onChange={(e) => set('latitude', parseFloat(e.target.value) || null)} />
          <Field label="Longitude" inputMode="decimal" value={s.longitude ?? ''} onChange={(e) => set('longitude', parseFloat(e.target.value) || null)} />
        </div>
        <Field label="Google Maps link" value={s.google_maps_url ?? ''} onChange={(e) => set('google_maps_url', e.target.value)} hint="Share → Copy link from Google Maps" />
        <div className="grid grid-cols-2 gap-3">
          <Field label="Support phone" value={s.support_phone ?? ''} onChange={(e) => set('support_phone', e.target.value)} />
          <Field label="WhatsApp number" value={s.whatsapp_number ?? ''} onChange={(e) => set('whatsapp_number', e.target.value)} />
        </div>
      </section>

      <section className="card space-y-4">
        <h2 className="font-semibold">Reserve &amp; Try On</h2>
        <Field
          label="Hold items for (hours)"
          inputMode="numeric"
          value={String(s.reservation_hours)}
          onChange={(e) => set('reservation_hours', Math.max(1, Math.min(168, parseInt(e.target.value) || 1)))}
        />
        <div>
          <span className="mb-1 block text-sm font-medium">Commitment deposit</span>
          <div className="flex gap-2">
            {(['none', 'fixed', 'percent'] as const).map((t) => (
              <button key={t} onClick={() => set('reservation_deposit_type', t)} className={clsx('chip', s.reservation_deposit_type === t && 'chip-active')}>
                {t === 'none' ? 'Free' : t === 'fixed' ? 'Fixed KES' : '% of order'}
              </button>
            ))}
          </div>
        </div>
        {s.reservation_deposit_type !== 'none' && (
          <Field
            label={s.reservation_deposit_type === 'fixed' ? 'Deposit (KES)' : 'Deposit (%)'}
            inputMode="numeric"
            value={String(s.reservation_deposit_value)}
            onChange={(e) => set('reservation_deposit_value', parseInt(e.target.value.replace(/\D/g, '')) || 0)}
          />
        )}
      </section>

      <section className="card space-y-4">
        <h2 className="font-semibold">Operations</h2>
        <div className="grid grid-cols-2 gap-3">
          <Field
            label="Expire unpaid orders after (min)"
            inputMode="numeric"
            value={String(s.unpaid_order_ttl_minutes)}
            onChange={(e) => set('unpaid_order_ttl_minutes', parseInt(e.target.value) || 30)}
          />
          <Field label="Low-stock warning at" inputMode="numeric" value={String(s.low_stock_threshold)} onChange={(e) => set('low_stock_threshold', parseInt(e.target.value) || 0)} />
        </div>
      </section>

      <Button className="w-full" onClick={saveSettings} loading={saving}>
        Save settings
      </Button>

      <section className="card">
        <h2 className="mb-3 font-semibold">Delivery zones</h2>
        <ul className="divide-y divide-brand-50">
          {zones.map((z) => (
            <li key={z.id} className="flex items-center gap-2 py-2 text-sm">
              <div className={clsx('min-w-0 flex-1', !z.is_active && 'opacity-40')}>
                <p className="truncate font-medium">{z.name}</p>
                <p className="text-xs text-brand-500">
                  {z.region} · {z.eta}
                </p>
              </div>
              <input
                defaultValue={z.fee_kes}
                inputMode="numeric"
                aria-label={`Fee for ${z.name}`}
                onBlur={(e) => {
                  const v = parseInt(e.target.value);
                  if (!isNaN(v) && v !== z.fee_kes) updateZone(z, { fee_kes: v });
                }}
                className="w-20 rounded-lg border border-brand-200 px-2 py-1.5 text-right"
              />
              <button onClick={() => updateZone(z, { is_active: !z.is_active })} className="chip px-2 py-1 text-xs">
                {z.is_active ? 'On' : 'Off'}
              </button>
              <button
                onClick={async () => {
                  if (!confirm(`Delete ${z.name}?`)) return;
                  await supabase.from('delivery_zones').delete().eq('id', z.id);
                  loadZones();
                  reload();
                }}
                className="p-1 text-brand-400 hover:text-red-600"
                aria-label={`Delete ${z.name}`}
              >
                <TrashIcon className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
        <div className="mt-4 grid grid-cols-2 gap-2 border-t border-brand-100 pt-4">
          <Field label="New zone" value={newZone.name} onChange={(e) => setNewZone({ ...newZone, name: e.target.value })} placeholder="e.g. Ngong / Kiserian" />
          <Field label="Region" value={newZone.region} onChange={(e) => setNewZone({ ...newZone, region: e.target.value })} />
          <Field label="Fee (KES)" inputMode="numeric" value={newZone.fee_kes} onChange={(e) => setNewZone({ ...newZone, fee_kes: e.target.value.replace(/\D/g, '') })} />
          <Field label="ETA" value={newZone.eta} onChange={(e) => setNewZone({ ...newZone, eta: e.target.value })} />
        </div>
        <Button variant="secondary" className="mt-3 w-full" onClick={addZone}>
          Add zone{newZone.fee_kes ? ` · ${kes(parseInt(newZone.fee_kes))}` : ''}
        </Button>
      </section>
    </div>
  );
}
