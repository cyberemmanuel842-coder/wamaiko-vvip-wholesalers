'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { fetchBundles } from '@/lib/catalog';
import type { Bundle } from '@/lib/types';
import { imageUrl } from '@/lib/format';
import { EmptyState, PageLoader } from '@/components/ui';
import { LayersIcon } from '@/components/icons';

export default function LooksPage() {
  const [bundles, setBundles] = useState<Bundle[] | null>(null);
  useEffect(() => {
    fetchBundles().then(setBundles);
  }, []);
  if (!bundles) return <PageLoader />;
  return (
    <div className="mx-auto max-w-6xl px-4 pt-6">
      <h1 className="section-title">Shop the Look</h1>
      <p className="mt-1 text-sm text-brand-500">Complete outfits, styled for you — with a discount when you buy the full look.</p>
      {bundles.length === 0 ? (
        <EmptyState icon={<LayersIcon className="h-6 w-6" />} title="New looks coming soon" />
      ) : (
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {bundles.map((b) => (
            <Link key={b.id} href={`/look/?id=${b.id}`} className="group relative overflow-hidden rounded-3xl bg-brand-100">
              <img src={imageUrl(b.cover_image, 700)} alt="" loading="lazy" className="aspect-[4/5] w-full object-cover transition duration-500 group-hover:scale-105" />
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent p-5 text-white">
                {b.discount_percentage > 0 && (
                  <span className="mb-1 inline-block rounded-full bg-accent-500 px-2 py-0.5 text-[11px] font-semibold">Save {Number(b.discount_percentage)}%</span>
                )}
                <p className="text-xl font-semibold">{b.title}</p>
                <p className="line-clamp-2 text-sm text-white/80">{b.description}</p>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
