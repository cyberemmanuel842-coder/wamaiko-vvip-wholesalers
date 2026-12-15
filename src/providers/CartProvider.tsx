'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useAuth } from './AuthProvider';

/**
 * Persistent cart.
 *  - Lives in `cart_items` (server) so it follows the customer between the
 *    website and the Android app, with Realtime keeping open devices in sync.
 *  - Mirrored to localStorage for instant first paint / offline display.
 *  - A guest's cart is merged into their account when they sign in.
 */

export interface CartProduct {
  id: string;
  name: string;
  price_kes: number;
  compare_at_price_kes: number | null;
  images: string[];
  is_active: boolean;
}

export interface CartLine {
  variant_id: string;
  quantity: number;
  bundle_id: string | null;
  variant?: { id: string; size: string; color: string; stock_quantity: number; product: CartProduct };
}

interface CartState {
  lines: CartLine[];
  count: number;
  subtotal: number;
  loading: boolean;
  add: (variantId: string, quantity?: number, bundleId?: string | null) => Promise<void>;
  addMany: (items: { variantId: string; quantity: number; bundleId?: string | null }[]) => Promise<void>;
  setQuantity: (variantId: string, quantity: number) => Promise<void>;
  remove: (variantId: string) => Promise<void>;
  refresh: () => Promise<void>;
}

const LS_KEY = 'wamaiko-cart-v1';
const MAX_QTY = 20;
const CartContext = createContext<CartState | null>(null);

type Stored = { owner: string | null; lines: Pick<CartLine, 'variant_id' | 'quantity' | 'bundle_id'>[] };

function readLocal(): Stored {
  if (typeof window === 'undefined') return { owner: null, lines: [] };
  try {
    return JSON.parse(localStorage.getItem(LS_KEY) ?? '') as Stored;
  } catch {
    return { owner: null, lines: [] };
  }
}

function writeLocal(owner: string | null, lines: CartLine[]) {
  localStorage.setItem(
    LS_KEY,
    JSON.stringify({ owner, lines: lines.map(({ variant_id, quantity, bundle_id }) => ({ variant_id, quantity, bundle_id })) }),
  );
}

async function hydrate(lines: Pick<CartLine, 'variant_id' | 'quantity' | 'bundle_id'>[]): Promise<CartLine[]> {
  if (!lines.length) return [];
  const { data } = await supabase
    .from('product_variants')
    .select('id, size, color, stock_quantity, product:products(id, name, price_kes, compare_at_price_kes, images, is_active)')
    .in('id', lines.map((l) => l.variant_id));
  const byId = new Map((data ?? []).map((v) => [v.id, v as unknown as NonNullable<CartLine['variant']>]));
  return lines
    .map((l) => ({ ...l, variant: byId.get(l.variant_id) }))
    .filter((l) => l.variant && l.variant.product?.is_active);
}

export function CartProvider({ children }: { children: React.ReactNode }) {
  const { user, ready, ensureSession } = useAuth();
  const [lines, setLines] = useState<CartLine[]>([]);
  const [loading, setLoading] = useState(true);
  const linesRef = useRef(lines);
  linesRef.current = lines;
  const uid = user?.id ?? null;

  const commit = useCallback((owner: string | null, next: CartLine[]) => {
    setLines(next);
    writeLocal(owner, next);
  }, []);

  const loadServer = useCallback(
    async (owner: string) => {
      const { data } = await supabase
        .from('cart_items')
        .select('product_variant_id, quantity, bundle_id')
        .order('added_at');
      const server = (data ?? []).map((r) => ({ variant_id: r.product_variant_id, quantity: r.quantity, bundle_id: r.bundle_id }));
      commit(owner, await hydrate(server));
    },
    [commit],
  );

  // Initial paint from localStorage, then reconcile with the server.
  useEffect(() => {
    const local = readLocal();
    hydrate(local.lines).then((h) => setLines((cur) => (cur.length ? cur : h)));
  }, []);

  useEffect(() => {
    if (!ready) return;
    (async () => {
      setLoading(true);
      const local = readLocal();
      if (uid) {
        // Merge a cart built under another identity (e.g. guest -> signed in).
        if (local.owner !== uid && local.lines.length) {
          await supabase.from('cart_items').upsert(
            local.lines.map((l) => ({ user_id: uid, product_variant_id: l.variant_id, quantity: l.quantity, bundle_id: l.bundle_id })),
            { onConflict: 'user_id,product_variant_id' },
          );
        }
        await loadServer(uid);
      } else {
        commit(null, await hydrate(local.lines));
      }
      setLoading(false);
    })();
  }, [ready, uid, loadServer, commit]);

  // Realtime: another device changed this cart.
  useEffect(() => {
    if (!uid) return;
    const channel = supabase
      .channel(`cart-${uid}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'cart_items', filter: `user_id=eq.${uid}` }, () =>
        loadServer(uid),
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [uid, loadServer]);

  const upsertLines = useCallback(
    async (items: { variantId: string; quantity: number; bundleId?: string | null; absolute?: boolean }[]) => {
      const owner = await ensureSession();
      const next = [...linesRef.current];
      for (const it of items) {
        const i = next.findIndex((l) => l.variant_id === it.variantId);
        const base = i >= 0 && !it.absolute ? next[i].quantity : 0;
        const qty = Math.max(1, Math.min(MAX_QTY, base + it.quantity));
        const line: CartLine = {
          variant_id: it.variantId,
          quantity: qty,
          bundle_id: it.bundleId !== undefined ? it.bundleId ?? null : i >= 0 ? next[i].bundle_id : null,
        };
        if (i >= 0) next[i] = { ...next[i], ...line };
        else next.push(line);
      }
      const { error } = await supabase.from('cart_items').upsert(
        next
          .filter((l) => items.some((it) => it.variantId === l.variant_id))
          .map((l) => ({ user_id: owner, product_variant_id: l.variant_id, quantity: l.quantity, bundle_id: l.bundle_id })),
        { onConflict: 'user_id,product_variant_id' },
      );
      if (error) throw error;
      commit(owner, await hydrate(next));
    },
    [ensureSession, commit],
  );

  const remove = useCallback(
    async (variantId: string) => {
      const next = linesRef.current.filter((l) => l.variant_id !== variantId);
      commit(uid, next);
      if (uid) await supabase.from('cart_items').delete().eq('user_id', uid).eq('product_variant_id', variantId);
    },
    [uid, commit],
  );

  const value = useMemo<CartState>(
    () => ({
      lines,
      loading,
      count: lines.reduce((n, l) => n + l.quantity, 0),
      subtotal: lines.reduce((s, l) => s + l.quantity * (l.variant?.product.price_kes ?? 0), 0),
      add: (variantId, quantity = 1, bundleId) => upsertLines([{ variantId, quantity, bundleId }]),
      addMany: (items) => upsertLines(items),
      setQuantity: (variantId, quantity) =>
        quantity <= 0 ? remove(variantId) : upsertLines([{ variantId, quantity, absolute: true }]),
      remove,
      refresh: async () => {
        if (uid) await loadServer(uid);
      },
    }),
    [lines, loading, upsertLines, remove, uid, loadServer],
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart must be used inside CartProvider');
  return ctx;
}
