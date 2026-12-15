'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import clsx from 'clsx';
import { supabase } from '@/lib/supabase';
import { MPESA_TXN_COLUMNS, type MpesaTxn, type MpesaTxnStatus } from '@/lib/types';
import { formatDateTime, kes } from '@/lib/format';
import { PageLoader } from '@/components/ui';

const FILTERS: (MpesaTxnStatus | 'all')[] = ['all', 'success', 'initiated', 'failed', 'cancelled', 'timeout'];
const TONE: Record<MpesaTxnStatus, string> = {
  success: 'bg-mpesa-500/15 text-mpesa-700',
  initiated: 'bg-amber-100 text-amber-800',
  failed: 'bg-red-100 text-red-700',
  cancelled: 'bg-brand-100 text-brand-600',
  timeout: 'bg-brand-100 text-brand-600',
};

/** M-Pesa transaction log (every STK Push attempt and its result). */
export default function PaymentsLog() {
  const [rows, setRows] = useState<(MpesaTxn & { orders: { order_number: string; customer_name: string } })[] | null>(null);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>('all');

  useEffect(() => {
    let q = supabase
      .from('mpesa_transactions')
      .select(`${MPESA_TXN_COLUMNS}, orders(order_number, customer_name)`)
      .order('created_at', { ascending: false })
      .limit(200);
    if (filter !== 'all') q = q.eq('status', filter);
    q.then(({ data }) => setRows((data ?? []) as never));
  }, [filter]);

  const total = rows?.filter((r) => r.status === 'success').reduce((s, r) => s + r.amount_kes, 0) ?? 0;

  return (
    <div className="space-y-4">
      <h1 className="section-title">M-Pesa log</h1>
      <div className="no-scrollbar flex gap-2 overflow-x-auto">
        {FILTERS.map((f) => (
          <button key={f} onClick={() => setFilter(f)} className={clsx('chip shrink-0 text-xs capitalize', filter === f && 'chip-active')}>
            {f}
          </button>
        ))}
      </div>
      {!rows ? (
        <PageLoader />
      ) : (
        <>
          <p className="text-sm text-brand-500">
            {rows.length} attempts · {kes(total)} received (shown)
          </p>
          <div className="overflow-x-auto rounded-2xl border border-brand-100">
            <table className="w-full min-w-[560px] text-sm">
              <thead className="bg-brand-50 text-left text-brand-600">
                <tr>
                  <th className="px-3 py-2 font-medium">Time</th>
                  <th className="px-3 py-2 font-medium">Order</th>
                  <th className="px-3 py-2 font-medium">M-Pesa code</th>
                  <th className="px-3 py-2 text-right font-medium">Amount</th>
                  <th className="px-3 py-2 font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="border-t border-brand-50">
                    <td className="whitespace-nowrap px-3 py-2">{formatDateTime(r.created_at)}</td>
                    <td className="px-3 py-2">
                      <Link href={`/admin/orders/detail/?id=${r.order_id}`} className="underline">
                        {r.orders?.order_number}
                      </Link>
                      <span className="block text-xs text-brand-500">
                        {r.orders?.customer_name} · {r.purpose}
                      </span>
                    </td>
                    <td className="px-3 py-2 font-mono">{r.mpesa_receipt_number ?? '—'}</td>
                    <td className="px-3 py-2 text-right">{kes(r.amount_kes)}</td>
                    <td className="px-3 py-2">
                      <span className={clsx('rounded-full px-2 py-0.5 text-xs font-semibold', TONE[r.status])}>{r.status}</span>
                      {r.result_desc && r.status !== 'success' && <span className="block max-w-[180px] truncate text-xs text-brand-500">{r.result_desc}</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
