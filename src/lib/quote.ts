import { useEffect, useState } from 'react';
import { supabase } from './supabase';
import type { FulfillmentType, Quote } from './types';
import type { CartLine } from '@/providers/CartProvider';

export const cartPayload = (lines: CartLine[]) =>
  lines.map((l) => ({ variant_id: l.variant_id, quantity: l.quantity, bundle_id: l.bundle_id }));

/** Server-truth price quote (bundle discounts, delivery fee, deposit). */
export function useQuote(lines: CartLine[], fulfillment: FulfillmentType, zoneId: string | null) {
  const [quote, setQuote] = useState<Quote | null>(null);
  const key = JSON.stringify([cartPayload(lines), fulfillment, zoneId]);
  useEffect(() => {
    if (!lines.length) return setQuote(null);
    let cancelled = false;
    supabase
      .rpc('quote_order', { p_items: cartPayload(lines), p_fulfillment: fulfillment, p_delivery_zone_id: zoneId })
      .then(({ data }) => {
        if (!cancelled && data) setQuote(data as Quote);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return quote;
}
