'use client';

import Link from 'next/link';
import { withBase } from '@/lib/basePath';
import { Suspense, useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { fetchBundles, fetchProduct } from '@/lib/catalog';
import { supabase } from '@/lib/supabase';
import type { Bundle, ProductWithVariants, Variant } from '@/lib/types';
import { imageUrl } from '@/lib/format';
import { friendlyError } from '@/lib/errors';
import { useCart } from '@/providers/CartProvider';
import { useToast } from '@/providers/ToastProvider';
import { Button, EmptyState, PageLoader, Price, Sheet } from '@/components/ui';
import { VariantPicker } from '@/components/VariantPicker';
import { RestockAlert } from '@/components/RestockAlert';
import { SizeGuide } from '@/components/SizeGuide';
import { ChevronLeft, HangerIcon, LayersIcon, StoreIcon } from '@/components/icons';

function ProductInner() {
  const id = useSearchParams().get('id') ?? '';
  const router = useRouter();
  const { add } = useCart();
  const toast = useToast();

  const [product, setProduct] = useState<ProductWithVariants | null | undefined>(undefined);
  const [bundles, setBundles] = useState<Bundle[]>([]);
  const [color, setColor] = useState<string | null>(null);
  const [size, setSize] = useState<string | null>(null);
  const [imgIndex, setImgIndex] = useState(0);
  const [guide, setGuide] = useState(false);
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    if (!id) return setProduct(null);
    fetchProduct(id).then((p) => {
      setProduct(p);
      if (p) {
        // Default to the first colour that has stock.
        const first = p.product_variants.find((v) => v.stock_quantity > 0) ?? p.product_variants[0];
        setColor(first?.color ?? null);
        // One-size items (belts, bags…) need no size choice.
        const sizes = new Set(p.product_variants.map((v) => v.size));
        if (sizes.size === 1) setSize(first?.size ?? null);
      }
    });
    fetchBundles(id).then(setBundles);
  }, [id]);

  // Live stock: reflect walk-in sales / restocks instantly.
  useEffect(() => {
    if (!id) return;
    const channel = supabase
      .channel(`variants-${id}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'product_variants', filter: `product_id=eq.${id}` }, (payload) => {
        const v = payload.new as Variant;
        setProduct((p) => (p ? { ...p, product_variants: p.product_variants.map((x) => (x.id === v.id ? { ...x, ...v } : x)) } : p));
      })
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [id]);

  const variant = useMemo(
    () => product?.product_variants.find((v) => v.color === color && v.size === size) ?? null,
    [product, color, size],
  );

  if (product === undefined) return <PageLoader />;
  if (!product || !product.is_active) {
    return <EmptyState title="Product not found" body="It may have sold out or been removed." action={<Link href="/shop/" className="underline">Back to shop</Link>} />;
  }

  const images = product.images.length ? product.images : [withBase('/placeholder.svg')];
  const soldOut = variant && variant.stock_quantity === 0;

  async function addToCart() {
    if (!variant) return toast('Please choose a size', 'error');
    setAdding(true);
    try {
      await add(variant.id, 1);
      toast(`Added ${product!.name} (${variant.size}) to cart`, 'success');
    } catch (e) {
      toast(friendlyError(e), 'error');
    } finally {
      setAdding(false);
    }
  }

  return (
    <div className="mx-auto max-w-6xl md:grid md:grid-cols-2 md:gap-10 md:px-4 md:pt-6">
      {/* Gallery: swipeable on mobile, thumbnails on desktop */}
      <div className="relative">
        <button onClick={() => router.back()} className="absolute left-3 top-3 z-10 rounded-full bg-white/90 p-2 shadow md:hidden" aria-label="Back">
          <ChevronLeft className="h-5 w-5" />
        </button>
        <div
          className="no-scrollbar flex snap-x snap-mandatory overflow-x-auto md:rounded-3xl"
          onScroll={(e) => {
            const el = e.currentTarget;
            setImgIndex(Math.round(el.scrollLeft / el.clientWidth));
          }}
        >
          {images.map((src, i) => (
            <img
              key={src + i}
              src={imageUrl(src, 1000)}
              alt={`${product.name} — view ${i + 1}`}
              className="aspect-[3/4] w-full shrink-0 snap-center object-cover"
              loading={i === 0 ? 'eager' : 'lazy'}
            />
          ))}
        </div>
        {images.length > 1 && (
          <div className="absolute bottom-3 left-0 right-0 flex justify-center gap-1.5">
            {images.map((_, i) => (
              <span key={i} className={`h-1.5 rounded-full transition-all ${i === imgIndex ? 'w-5 bg-white' : 'w-1.5 bg-white/60'}`} />
            ))}
          </div>
        )}
      </div>

      <div className="px-4 pt-5 md:px-0 md:pt-0">
        <p className="text-xs uppercase tracking-widest text-brand-400">{product.category}</p>
        <h1 className="mt-1 font-display text-2xl font-semibold md:text-3xl">{product.name}</h1>
        <Price value={product.price_kes} compareAt={product.compare_at_price_kes} className="mt-2 text-lg" />

        {product.model_fit_note && (
          <p className="mt-4 flex items-center gap-2 rounded-xl bg-brand-50 px-3 py-2.5 text-sm text-brand-700">
            <HangerIcon className="h-4 w-4 shrink-0" /> {product.model_fit_note}
          </p>
        )}

        <div className="mt-5">
          <VariantPicker
            variants={product.product_variants}
            color={color}
            size={size}
            onColor={(c) => {
              setColor(c);
              const sizes = new Set(product.product_variants.filter((v) => v.color === c).map((v) => v.size));
              setSize(sizes.size === 1 ? Array.from(sizes)[0] : null);
            }}
            onSize={setSize}
          />
          <button onClick={() => setGuide(true)} className="mt-3 text-sm text-brand-600 underline underline-offset-4">
            Size guide
          </button>
        </div>

        <div className="mt-5">
          {soldOut ? (
            <RestockAlert variantId={variant!.id} label={`${variant!.size} / ${variant!.color}`} />
          ) : (
            <Button className="w-full py-4 text-base" onClick={addToCart} loading={adding} disabled={!size}>
              {size ? 'Add to cart' : 'Select a size'}
            </Button>
          )}
          <p className="mt-3 flex items-center gap-2 text-xs text-brand-500">
            <StoreIcon className="h-4 w-4" /> Free in-store pickup · Reserve &amp; try on at Supreme Centre, Bungoma
          </p>
        </div>

        <div className="mt-8 space-y-5 border-t border-brand-100 pt-6 text-sm leading-relaxed text-brand-700">
          {product.description && <p className="whitespace-pre-line">{product.description}</p>}
          {product.fabric_details && (
            <div>
              <h2 className="mb-1 font-semibold text-brand-900">Fabric &amp; care</h2>
              <p className="whitespace-pre-line">{product.fabric_details}</p>
            </div>
          )}
        </div>

        {bundles.length > 0 && (
          <div className="mt-8 border-t border-brand-100 pt-6">
            <h2 className="mb-3 flex items-center gap-2 font-semibold">
              <LayersIcon className="h-5 w-5" /> Complete the look
            </h2>
            {bundles.map((b) => (
              <Link key={b.id} href={`/look/?id=${b.id}`} className="mb-3 flex items-center gap-3 rounded-2xl border border-brand-100 p-3 hover:border-brand-300">
                <img src={imageUrl(b.cover_image, 200)} alt="" className="h-16 w-16 rounded-xl object-cover" />
                <div className="flex-1">
                  <p className="text-sm font-semibold">{b.title}</p>
                  <p className="text-xs text-brand-500">
                    {b.product_ids.length} pieces{b.discount_percentage > 0 ? ` · save ${Number(b.discount_percentage)}%` : ''}
                  </p>
                </div>
                <span className="text-sm font-semibold text-accent-600">Shop →</span>
              </Link>
            ))}
          </div>
        )}
      </div>

      <Sheet open={guide} onClose={() => setGuide(false)} title="Size guide">
        {product.model_fit_note && <p className="mb-4 text-sm text-brand-700">{product.model_fit_note}</p>}
        <SizeGuide category={product.category} />
      </Sheet>
    </div>
  );
}

export default function ProductPage() {
  return (
    <Suspense fallback={<PageLoader />}>
      <ProductInner />
    </Suspense>
  );
}
