'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import clsx from 'clsx';
import { useAuth } from '@/providers/AuthProvider';
import { EmptyState, PageLoader } from '@/components/ui';
import { BoxIcon, ChartIcon, LayersIcon, QrIcon, ReceiptIcon, SettingsIcon, GridIcon } from '@/components/icons';

const NAV = [
  { href: '/admin/', label: 'Dashboard', Icon: ChartIcon, mobile: true },
  { href: '/admin/orders/', label: 'Orders', Icon: ReceiptIcon, mobile: true },
  { href: '/admin/scan/', label: 'Scan', Icon: QrIcon, mobile: true },
  { href: '/admin/products/', label: 'Products', Icon: GridIcon, mobile: true },
  { href: '/admin/inventory/', label: 'Stock', Icon: BoxIcon, mobile: true },
  { href: '/admin/bundles/', label: 'Outfits', Icon: LayersIcon, mobile: false },
  { href: '/admin/payments/', label: 'M-Pesa log', Icon: ReceiptIcon, mobile: false },
  { href: '/admin/settings/', label: 'Settings', Icon: SettingsIcon, mobile: false },
];

const isActive = (pathname: string, href: string) => (href === '/admin/' ? pathname === '/admin' || pathname === '/admin/' : pathname.startsWith(href.slice(0, -1)));

/** RBAC gate + navigation for every /admin page (RLS enforces it server-side too). */
export function AdminShell({ children }: { children: React.ReactNode }) {
  const { ready, isAdmin, user } = useAuth();
  const pathname = usePathname();

  if (!ready) return <PageLoader />;
  if (!isAdmin) {
    return (
      <EmptyState
        title="Admins only"
        body={user ? 'This account does not have store admin access.' : 'Sign in with your store admin account.'}
        action={<Link href="/account/" className="underline">Go to sign in</Link>}
      />
    );
  }

  return (
    <div className="mx-auto max-w-6xl md:grid md:grid-cols-[200px_1fr] md:gap-6 md:px-4 md:pt-6">
      <aside className="hidden md:block">
        <nav className="sticky top-20 space-y-1">
          {NAV.map(({ href, label, Icon }) => (
            <Link
              key={href}
              href={href}
              className={clsx(
                'flex items-center gap-3 rounded-xl px-3 py-2 text-sm',
                isActive(pathname, href) ? 'bg-brand-900 text-white' : 'text-brand-600 hover:bg-brand-50',
              )}
            >
              <Icon className="h-4 w-4" /> {label}
            </Link>
          ))}
        </nav>
      </aside>
      <div className="min-w-0 px-4 pt-4 md:px-0 md:pt-0">
        {/* secondary links on mobile */}
        <div className="no-scrollbar -mx-4 mb-4 flex gap-2 overflow-x-auto px-4 md:hidden">
          {NAV.filter((n) => !n.mobile).map((n) => (
            <Link key={n.href} href={n.href} className={clsx('chip shrink-0 text-xs', isActive(pathname, n.href) && 'chip-active')}>
              {n.label}
            </Link>
          ))}
        </div>
        {children}
      </div>
      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-brand-100 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
        <ul className="grid grid-cols-5">
          {NAV.filter((n) => n.mobile).map(({ href, label, Icon }) => {
            const active = isActive(pathname, href);
            return (
              <li key={href}>
                <Link href={href} className={clsx('flex flex-col items-center gap-0.5 py-2 text-[11px] font-medium', active ? 'text-brand-900' : 'text-brand-400')}>
                  {label === 'Scan' ? (
                    <span className="-mt-5 rounded-full bg-brand-900 p-3 text-white shadow-card">
                      <Icon className="h-6 w-6" />
                    </span>
                  ) : (
                    <Icon className="h-[22px] w-[22px]" />
                  )}
                  {label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
