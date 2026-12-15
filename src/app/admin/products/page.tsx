'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import clsx from 'clsx';
import { supabase } from '@/lib/supabase';
import { PRODUCT_SELECT } from '@/lib/catalog';
import { CATEGORIES, type Category, type ProductWithVariants } from '@/lib/types';
import { imageUrl, kes } from '@/lib/format';
import { Button, EmptyState, PageLoader } from '@/components/ui';
import { CameraIcon, PlusIcon } from '@/components/icons';

export default function AdminProducts() {
  const [products, setProducts] = useState<ProductWithVariants[] | null>(null);
  const [cat, setCat] = useState<Category | 'all'>('all');
  const [q, setQ] = useState('');

  useEffect(() => {
    supabase
      .from('products')
      .select(PRODUCT_SELECT)
      .order('created_at', { ascending: false })
      .then(({ data }) => setProducts((data ?? []) as unknown as ProductWithVariants[]));
  }, []);

  const shown = useMemo(
    () => (products ?? []).filter((p) => (cat === 'all' || p.category === cat) && p.name.toLowerCase().includes(q.toLowerCase())),
    [products, cat, q],
  );

  if (!products) return <PageLoader />;
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="section-title">Products</h1>
        <Link href="/admin/products/edit/">
          <Button>
            <CameraIcon className="h-4 w-4" /> Add product
          </Button>
        </Link>
      </div>
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search products"
        className="w-full rounded-xl border border-brand-200 px-3 py-2.5 text-[15px]"
      />
      <div className="no-scrollbar flex gap-2 overflow-x-auto">
        {[{ value: 'all', label: 'All' }, ...CATEGORIES].map((c) => (
          <button key={c.value} onClick={() => setCat(c.value as Category | 'all')} className={clsx('chip shrink-0', cat === c.value && 'chip-active')}>
            {c.label}
          </button>
        ))}
      </div>
      {shown.length === 0 ? (
        <EmptyState title="No products" body="Snap a photo and add your first item." action={<Link href="/admin/products/edit/" className="underline">Add product</Link>} />
      ) : (
        <ul className="divide-y divide-brand-100 rounded-2xl border border-brand-100">
          {shown.map((p) => {
            const stock = p.product_variants.reduce((n, v) => n + v.stock_quantity, 0);
            return (
              <li key={p.id}>
                <Link href={`/admin/products/edit/?id=${p.id}`} className="flex items-center gap-3 p-3 hover:bg-brand-50">
                  <img src={imageUrl(p.images[0], 120)} alt="" className="h-14 w-11 rounded-lg object-cover" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">
                      {p.name} {!p.is_active && <span className="ml-1 rounded bg-brand-100 px-1.5 text-[10px] text-brand-600">HIDDEN</span>}
                    </p>
                    <p className="text-xs text-brand-500">
                      {kes(p.price_kes)} · {p.product_variants.length} variants
                    </p>
                  </div>
                  <span className={clsx('rounded-full px-2 py-0.5 text-xs font-semibold', stock === 0 ? 'bg-red-100 text-red-700' : 'bg-brand-50')}>
                    {stock} in stock
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      <Link href="/admin/products/edit/" className="fixed bottom-24 right-4 rounded-full bg-accent-500 p-4 text-white shadow-card md:hidden" aria-label="Add product">
        <PlusIcon className="h-6 w-6" />
      </Link>
    </div>
  );
}
