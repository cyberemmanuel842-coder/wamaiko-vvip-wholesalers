'use client';

import { Suspense, useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import clsx from 'clsx';
import { fetchProducts, sortSizes } from '@/lib/catalog';
import { CATEGORIES, SIZES, type Category, type ProductWithVariants } from '@/lib/types';
import { ProductCard, ProductGridSkeleton } from '@/components/ProductCard';
import { Button, EmptyState, Sheet } from '@/components/ui';
import { FilterIcon, SearchIcon } from '@/components/icons';

const PRICE_BANDS = [
  { label: 'Under 2,000', min: null, max: 2000 },
  { label: '2,000 – 4,000', min: 2000, max: 4000 },
  { label: '4,000 – 7,000', min: 4000, max: 7000 },
  { label: '7,000+', min: 7000, max: null },
];

function ShopInner() {
  const params = useSearchParams();
  const router = useRouter();

  const category = (params.get('category') as Category | null) ?? null;
  const q = params.get('q') ?? '';
  const sizes = params.get('sizes')?.split(',').filter(Boolean) ?? [];
  const colors = params.get('colors')?.split(',').filter(Boolean) ?? [];
  const min = params.get('min') ? Number(params.get('min')) : null;
  const max = params.get('max') ? Number(params.get('max')) : null;
  const inStock = params.get('instock') === '1';
  const sort = (params.get('sort') as 'new' | 'price_asc' | 'price_desc') ?? 'new';

  const [base, setBase] = useState<ProductWithVariants[] | null>(null);
  const [search, setSearch] = useState(q);
  const [sheet, setSheet] = useState(false);

  // Server-side filters
  useEffect(() => {
    setBase(null);
    fetchProducts({ category, q, minPrice: min, maxPrice: max, sort }).then(setBase).catch(() => setBase([]));
  }, [category, q, min, max, sort]);

  // Client-side variant facets
  const products = useMemo(() => {
    if (!base) return null;
    const sz = new Set(sizes);
    const cl = new Set(colors.map((c) => c.toLowerCase()));
    if (!sz.size && !cl.size && !inStock) return base;
    return base.filter((p) =>
      p.product_variants.some(
        (v) => (!sz.size || sz.has(v.size)) && (!cl.size || cl.has(v.color.toLowerCase())) && (!inStock || v.stock_quantity > 0),
      ),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base, sizes.join(), colors.join(), inStock]);

  const facets = useMemo(() => {
    const s = new Set<string>(SIZES);
    const c = new Set<string>();
    base?.forEach((p) => p.product_variants.forEach((v) => (s.add(v.size), c.add(v.color))));
    return { sizes: sortSizes(Array.from(s)), colors: Array.from(c).sort() };
  }, [base]);

  function update(patch: Record<string, string | null>) {
    const next = new URLSearchParams(params.toString());
    Object.entries(patch).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
    router.replace(`/shop/?${next.toString()}`, { scroll: false });
  }
  const toggle = (key: 'sizes' | 'colors', list: string[], value: string) =>
    update({ [key]: (list.includes(value) ? list.filter((x) => x !== value) : [...list, value]).join(',') || null });

  const activeCount = sizes.length + colors.length + (min || max ? 1 : 0) + (inStock ? 1 : 0);

  const filters = (
    <div className="space-y-6">
      <div>
        <h3 className="mb-2 text-sm font-semibold">Size</h3>
        <div className="flex flex-wrap gap-2">
          {facets.sizes.map((s) => (
            <button key={s} onClick={() => toggle('sizes', sizes, s)} className={clsx('chip min-w-11 justify-center', sizes.includes(s) && 'chip-active')}>
              {s}
            </button>
          ))}
        </div>
      </div>
      {facets.colors.length > 0 && (
        <div>
          <h3 className="mb-2 text-sm font-semibold">Colour</h3>
          <div className="flex flex-wrap gap-2">
            {facets.colors.map((c) => (
              <button key={c} onClick={() => toggle('colors', colors, c)} className={clsx('chip', colors.includes(c) && 'chip-active')}>
                {c}
              </button>
            ))}
          </div>
        </div>
      )}
      <div>
        <h3 className="mb-2 text-sm font-semibold">Price (KES)</h3>
        <div className="flex flex-wrap gap-2">
          {PRICE_BANDS.map((b) => {
            const active = min === b.min && max === b.max;
            return (
              <button
                key={b.label}
                onClick={() => update(active ? { min: null, max: null } : { min: b.min ? String(b.min) : null, max: b.max ? String(b.max) : null })}
                className={clsx('chip', active && 'chip-active')}
              >
                {b.label}
              </button>
            );
          })}
        </div>
      </div>
      <label className="flex items-center justify-between rounded-xl bg-brand-50 px-3 py-3">
        <span className="text-sm font-medium">In Stock Now</span>
        <input type="checkbox" checked={inStock} onChange={(e) => update({ instock: e.target.checked ? '1' : null })} className="h-5 w-5 accent-brand-900" />
      </label>
      {activeCount > 0 && (
        <button onClick={() => update({ sizes: null, colors: null, min: null, max: null, instock: null })} className="text-sm text-brand-500 underline">
          Clear filters
        </button>
      )}
    </div>
  );

  return (
    <div className="mx-auto max-w-6xl px-4 pt-4">
      <form
        className="relative md:hidden"
        onSubmit={(e) => {
          e.preventDefault();
          update({ q: search || null });
        }}
      >
        <SearchIcon className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-brand-400" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          type="search"
          placeholder="Search products"
          className="w-full rounded-xl border border-brand-200 bg-brand-50 py-2.5 pl-9 pr-3 text-[15px] outline-none"
        />
      </form>

      <div className="no-scrollbar -mx-4 mt-3 flex gap-2 overflow-x-auto px-4">
        <button onClick={() => update({ category: null })} className={clsx('chip shrink-0', !category && 'chip-active')}>
          All
        </button>
        {CATEGORIES.map((c) => (
          <button key={c.value} onClick={() => update({ category: c.value })} className={clsx('chip shrink-0', category === c.value && 'chip-active')}>
            {c.label}
          </button>
        ))}
      </div>

      <div className="mt-4 flex items-center justify-between">
        <p className="text-sm text-brand-500">
          {q && <>Results for “{q}” · </>}
          {products ? `${products.length} items` : 'Loading…'}
        </p>
        <div className="flex items-center gap-2">
          <select
            value={sort}
            onChange={(e) => update({ sort: e.target.value === 'new' ? null : e.target.value })}
            className="rounded-lg border border-brand-200 bg-white px-2 py-1.5 text-sm"
            aria-label="Sort"
          >
            <option value="new">Newest</option>
            <option value="price_asc">Price: low to high</option>
            <option value="price_desc">Price: high to low</option>
          </select>
          <button onClick={() => setSheet(true)} className="chip md:hidden">
            <FilterIcon className="mr-1 h-4 w-4" /> Filter{activeCount ? ` (${activeCount})` : ''}
          </button>
        </div>
      </div>

      <div className="mt-4 md:grid md:grid-cols-[220px_1fr] md:gap-8">
        <aside className="hidden md:block">{filters}</aside>
        <div>
          {!products ? (
            <ProductGridSkeleton />
          ) : products.length === 0 ? (
            <EmptyState title="Nothing matches yet" body="Try removing a filter or searching for something else." />
          ) : (
            <div className="grid grid-cols-2 gap-x-3 gap-y-6 lg:grid-cols-3">
              {products.map((p) => (
                <ProductCard key={p.id} product={p} />
              ))}
            </div>
          )}
        </div>
      </div>

      <Sheet open={sheet} onClose={() => setSheet(false)} title="Filter">
        {filters}
        <Button className="mt-6 w-full" onClick={() => setSheet(false)}>
          Show {products?.length ?? ''} items
        </Button>
      </Sheet>
    </div>
  );
}

export default function ShopPage() {
  return (
    <Suspense fallback={<div className="mx-auto max-w-6xl px-4 pt-16"><ProductGridSkeleton /></div>}>
      <ShopInner />
    </Suspense>
  );
}
