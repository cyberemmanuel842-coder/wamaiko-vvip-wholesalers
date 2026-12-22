'use client';

import { usePathname } from 'next/navigation';
import { useStore } from '@/providers/StoreProvider';
import { WhatsAppIcon } from './icons';

/** Fallback until store settings load (also the number in the seed data). */
const DEFAULT_WHATSAPP = '254108374746';
/** Pages where a floating button would get in the way of the main action. */
const HIDDEN_ON = ['/admin', '/checkout', '/pay'];

/** Floating "Chat on WhatsApp" button shown across the storefront. */
export function WhatsAppButton() {
  const pathname = usePathname();
  const { settings } = useStore();
  if (HIDDEN_ON.some((p) => pathname.startsWith(p))) return null;
  const number = settings?.whatsapp_number || DEFAULT_WHATSAPP;
  const text = encodeURIComponent(`Hi ${settings?.store_name ?? 'Wamaiko VVIP Wholesalers'}, I'd like to ask about an item.`);
  return (
    <a
      href={`https://wa.me/${number}?text=${text}`}
      target="_blank"
      rel="noreferrer"
      aria-label="Chat with us on WhatsApp"
      className="fixed bottom-[calc(5rem+env(safe-area-inset-bottom))] right-4 z-40 flex items-center gap-2 rounded-full bg-[#25D366] p-3.5 text-white shadow-card transition hover:brightness-95 md:bottom-6 md:px-5"
    >
      <WhatsAppIcon className="h-6 w-6" />
      <span className="hidden text-sm font-semibold md:inline">Chat on WhatsApp</span>
    </a>
  );
}
