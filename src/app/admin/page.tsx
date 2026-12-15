'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import clsx from 'clsx';
import { supabase } from '@/lib/supabase';
import { imageUrl, kes } from '@/lib/format';
import { RevenueChart, type RevenuePoint } from '@/components/admin/RevenueChart';
import { PageLoader } from '@/components/ui';

type Range = 'day' | 'week' | 'month';
const RANGES: { value: Range; label: string; days: number; bucket: Range }[] = [
  { value: 'day', label: 'Last 14 days', days: 14, bucket: 'day' },
  { value: 'week', label: 'Last 12 weeks', days: 84, bucket: 'week' },
  { value: 'month', label: 'Last 12 months', days: 365, bucket: 'month' },
];

interface Kpis {
  revenue_kes: number;
  paid_orders: number;
  units_sold: number;
  needs_delivery: number;
  awaiting_pickup: number;
  active_reservations: number;
  stock_issues: number;
  low_stock_variants: number;
  failed_payments: number;
}

function startOfTodayEAT() {
  const now = new Date();
  const eat = new Date(now.getTime() + 3 * 3600_000);
  eat.setUTCHours(0, 0, 0, 0);
  return new Date(eat.getTime() - 3 * 3600_000);
}

export default function AdminDashboard() {
  const [range, setRange] = useState<Range>('day');
  const [kpis, setKpis] = useState<Kpis | null>(null);
  const [today, setToday] = useState<Kpis | null>(null);
  const [series, setSeries] = useState<RevenuePoint[]>([]);
  const [best, setBest] = useState<{ product_id: string; name: string; image_url: string; units: number; revenue_kes: number }[]>([]);
  const [low, setLow] = useState<{ variant_id: string; product_id: string; product_name: string; size: string; color: string; stock_quantity: number; pending_alerts: number }[]>([]);

  const load = useCallback(async () => {
    const r = RANGES.find((x) => x.value === range)!;
    const to = new Date();
    const from = new Date(startOfTodayEAT().getTime() - (r.days - 1) * 86400_000);
    const [k, t, s, b, l] = await Promise.all([
      supabase.rpc('admin_kpis', { p_from: from.toISOString(), p_to: to.toISOString() }),
      supabase.rpc('admin_kpis', { p_from: startOfTodayEAT().toISOString(), p_to: to.toISOString() }),
      supabase.rpc('admin_revenue_series', { p_from: from.toISOString(), p_to: to.toISOString(), p_bucket: r.bucket }),
      supabase.rpc('admin_best_sellers', { p_from: from.toISOString(), p_to: to.toISOString(), p_limit: 5 }),
      supabase.rpc('admin_low_stock'),
    ]);
    setKpis(k.data as Kpis);
    setToday(t.data as Kpis);
    setSeries((s.data ?? []) as RevenuePoint[]);
    setBest(b.data ?? []);
    setLow((l.data ?? []).slice(0, 8));
  }, [range]);

  useEffect(() => {
    load();
    // Refresh when orders change (new sale, payment, pickup)
    const ch = supabase
      .channel('admin-dashboard')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, () => load())
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [load]);

  if (!kpis || !today) return <PageLoader />;
  const r = RANGES.find((x) => x.value === range)!;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="section-title">Dashboard</h1>
        <div className="flex rounded-xl bg-brand-50 p-1 text-xs">
          {RANGES.map((x) => (
            <button key={x.value} onClick={() => setRange(x.value)} className={clsx('rounded-lg px-3 py-1.5 font-medium', range === x.value && 'bg-white shadow')}>
              {x.value === 'day' ? 'Daily' : x.value === 'week' ? 'Weekly' : 'Monthly'}
            </button>
          ))}
        </div>
      </div>

      {/* Action queue */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Queue href="/admin/orders/?tab=delivery" label="Needs delivery" value={kpis.needs_delivery} />
        <Queue href="/admin/orders/?tab=pickup" label="Awaiting pickup" value={kpis.awaiting_pickup} />
        <Queue href="/admin/orders/?tab=reserve_try_on" label="Reserved to try on" value={kpis.active_reservations} />
        <Queue href="/admin/inventory/?low=1" label="Low-stock sizes" value={kpis.low_stock_variants} warn={kpis.low_stock_variants > 0} />
      </div>
      {kpis.stock_issues > 0 && (
        <Link href="/admin/orders/?tab=issues" className="block rounded-2xl bg-amber-50 p-3 text-sm text-amber-800">
          ⚠ {kpis.stock_issues} paid order(s) have items that ran out of stock — contact the customer to swap or refund.
        </Link>
      )}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Revenue today" value={kes(today.revenue_kes)} />
        <Stat label={`Revenue · ${r.label.toLowerCase()}`} value={kes(kpis.revenue_kes)} />
        <Stat label="Paid orders" value={String(kpis.paid_orders)} sub={kpis.paid_orders ? `Avg ${kes(Math.round(kpis.revenue_kes / kpis.paid_orders))}` : undefined} />
        <Stat label="Units sold" value={String(kpis.units_sold)} sub={kpis.failed_payments ? `${kpis.failed_payments} failed M-Pesa attempts` : undefined} />
      </div>

      <section className="card">
        <h2 className="mb-2 font-semibold">Revenue (KES) · {r.label}</h2>
        <RevenueChart data={series} bucket={r.bucket} />
      </section>

      <div className="grid gap-6 md:grid-cols-2">
        <section className="card">
          <h2 className="mb-3 font-semibold">Best sellers</h2>
          {best.length === 0 ? (
            <p className="text-sm text-brand-500">No sales in this period yet.</p>
          ) : (
            <ol className="space-y-3">
              {best.map((b, i) => (
                <li key={b.product_id} className="flex items-center gap-3">
                  <span className="w-4 text-sm text-brand-400">{i + 1}</span>
                  <img src={imageUrl(b.image_url, 120)} alt="" className="h-10 w-10 rounded-lg object-cover" />
                  <span className="min-w-0 flex-1 truncate text-sm">{b.name}</span>
                  <span className="text-right text-xs">
                    <b className="block text-sm">{b.units} sold</b>
                    <span className="text-brand-500">{kes(b.revenue_kes)}</span>
                  </span>
                </li>
              ))}
            </ol>
          )}
        </section>
        <section className="card">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-semibold">Low-stock warnings</h2>
            <Link href="/admin/inventory/?low=1" className="text-xs underline">
              Manage stock
            </Link>
          </div>
          {low.length === 0 ? (
            <p className="text-sm text-brand-500">All sizes are well stocked.</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {low.map((v) => (
                <li key={v.variant_id} className="flex items-center justify-between gap-2">
                  <span className="min-w-0 truncate">
                    {v.product_name} <span className="text-brand-400">· {v.size} / {v.color}</span>
                  </span>
                  <span className="flex shrink-0 items-center gap-2">
                    {v.pending_alerts > 0 && <span className="rounded-full bg-accent-50 px-2 text-[11px] text-accent-600">{v.pending_alerts} waiting</span>}
                    <span className={clsx('rounded-full px-2 py-0.5 text-xs font-semibold', v.stock_quantity === 0 ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-800')}>
                      {v.stock_quantity === 0 ? 'Out' : `${v.stock_quantity} left`}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="card">
      <p className="text-xs text-brand-500">{label}</p>
      <p className="mt-1 text-xl font-semibold tracking-tight">{value}</p>
      {sub && <p className="mt-0.5 text-[11px] text-brand-400">{sub}</p>}
    </div>
  );
}

function Queue({ href, label, value, warn }: { href: string; label: string; value: number; warn?: boolean }) {
  return (
    <Link href={href} className={clsx('rounded-2xl p-4 transition hover:opacity-90', warn ? 'bg-amber-50 text-amber-900' : 'bg-brand-900 text-white')}>
      <p className="text-3xl font-semibold">{value}</p>
      <p className="text-xs opacity-80">{label}</p>
    </Link>
  );
}
