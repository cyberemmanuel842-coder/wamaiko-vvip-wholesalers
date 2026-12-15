import Link from 'next/link';
import type { ProductWithVariants } from '@/lib/types';
import { imageUrl } from '@/lib/format';
import { Price } from './ui';

export function ProductCard({ product }: { product: ProductWithVariants }) {
  const totalStock = product.product_variants?.reduce((n, v) => n + v.stock_quantity, 0) ?? 0;
  const sizes = Array.from(new Set(product.product_variants?.filter((v) => v.stock_quantity > 0).map((v) => v.size)));
  const onSale = product.compare_at_price_kes && product.compare_at_price_kes > product.price_kes;
  return (
    <Link href={`/product/?id=${product.id}`} className="group block animate-fade-in">
      <div className="relative aspect-[3/4] overflow-hidden rounded-2xl bg-brand-50">
        <img
          src={imageUrl(product.images[0], 500)}
          alt={product.name}
          loading="lazy"
          decoding="async"
          className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
        />
        {onSale && (
          <span className="absolute left-2 top-2 rounded-full bg-accent-500 px-2 py-0.5 text-[11px] font-semibold text-white">
            Sale
          </span>
        )}
        {totalStock === 0 && (
          <span className="absolute inset-x-2 bottom-2 rounded-lg bg-white/90 py-1 text-center text-xs font-medium text-brand-700">
            Sold out · get notified
          </span>
        )}
      </div>
      <div className="mt-2 space-y-0.5 px-0.5">
        <h3 className="line-clamp-1 text-sm text-brand-800">{product.name}</h3>
        <Price value={product.price_kes} compareAt={product.compare_at_price_kes} className="text-sm" />
        {sizes.length > 0 && <p className="text-[11px] text-brand-400">{sizes.join(' · ')}</p>}
      </div>
    </Link>
  );
}

export function ProductGridSkeleton({ count = 8 }: { count?: number }) {
  return (
    <div className="grid grid-cols-2 gap-x-3 gap-y-6 md:grid-cols-4">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i}>
          <div className="aspect-[3/4] animate-pulse rounded-2xl bg-brand-100" />
          <div className="mt-2 h-3 w-3/4 animate-pulse rounded bg-brand-100" />
          <div className="mt-1.5 h-3 w-1/3 animate-pulse rounded bg-brand-100" />
        </div>
      ))}
    </div>
  );
}
