'use client';

import Link from 'next/link';
import { useCart } from '@/providers/CartProvider';
import { useQuote } from '@/lib/quote';
import { imageUrl, kes } from '@/lib/format';
import { Button, EmptyState, PageLoader } from '@/components/ui';
import { BagIcon, MinusIcon, PlusIcon, TrashIcon } from '@/components/icons';

export default function CartPage() {
  const { lines, loading, setQuantity, remove, subtotal } = useCart();
  const quote = useQuote(lines, 'pickup', null);

  if (loading && !lines.length) return <PageLoader />;
  if (!lines.length) {
    return (
      <EmptyState
        icon={<BagIcon className="h-6 w-6" />}
        title="Your cart is empty"
        body="Find something you love — your cart syncs between the app and the website."
        action={<Link href="/shop/" className="rounded-xl bg-brand-900 px-5 py-3 text-sm font-semibold text-white">Start shopping</Link>}
      />
    );
  }

  const problems = lines.filter((l) => (l.variant?.stock_quantity ?? 0) < l.quantity);

  return (
    <div className="mx-auto max-w-4xl px-4 pt-6 md:grid md:grid-cols-[1fr_320px] md:gap-8">
      <div>
        <h1 className="section-title mb-4">Cart</h1>
        <ul className="divide-y divide-brand-100">
          {lines.map((l) => {
            const v = l.variant!;
            const short = v.stock_quantity < l.quantity;
            return (
              <li key={l.variant_id} className="flex gap-3 py-4">
                <Link href={`/product/?id=${v.product.id}`}>
                  <img src={imageUrl(v.product.images[0], 240)} alt="" className="h-28 w-20 rounded-xl object-cover" />
                </Link>
                <div className="flex min-w-0 flex-1 flex-col">
                  <p className="truncate text-sm font-semibold">{v.product.name}</p>
                  <p className="text-xs text-brand-500">
                    {v.size} · {v.color}
                    {l.bundle_id && <span className="ml-2 rounded bg-accent-50 px-1.5 py-0.5 text-[10px] font-semibold text-accent-600">OUTFIT</span>}
                  </p>
                  {short && (
                    <p className="mt-1 text-xs text-red-600">{v.stock_quantity === 0 ? 'Sold out — remove to continue' : `Only ${v.stock_quantity} left`}</p>
                  )}
                  <div className="mt-auto flex items-center justify-between pt-2">
                    <div className="flex items-center rounded-xl border border-brand-200">
                      <button className="p-2" aria-label="Decrease" onClick={() => setQuantity(l.variant_id, l.quantity - 1)}>
                        <MinusIcon className="h-4 w-4" />
                      </button>
                      <span className="w-6 text-center text-sm font-medium">{l.quantity}</span>
                      <button
                        className="p-2 disabled:opacity-30"
                        aria-label="Increase"
                        disabled={l.quantity >= v.stock_quantity}
                        onClick={() => setQuantity(l.variant_id, l.quantity + 1)}
                      >
                        <PlusIcon className="h-4 w-4" />
                      </button>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold">{kes(v.product.price_kes * l.quantity)}</span>
                      <button onClick={() => remove(l.variant_id)} className="p-1 text-brand-400 hover:text-red-600" aria-label="Remove">
                        <TrashIcon className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      </div>

      <aside className="mt-4 md:mt-14">
        <div className="card space-y-2 text-sm">
          <div className="flex justify-between">
            <span className="text-brand-500">Subtotal</span>
            <span>{kes(quote?.subtotal_kes ?? subtotal)}</span>
          </div>
          {!!quote?.discount_kes && (
            <div className="flex justify-between text-mpesa-700">
              <span>Outfit discount</span>
              <span>−{kes(quote.discount_kes)}</span>
            </div>
          )}
          <div className="flex justify-between text-brand-500">
            <span>Delivery</span>
            <span>Calculated at checkout</span>
          </div>
          <div className="flex justify-between border-t border-brand-100 pt-2 text-base font-semibold">
            <span>Total</span>
            <span>{kes((quote?.subtotal_kes ?? subtotal) - (quote?.discount_kes ?? 0))}</span>
          </div>
          <Link href="/checkout/" aria-disabled={problems.length > 0} className={problems.length ? 'pointer-events-none' : ''}>
            <Button className="mt-3 w-full py-4 text-base" disabled={problems.length > 0}>
              Checkout
            </Button>
          </Link>
          <p className="text-center text-xs text-brand-500">Pay securely with M-Pesa</p>
        </div>
      </aside>
    </div>
  );
}
