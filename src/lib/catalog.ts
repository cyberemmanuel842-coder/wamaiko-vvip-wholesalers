import { supabase } from './supabase';
import type { Bundle, Category, ProductWithVariants } from './types';

export const PRODUCT_SELECT =
  'id, name, description, fabric_details, price_kes, compare_at_price_kes, category, model_fit_note, images, is_active, is_featured, created_at, product_variants(id, product_id, size, color, stock_quantity, sku)';

export interface ProductFilters {
  category?: Category | null;
  sizes?: string[];
  colors?: string[];
  minPrice?: number | null;
  maxPrice?: number | null;
  inStock?: boolean;
  q?: string;
  sort?: 'new' | 'price_asc' | 'price_desc';
  featured?: boolean;
  limit?: number;
}

/**
 * Query products. Category / price / text filters run in Postgres; size,
 * colour and availability are applied on the embedded variants client-side
 * (a product matches if ANY variant matches every chosen facet).
 */
export async function fetchProducts(f: ProductFilters = {}): Promise<ProductWithVariants[]> {
  let q = supabase.from('products').select(PRODUCT_SELECT).eq('is_active', true);
  if (f.category) q = q.eq('category', f.category);
  if (f.featured) q = q.eq('is_featured', true);
  if (f.minPrice) q = q.gte('price_kes', f.minPrice);
  if (f.maxPrice) q = q.lte('price_kes', f.maxPrice);
  if (f.q?.trim()) {
    const term = f.q.trim().replace(/[%,()]/g, ' ');
    q = q.or(`name.ilike.%${term}%,description.ilike.%${term}%`);
  }
  if (f.sort === 'price_asc') q = q.order('price_kes', { ascending: true });
  else if (f.sort === 'price_desc') q = q.order('price_kes', { ascending: false });
  else q = q.order('created_at', { ascending: false });
  q = q.limit(f.limit ?? 120);

  const { data, error } = await q;
  if (error) throw error;
  let rows = (data ?? []) as unknown as ProductWithVariants[];

  const sizes = f.sizes?.length ? new Set(f.sizes) : null;
  const colors = f.colors?.length ? new Set(f.colors.map((c) => c.toLowerCase())) : null;
  if (sizes || colors || f.inStock) {
    rows = rows.filter((p) =>
      p.product_variants.some(
        (v) =>
          (!sizes || sizes.has(v.size)) &&
          (!colors || colors.has(v.color.toLowerCase())) &&
          (!f.inStock || v.stock_quantity > 0),
      ),
    );
  }
  return rows;
}

export async function fetchProduct(id: string): Promise<ProductWithVariants | null> {
  const { data } = await supabase.from('products').select(PRODUCT_SELECT).eq('id', id).maybeSingle();
  return (data as unknown as ProductWithVariants) ?? null;
}

export async function fetchBundles(productId?: string): Promise<Bundle[]> {
  let q = supabase.from('outfit_bundles').select('*').eq('is_active', true).order('created_at', { ascending: false });
  if (productId) q = q.contains('product_ids', [productId]);
  const { data } = await q;
  return (data ?? []) as Bundle[];
}

export async function fetchBundleWithProducts(id: string) {
  const { data: bundle } = await supabase.from('outfit_bundles').select('*').eq('id', id).maybeSingle();
  if (!bundle) return null;
  const { data: products } = await supabase.from('products').select(PRODUCT_SELECT).in('id', bundle.product_ids);
  const ordered = (bundle.product_ids as string[])
    .map((pid) => (products ?? []).find((p) => p.id === pid))
    .filter(Boolean) as unknown as ProductWithVariants[];
  return { bundle: bundle as Bundle, products: ordered };
}

/** Sort sizes in a human order: XS…XXL, then numeric shoe sizes, then others. */
const ORDER = ['XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL'];
export function sortSizes(sizes: string[]): string[] {
  return [...sizes].sort((a, b) => {
    const ia = ORDER.indexOf(a.toUpperCase());
    const ib = ORDER.indexOf(b.toUpperCase());
    if (ia >= 0 && ib >= 0) return ia - ib;
    if (ia >= 0) return -1;
    if (ib >= 0) return 1;
    const na = parseFloat(a);
    const nb = parseFloat(b);
    if (!isNaN(na) && !isNaN(nb)) return na - nb;
    return a.localeCompare(b);
  });
}
