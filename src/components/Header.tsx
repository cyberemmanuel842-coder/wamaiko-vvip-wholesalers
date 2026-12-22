'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState } from 'react';
import clsx from 'clsx';
import { useCart } from '@/providers/CartProvider';
import { useAuth } from '@/providers/AuthProvider';
import { useStore } from '@/providers/StoreProvider';
import { BagIcon, SearchIcon, UserIcon } from './icons';
import { withBase } from '@/lib/basePath';

const NAV = [
  { href: '/shop/?category=women', label: 'Women' },
  { href: '/shop/?category=men', label: 'Men' },
  { href: '/shop/?category=shoes', label: 'Shoes' },
  { href: '/shop/?category=accessories', label: 'Accessories' },
  { href: '/looks/', label: 'Shop the Look' },
];

export function Header() {
  const { count } = useCart();
  const { isAdmin } = useAuth();
  const { settings } = useStore();
  const router = useRouter();
  const pathname = usePathname();
  const [q, setQ] = useState('');

  return (
    <header className="sticky top-0 z-40 border-b border-brand-100 bg-white/90 pt-[env(safe-area-inset-top)] backdrop-blur">
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-4 px-4">
        <Link href="/" className="flex min-w-0 items-center gap-2" aria-label={settings?.store_name ?? 'Wamaiko VVIP Wholesalers'}>
          <img src={withBase('/logo-mark.png')} alt="" className="h-9 w-auto shrink-0" />
          <span className="min-w-0 leading-none">
            <span className="block truncate text-base font-extrabold tracking-[0.08em] text-brand-800 md:text-lg">WAMAIKO</span>
            <span className="text-vvip block truncate text-[10px] font-bold tracking-[0.2em] md:text-[11px]">VVIP WHOLESALERS</span>
          </span>
        </Link>
        <nav className="hidden shrink-0 items-center gap-5 text-sm text-brand-600 lg:flex">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} className="hover:text-brand-900">
              {n.label}
            </Link>
          ))}
        </nav>
        <form
          className="ml-auto hidden flex-1 md:flex md:max-w-xs"
          onSubmit={(e) => {
            e.preventDefault();
            router.push(`/shop/?q=${encodeURIComponent(q)}`);
          }}
        >
          <label className="relative w-full">
            <span className="sr-only">Search</span>
            <SearchIcon className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-brand-400" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search dresses, sneakers…"
              className="w-full rounded-full border border-brand-200 bg-brand-50 py-2 pl-9 pr-3 text-sm outline-none focus:border-brand-400"
            />
          </label>
        </form>
        <div className="ml-auto flex shrink-0 items-center gap-1 md:ml-0">
          {isAdmin && (
            <Link
              href="/admin/"
              className={clsx(
                'rounded-full px-3 py-1.5 text-xs font-semibold',
                pathname.startsWith('/admin') ? 'bg-brand-900 text-white' : 'bg-accent-50 text-accent-600',
              )}
            >
              Admin
            </Link>
          )}
          <Link href="/shop/" className="p-2 md:hidden" aria-label="Search">
            <SearchIcon className="h-5 w-5" />
          </Link>
          <Link href="/account/" className="hidden p-2 md:block" aria-label="Account">
            <UserIcon className="h-5 w-5" />
          </Link>
          <Link href="/cart/" className="relative p-2" aria-label={`Cart, ${count} items`}>
            <BagIcon className="h-5 w-5" />
            {count > 0 && (
              <span className="absolute right-0.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-accent-500 px-1 text-[10px] font-bold text-white">
                {count}
              </span>
            )}
          </Link>
        </div>
      </div>
    </header>
  );
}
