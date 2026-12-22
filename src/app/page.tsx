'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { fetchBundles, fetchProducts } from '@/lib/catalog';
import type { Bundle, ProductWithVariants } from '@/lib/types';
import { imageUrl, prettyPhone } from '@/lib/format';
import { ProductCard, ProductGridSkeleton } from '@/components/ProductCard';
import { useStore } from '@/providers/StoreProvider';
import { ClockIcon, MapPinIcon, StoreIcon, TruckIcon, HangerIcon, WhatsAppIcon } from '@/components/icons';
import { withBase } from '@/lib/basePath';


const TILES = [
  { href: '/shop/?category=women', label: 'Women', img: 'https://images.unsplash.com/photo-1483985988355-763728e1935b?w=600' },
  { href: '/shop/?category=men', label: 'Men', img: 'https://images.unsplash.com/photo-1490578474895-699cd4e2cf59?w=600' },
  { href: '/shop/?category=shoes', label: 'Shoes', img: 'https://images.unsplash.com/photo-1460353581641-37baddab0fa2?w=600' },
  { href: '/shop/?category=accessories', label: 'Accessories', img: 'https://images.unsplash.com/photo-1611923134239-b9be5816e23c?w=600' },
];

export default function HomePage() {
  const { settings } = useStore();
  const [featured, setFeatured] = useState<ProductWithVariants[] | null>(null);
  const [latest, setLatest] = useState<ProductWithVariants[] | null>(null);
  const [bundles, setBundles] = useState<Bundle[]>([]);

  useEffect(() => {
    fetchProducts({ featured: true, limit: 8 }).then(setFeatured).catch(() => setFeatured([]));
    fetchProducts({ sort: 'new', limit: 8 }).then(setLatest).catch(() => setLatest([]));
    fetchBundles().then(setBundles);
  }, []);

  return (
    <div className="mx-auto max-w-6xl">
      {/* Hero */}
      <section className="relative mx-4 mt-4 overflow-hidden rounded-3xl bg-brand-900 text-white md:mt-6">
        <img
          src={imageUrl('https://images.unsplash.com/photo-1441986300917-64674bd600d8?w=1600', 1400)}
          alt=""
          className="absolute inset-0 h-full w-full object-cover opacity-50"
        />
        <div className="relative px-6 py-14 md:px-12 md:py-24">
          <p className="text-xs font-semibold uppercase tracking-[0.25em] text-white/70">New season · Bungoma</p>
          <h1 className="mt-3 max-w-md font-display text-4xl font-semibold leading-tight md:text-5xl">Dress the city. Pay with M-Pesa.</h1>
          <p className="mt-3 max-w-sm text-sm text-white/80">Doorstep delivery across Kenya, or reserve online and try it on at our shop in Supreme Centre, Bungoma.</p>
          <div className="mt-6 flex gap-3">
            <Link href="/shop/" className="rounded-xl bg-white px-5 py-3 text-sm font-semibold text-brand-900">
              Shop now
            </Link>
            <Link href="/looks/" className="rounded-xl border border-white/40 px-5 py-3 text-sm font-semibold">
              Shop the Look
            </Link>
          </div>
        </div>
      </section>

      {/* Value props */}
      <section className="no-scrollbar mt-4 flex gap-3 overflow-x-auto px-4 text-xs md:justify-center">
        {[
          { Icon: TruckIcon, t: 'Delivery countrywide' },
          { Icon: StoreIcon, t: 'Free in-store pickup' },
          { Icon: HangerIcon, t: 'Reserve & try on' },
        ].map(({ Icon, t }) => (
          <span key={t} className="flex shrink-0 items-center gap-2 rounded-full bg-brand-50 px-3 py-2 text-brand-700">
            <Icon className="h-4 w-4" /> {t}
          </span>
        ))}
      </section>

      {/* Category tiles */}
      <section className="mt-8 grid grid-cols-2 gap-3 px-4 md:grid-cols-4">
        {TILES.map((t) => (
          <Link key={t.href} href={t.href} className="group relative aspect-[4/5] overflow-hidden rounded-2xl bg-brand-100">
            <img src={imageUrl(t.img, 400)} alt="" loading="lazy" className="h-full w-full object-cover transition duration-500 group-hover:scale-105" />
            <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/60 to-transparent p-3 text-base font-semibold text-white">
              {t.label}
            </span>
          </Link>
        ))}
      </section>

      <section className="mt-10 px-4">
        <div className="mb-4 flex items-end justify-between">
          <h2 className="section-title">Featured</h2>
          <Link href="/shop/" className="text-sm text-brand-500 underline-offset-4 hover:underline">
            View all
          </Link>
        </div>
        {featured ? (
          <div className="grid grid-cols-2 gap-x-3 gap-y-6 md:grid-cols-4">
            {featured.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        ) : (
          <ProductGridSkeleton count={4} />
        )}
      </section>

      {bundles.length > 0 && (
        <section className="mt-12 px-4">
          <h2 className="section-title mb-4">Shop the Look</h2>
          <div className="no-scrollbar -mx-4 flex snap-x gap-3 overflow-x-auto px-4">
            {bundles.map((b) => (
              <Link key={b.id} href={`/look/?id=${b.id}`} className="relative w-72 shrink-0 snap-start overflow-hidden rounded-2xl bg-brand-100 md:w-80">
                <img src={imageUrl(b.cover_image, 640)} alt="" loading="lazy" className="aspect-[4/5] w-full object-cover" />
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent p-4 text-white">
                  {b.discount_percentage > 0 && (
                    <span className="mb-1 inline-block rounded-full bg-accent-500 px-2 py-0.5 text-[11px] font-semibold">
                      Save {Number(b.discount_percentage)}% on the full outfit
                    </span>
                  )}
                  <p className="text-lg font-semibold">{b.title}</p>
                  <p className="text-xs text-white/80">{b.product_ids.length} pieces</p>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      <section className="mt-12 px-4">
        <h2 className="section-title mb-4">Just in</h2>
        {latest ? (
          <div className="grid grid-cols-2 gap-x-3 gap-y-6 md:grid-cols-4">
            {latest.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        ) : (
          <ProductGridSkeleton count={4} />
        )}
      </section>

      {settings && (
        <section className="mx-4 mt-12 grid gap-4 rounded-3xl bg-brand-50 p-6 md:grid-cols-2">
          <div>
            <h2 className="section-title">Visit the shop</h2>
            <p className="mt-2 flex items-start gap-2 text-sm text-brand-700">
              <MapPinIcon className="mt-0.5 h-4 w-4 shrink-0" /> {settings.address}
            </p>
            <p className="mt-1 flex items-start gap-2 text-sm text-brand-700">
              <ClockIcon className="mt-0.5 h-4 w-4 shrink-0" /> {settings.opening_hours}
            </p>
            {settings.whatsapp_number && (
              <p className="mt-1 flex items-start gap-2 text-sm text-brand-700">
                <WhatsAppIcon className="mt-0.5 h-4 w-4 shrink-0" />
                <a href={`https://wa.me/${settings.whatsapp_number}`} target="_blank" rel="noreferrer" className="underline">
                  {prettyPhone(settings.whatsapp_number)}
                </a>
              </p>
            )}
            {settings.google_maps_url && (
              <a
                href={settings.google_maps_url}
                target="_blank"
                rel="noreferrer"
                className="mt-4 inline-flex items-center gap-2 rounded-xl bg-brand-900 px-4 py-2.5 text-sm font-semibold text-white"
              >
                <MapPinIcon className="h-4 w-4" /> Get directions on Google Maps
              </a>
            )}
          </div>
          <div className="space-y-4">
            <img src={withBase('/logo.png')} alt="Wamaiko VVIP Wholesalers" className="h-28 w-auto md:h-36" />
            <p className="text-sm text-brand-600">
            Choose <b>In-Store Pickup</b> at checkout to skip delivery fees, or <b>Reserve &amp; Try On</b> to hold items for{' '}
            {settings.reservation_hours} hours and pay the balance after trying them on.
            </p>
          </div>
        </section>
      )}
    </div>
  );
}
