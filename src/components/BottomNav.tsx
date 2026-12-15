'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import clsx from 'clsx';
import { useCart } from '@/providers/CartProvider';
import { BagIcon, GridIcon, HomeIcon, ReceiptIcon, UserIcon } from './icons';

const ITEMS = [
  { href: '/', label: 'Home', Icon: HomeIcon, match: (p: string) => p === '/' },
  { href: '/shop/', label: 'Shop', Icon: GridIcon, match: (p: string) => p.startsWith('/shop') || p.startsWith('/product') || p.startsWith('/look') },
  { href: '/cart/', label: 'Cart', Icon: BagIcon, match: (p: string) => p.startsWith('/cart') || p.startsWith('/checkout') },
  { href: '/orders/', label: 'Orders', Icon: ReceiptIcon, match: (p: string) => p.startsWith('/orders') || p.startsWith('/pay') },
  { href: '/account/', label: 'Account', Icon: UserIcon, match: (p: string) => p.startsWith('/account') },
];

/** Sticky bottom tab bar for phones and the Android app. */
export function BottomNav() {
  const pathname = usePathname();
  const { count } = useCart();
  if (pathname.startsWith('/admin')) return null;
  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-brand-100 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
      <ul className="grid grid-cols-5">
        {ITEMS.map(({ href, label, Icon, match }) => {
          const active = match(pathname);
          return (
            <li key={href}>
              <Link
                href={href}
                className={clsx(
                  'relative flex flex-col items-center gap-0.5 py-2 text-[11px] font-medium transition-colors',
                  active ? 'text-brand-900' : 'text-brand-400',
                )}
              >
                <Icon className="h-[22px] w-[22px]" strokeWidth={active ? 2.2 : 1.8} />
                {label}
                {label === 'Cart' && count > 0 && (
                  <span className="absolute right-[calc(50%-18px)] top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-accent-500 px-1 text-[10px] font-bold text-white">
                    {count}
                  </span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
