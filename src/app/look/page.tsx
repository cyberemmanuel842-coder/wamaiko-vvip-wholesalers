'use client';

import Link from 'next/link';
import { Suspense, useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { fetchBundleWithProducts } from '@/lib/catalog';
import type { Bundle, ProductWithVariants } from '@/lib/types';
import { imageUrl, kes } from '@/lib/format';
import { friendlyError } from '@/lib/errors';
import { useCart } from '@/providers/CartProvider';
import { useToast } from '@/providers/ToastProvider';
import { Button, EmptyState, PageLoader, Price } from '@/components/ui';
import { VariantPicker } from '@/components/VariantPicker';

type Choice = { color: string | null; size: string | null };

function LookInner() {
  const id = useSearchParams().get('id') ?? '';
  const router = useRouter();
  const { addMany } = useCart();
  const toast = useToast();
  const [data, setData] = useState<{ bundle: Bundle; products: ProductWithVariants[] } | null | undefined>(undefined);
  const [choices, setChoices] = useState<Record<string, Choice>>({});
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    fetchBundleWithProducts(id).then((d) => {
      setData(d);
      if (d) {
        const init: Record<string, Choice> = {};
        d.products.forEach((p) => {
          const first = p.product_variants.find((v) => v.stock_quantity > 0) ?? p.product_variants[0];
          const sizes = new Set(p.product_variants.map((v) => v.size));
          // One-size items (accessories) are pre-selected.
          init[p.id] = { color: first?.color ?? null, size: sizes.size === 1 ? first?.size ?? null : null };
        });
        setChoices(init);
      }
    });
  }, [id]);

  const resolved = useMemo(() => {
    if (!data) return [];
    return data.products.map((p) => {
      const c = choices[p.id] ?? { color: null, size: null };
      const v = p.product_variants.find((x) => x.color === c.color && x.size === c.size) ?? null;
      return { product: p, variant: v };
    });
  }, [data, choices]);

  if (data === undefined) return <PageLoader />;
  if (!data) return <EmptyState title="Look not found" action={<Link href="/looks/" className="underline">See all looks</Link>} />;

  const { bundle, products } = data;
  const total = products.reduce((s, p) => s + p.price_kes, 0);
  const discount = Math.floor((total * Number(bundle.discount_percentage)) / 100);
  const missing = resolved.filter((r) => !r.variant);
  const soldOut = resolved.filter((r) => r.variant && r.variant.stock_quantity === 0);

  async function addOutfit() {
    if (missing.length) return toast(`Choose a size for ${missing[0].product.name}`, 'error');
    if (soldOut.length) return toast(`${soldOut[0].product.name} is sold out in that size`, 'error');
    setAdding(true);
    try {
      await addMany(resolved.map((r) => ({ variantId: r.variant!.id, quantity: 1, bundleId: bundle.id })));
      toast('Full outfit added to cart', 'success');
      router.push('/cart/');
    } catch (e) {
      toast(friendlyError(e), 'error');
    } finally {
      setAdding(false);
    }
  }

  return (
    <div className="mx-auto max-w-5xl md:grid md:grid-cols-[1fr_1.1fr] md:gap-10 md:px-4 md:pt-6">
      <img src={imageUrl(bundle.cover_image, 1000)} alt={bundle.title} className="aspect-[4/5] w-full object-cover md:sticky md:top-20 md:rounded-3xl" />
      <div className="px-4 pt-5 md:px-0 md:pt-0">
        <p className="text-xs uppercase tracking-widest text-brand-400">Shop the Look</p>
        <h1 className="mt-1 font-display text-3xl font-semibold">{bundle.title}</h1>
        {bundle.description && <p className="mt-2 text-sm text-brand-600">{bundle.description}</p>}

        <ul className="mt-6 space-y-4">
          {resolved.map(({ product: p, variant }) => (
            <li key={p.id} className="flex gap-3 rounded-2xl border border-brand-100 p-3">
              <Link href={`/product/?id=${p.id}`} className="shrink-0">
                <img src={imageUrl(p.images[0], 240)} alt={p.name} className="h-28 w-20 rounded-xl object-cover" />
              </Link>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">{p.name}</p>
                <Price value={p.price_kes} className="text-sm" />
                <div className="mt-2">
                  <VariantPicker
                    compact
                    variants={p.product_variants}
                    color={choices[p.id]?.color ?? null}
                    size={choices[p.id]?.size ?? null}
                    onColor={(c) => setChoices((s) => ({ ...s, [p.id]: { color: c, size: null } }))}
                    onSize={(sz) => setChoices((s) => ({ ...s, [p.id]: { ...s[p.id], size: sz } }))}
                  />
                </div>
                {variant && variant.stock_quantity === 0 && <p className="mt-1 text-xs text-red-600">Sold out in this size</p>}
              </div>
            </li>
          ))}
        </ul>

        <div className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] mt-6 rounded-2xl bg-white/95 py-3 backdrop-blur md:static">
          <div className="mb-3 flex items-baseline justify-between text-sm">
            <span className="text-brand-500">Full outfit</span>
            <span>
              {discount > 0 && <span className="mr-2 text-brand-400 line-through">{kes(total)}</span>}
              <span className="text-lg font-semibold">{kes(total - discount)}</span>
            </span>
          </div>
          <Button className="w-full py-4 text-base" onClick={addOutfit} loading={adding}>
            Add Full Outfit to Cart{discount > 0 ? ` · Save ${kes(discount)}` : ''}
          </Button>
          <p className="mt-2 text-center text-xs text-brand-500">Bundle discount applies when every piece is in your cart.</p>
        </div>
      </div>
    </div>
  );
}

export default function LookPage() {
  return (
    <Suspense fallback={<PageLoader />}>
      <LookInner />
    </Suspense>
  );
}
