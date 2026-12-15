'use client';

import { useState } from 'react';
import { kes } from '@/lib/format';

export interface RevenuePoint {
  bucket: string; // YYYY-MM-DD
  revenue_kes: number;
  orders: number;
}

/**
 * Single-series revenue bar chart (one hue, so no legend). Thin bars with a
 * 2px gap and 4px rounded tops, a recessive grid, a hover/tap tooltip, and a
 * table view for screen readers and exact values.
 */
export function RevenueChart({ data, bucket }: { data: RevenuePoint[]; bucket: 'day' | 'week' | 'month' }) {
  const [hover, setHover] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const max = Math.max(1, ...data.map((d) => d.revenue_kes));
  const nice = niceMax(max);
  const ticks = [0, nice / 2, nice];
  const label = (iso: string) => {
    const d = new Date(iso + 'T00:00:00');
    return bucket === 'month'
      ? d.toLocaleDateString('en-KE', { month: 'short' })
      : d.toLocaleDateString('en-KE', { day: 'numeric', month: 'short' });
  };
  const every = Math.ceil(data.length / 7); // at most ~7 x-labels

  return (
    <div>
      <div className="mb-2 flex justify-end">
        <button onClick={() => setTable((t) => !t)} className="text-xs text-brand-500 underline">
          {table ? 'Show chart' : 'Show table'}
        </button>
      </div>
      {table ? (
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-brand-500">
              <th className="py-1 font-medium">Period</th>
              <th className="py-1 text-right font-medium">Orders</th>
              <th className="py-1 text-right font-medium">Revenue</th>
            </tr>
          </thead>
          <tbody>
            {data.map((d) => (
              <tr key={d.bucket} className="border-t border-brand-50">
                <td className="py-1">{label(d.bucket)}</td>
                <td className="py-1 text-right">{d.orders}</td>
                <td className="py-1 text-right">{kes(d.revenue_kes)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div className="relative pl-12" role="img" aria-label={`Revenue by ${bucket}`}>
          {/* grid + y-axis */}
          <div className="absolute inset-y-0 left-0 right-0 h-44">
            {ticks.map((t) => (
              <div key={t} className="absolute left-0 right-0 flex items-center" style={{ bottom: `${(t / nice) * 100}%` }}>
                <span className="w-11 pr-1 text-right text-[10px] text-brand-400">{compact(t)}</span>
                <span className="h-px flex-1 bg-brand-100" />
              </div>
            ))}
          </div>
          <div className="relative flex h-44 items-end gap-[2px]">
            {data.map((d, i) => (
              <div
                key={d.bucket}
                className="relative flex h-full flex-1 items-end"
                onMouseEnter={() => setHover(i)}
                onMouseLeave={() => setHover(null)}
                onClick={() => setHover(hover === i ? null : i)}
              >
                <div
                  className={`w-full rounded-t-[4px] transition-colors ${hover === i ? 'bg-brand-900' : 'bg-brand-700'}`}
                  style={{ height: `${(d.revenue_kes / nice) * 100}%`, minHeight: d.revenue_kes ? 2 : 0, maxWidth: 28, margin: '0 auto' }}
                />
                {hover === i && (
                  <div className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 -translate-x-1/2 whitespace-nowrap rounded-lg bg-brand-900 px-2.5 py-1.5 text-xs text-white shadow-card">
                    <p className="font-semibold">{kes(d.revenue_kes)}</p>
                    <p className="text-white/70">
                      {label(d.bucket)} · {d.orders} orders
                    </p>
                  </div>
                )}
              </div>
            ))}
          </div>
          <div className="mt-1 flex gap-[2px]">
            {data.map((d, i) => (
              <span key={d.bucket} className="flex-1 text-center text-[10px] text-brand-400">
                {i % every === 0 ? label(d.bucket) : ''}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function niceMax(v: number) {
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
}
function compact(v: number) {
  return v >= 1_000_000 ? `${(v / 1_000_000).toFixed(1)}M` : v >= 1000 ? `${Math.round(v / 1000)}k` : String(v);
}
