import type { FulfillmentType, OrderStatus, PaymentStatus } from './types';
import { withBase } from '@/lib/basePath';

export const kes = (n: number | null | undefined) => `KES ${Math.round(n ?? 0).toLocaleString('en-KE')}`;

export function normalizeKePhone(input: string): string | null {
  const digits = input.replace(/\D/g, '');
  if (/^0[17]\d{8}$/.test(digits)) return '254' + digits.slice(1);
  if (/^[17]\d{8}$/.test(digits)) return '254' + digits;
  if (/^254[17]\d{8}$/.test(digits)) return digits;
  return null;
}

/** 254712345678 -> 0712 345 678 */
export function prettyPhone(msisdn: string | null | undefined): string {
  if (!msisdn) return '';
  const local = msisdn.startsWith('254') ? '0' + msisdn.slice(3) : msisdn;
  return `${local.slice(0, 4)} ${local.slice(4, 7)} ${local.slice(7)}`.trim();
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '';
  return new Date(iso).toLocaleString('en-KE', {
    timeZone: 'Africa/Nairobi',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-KE', { timeZone: 'Africa/Nairobi', day: 'numeric', month: 'short' });
}

export const STATUS_LABEL: Record<OrderStatus, string> = {
  pending_payment: 'Pending Payment',
  confirmed: 'Confirmed',
  ready_for_pickup: 'Ready for Pickup',
  out_for_delivery: 'Out for Delivery',
  completed: 'Completed',
  cancelled: 'Cancelled',
  expired: 'Expired',
};

export const PAYMENT_LABEL: Record<PaymentStatus, string> = {
  pending: 'Unpaid',
  partial: 'Deposit paid',
  paid: 'Paid',
  failed: 'Payment failed',
  refunded: 'Refunded',
};

export const FULFILLMENT_LABEL: Record<FulfillmentType, string> = {
  delivery: 'Doorstep Delivery',
  pickup: 'In-Store Pickup',
  reserve_try_on: 'Reserve & Try On',
};

/** Resize hint for remote images (Unsplash / Supabase render endpoint). */
export function imageUrl(url: string | null | undefined, width = 600): string {
  if (!url) return withBase('/placeholder.svg');
  try {
    const u = new URL(url);
    if (u.hostname.endsWith('unsplash.com')) {
      u.searchParams.set('w', String(width));
      u.searchParams.set('q', '75');
      u.searchParams.set('auto', 'format');
      return u.toString();
    }
    if (process.env.NEXT_PUBLIC_SUPABASE_IMAGE_TRANSFORM === 'true' && u.pathname.includes('/storage/v1/object/public/')) {
      u.pathname = u.pathname.replace('/storage/v1/object/public/', '/storage/v1/render/image/public/');
      u.searchParams.set('width', String(width));
      u.searchParams.set('quality', '75');
      return u.toString();
    }
  } catch {
    /* relative URL */
  }
  return url;
}
