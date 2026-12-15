'use client';

import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import clsx from 'clsx';
import { supabase } from '@/lib/supabase';
import { fetchProduct, sortSizes } from '@/lib/catalog';
import { uploadProductImage, deleteProductImage } from '@/lib/image';
import { friendlyError } from '@/lib/errors';
import { imageUrl } from '@/lib/format';
import { CATEGORIES, SIZES, type Category, type Variant } from '@/lib/types';
import { useToast } from '@/providers/ToastProvider';
import { Button, Field, PageLoader, Spinner } from '@/components/ui';
import { CameraIcon, ChevronLeft, CloseIcon, PlusIcon } from '@/components/icons';

const SHOE_SIZES = ['38', '39', '40', '41', '42', '43', '44', '45'];
const key = (size: string, color: string) => `${size}__${color}`;

interface Form {
  name: string;
  category: Category;
  price: string;
  compareAt: string;
  description: string;
  fabric: string;
  fit: string;
  featured: boolean;
  active: boolean;
}

function EditInner() {
  const id = useSearchParams().get('id');
  const router = useRouter();
  const toast = useToast();
  const folder = useRef(id ?? crypto.randomUUID());
  const cameraRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);

  const [loading, setLoading] = useState(!!id);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(0);
  const [form, setForm] = useState<Form>({
    name: '',
    category: 'women',
    price: '',
    compareAt: '',
    description: '',
    fabric: '',
    fit: '',
    featured: false,
    active: true,
  });
  const [images, setImages] = useState<string[]>([]);
  const [sizes, setSizes] = useState<string[]>(['S', 'M', 'L']);
  const [colors, setColors] = useState<string[]>([]);
  const [newColor, setNewColor] = useState('');
  const [customSize, setCustomSize] = useState('');
  const [stock, setStock] = useState<Record<string, string>>({});
  const [existing, setExisting] = useState<Variant[]>([]);

  useEffect(() => {
    if (!id) return;
    fetchProduct(id).then((p) => {
      if (!p) return router.replace('/admin/products/');
      setForm({
        name: p.name,
        category: p.category,
        price: String(p.price_kes),
        compareAt: p.compare_at_price_kes ? String(p.compare_at_price_kes) : '',
        description: p.description,
        fabric: p.fabric_details,
        fit: p.model_fit_note,
        featured: p.is_featured,
        active: p.is_active,
      });
      setImages(p.images);
      setExisting(p.product_variants);
      setSizes(sortSizes(Array.from(new Set(p.product_variants.map((v) => v.size)))));
      setColors(Array.from(new Set(p.product_variants.map((v) => v.color))));
      setStock(Object.fromEntries(p.product_variants.map((v) => [key(v.size, v.color), String(v.stock_quantity)])));
      setLoading(false);
    });
  }, [id, router]);

  const presetSizes = form.category === 'shoes' ? SHOE_SIZES : form.category === 'accessories' ? ['One Size'] : [...SIZES];
  const totalUnits = useMemo(
    () => sizes.reduce((n, s) => n + colors.reduce((m, c) => m + (parseInt(stock[key(s, c)] || '0') || 0), 0), 0),
    [sizes, colors, stock],
  );

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }));

  async function onFiles(files: FileList | null) {
    if (!files?.length) return;
    const list = Array.from(files).slice(0, 8 - images.length);
    setUploading((n) => n + list.length);
    for (const file of list) {
      try {
        const url = await uploadProductImage(file, folder.current);
        setImages((imgs) => [...imgs, url]);
      } catch (e) {
        toast(friendlyError(e), 'error');
      } finally {
        setUploading((n) => n - 1);
      }
    }
  }

  function addColor() {
    const c = newColor.trim();
    if (!c || colors.some((x) => x.toLowerCase() === c.toLowerCase())) return;
    setColors((cs) => [...cs, c]);
    setNewColor('');
  }

  async function save() {
    const price = parseInt(form.price);
    if (form.name.trim().length < 2) return toast('Enter a product name', 'error');
    if (!price || price <= 0) return toast('Enter a price in KES', 'error');
    if (!images.length) return toast('Add at least one photo', 'error');
    if (!sizes.length || !colors.length) return toast('Add at least one size and one colour', 'error');

    setSaving(true);
    try {
      const row = {
        name: form.name.trim(),
        category: form.category,
        price_kes: price,
        compare_at_price_kes: parseInt(form.compareAt) || null,
        description: form.description.trim(),
        fabric_details: form.fabric.trim(),
        model_fit_note: form.fit.trim(),
        is_featured: form.featured,
        is_active: form.active,
        images,
      };
      let productId = id;
      if (productId) {
        const { error } = await supabase.from('products').update(row).eq('id', productId);
        if (error) throw error;
      } else {
        const { data, error } = await supabase.from('products').insert({ ...row, id: folder.current }).select('id').single();
        if (error) throw error;
        productId = data.id;
      }

      // Reconcile the size × colour matrix with existing variants.
      const wanted = sizes.flatMap((s) => colors.map((c) => ({ size: s, color: c, qty: Math.max(0, parseInt(stock[key(s, c)] || '0') || 0) })));
      const byKey = new Map(existing.map((v) => [key(v.size, v.color), v]));
      const inserts = wanted.filter((w) => !byKey.has(key(w.size, w.color)));
      if (inserts.length) {
        const { error } = await supabase
          .from('product_variants')
          .insert(inserts.map((w) => ({ product_id: productId, size: w.size, color: w.color, stock_quantity: w.qty })));
        if (error) throw error;
      }
      for (const w of wanted) {
        const v = byKey.get(key(w.size, w.color));
        if (v && v.stock_quantity !== w.qty) {
          const { error } = await supabase.rpc('admin_set_stock', { p_variant_id: v.id, p_quantity: w.qty });
          if (error) throw error;
        }
      }
      const removed = existing.filter((v) => !wanted.some((w) => w.size === v.size && w.color === v.color));
      for (const v of removed) {
        const { error } = await supabase.from('product_variants').delete().eq('id', v.id);
        // Variants that appear in past orders can't be deleted — zero them instead.
        if (error) await supabase.rpc('admin_set_stock', { p_variant_id: v.id, p_quantity: 0 });
      }

      // Tell anyone waiting on a size that just came back.
      supabase.functions.invoke('restock-alerts', { body: {} }).catch(() => {});

      toast('Product saved', 'success');
      router.replace('/admin/products/');
    } catch (e) {
      toast(friendlyError(e), 'error');
    } finally {
      setSaving(false);
    }
  }

  async function removeImage(url: string) {
    setImages((imgs) => imgs.filter((x) => x !== url));
    // Only delete files that were never saved on the product.
    if (!id) deleteProductImage(url).catch(() => {});
  }

  if (loading) return <PageLoader />;

  return (
    <div className="mx-auto max-w-2xl space-y-6 pb-28">
      <button onClick={() => router.back()} className="inline-flex items-center gap-1 text-sm text-brand-500">
        <ChevronLeft className="h-4 w-4" /> Products
      </button>
      <h1 className="section-title">{id ? 'Edit product' : 'New product'}</h1>

      {/* Photos */}
      <section>
        <h2 className="mb-2 text-sm font-semibold">Photos ({images.length}/8) — front, back, detail, on-model</h2>
        <div className="grid grid-cols-4 gap-2">
          {images.map((src, i) => (
            <div key={src} className="relative aspect-[3/4] overflow-hidden rounded-xl bg-brand-50">
              <img src={imageUrl(src, 300)} alt="" className="h-full w-full object-cover" />
              {i === 0 && <span className="absolute left-1 top-1 rounded bg-brand-900 px-1.5 text-[10px] text-white">Cover</span>}
              <button onClick={() => removeImage(src)} className="absolute right-1 top-1 rounded-full bg-white/90 p-1" aria-label="Remove photo">
                <CloseIcon className="h-3 w-3" />
              </button>
              {i > 0 && (
                <button
                  onClick={() => setImages((imgs) => [imgs[i], ...imgs.filter((_, j) => j !== i)])}
                  className="absolute inset-x-1 bottom-1 rounded bg-white/90 py-0.5 text-[10px]"
                >
                  Make cover
                </button>
              )}
            </div>
          ))}
          {Array.from({ length: uploading }).map((_, i) => (
            <div key={`u${i}`} className="flex aspect-[3/4] items-center justify-center rounded-xl bg-brand-50 text-brand-400">
              <Spinner />
            </div>
          ))}
          {images.length + uploading < 8 && (
            <button
              onClick={() => cameraRef.current?.click()}
              className="flex aspect-[3/4] flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-brand-200 text-brand-500"
            >
              <CameraIcon className="h-6 w-6" />
              <span className="text-[11px]">Take photo</span>
            </button>
          )}
        </div>
        <button onClick={() => galleryRef.current?.click()} className="mt-2 text-sm text-brand-600 underline">
          Choose from gallery
        </button>
        {/* capture=environment opens the rear camera on phones / in the Android app */}
        <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => (onFiles(e.target.files), (e.target.value = ''))} />
        <input ref={galleryRef} type="file" accept="image/*" multiple className="hidden" onChange={(e) => (onFiles(e.target.files), (e.target.value = ''))} />
      </section>

      {/* Details */}
      <section className="space-y-4">
        <Field label="Product name" value={form.name} onChange={(e) => set('name', e.target.value)} placeholder="e.g. Kitenge Wrap Dress" />
        <div>
          <span className="mb-1 block text-sm font-medium">Category</span>
          <div className="flex flex-wrap gap-2">
            {CATEGORIES.map((c) => (
              <button key={c.value} onClick={() => set('category', c.value)} className={clsx('chip', form.category === c.value && 'chip-active')}>
                {c.label}
              </button>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Price (KES)" inputMode="numeric" value={form.price} onChange={(e) => set('price', e.target.value.replace(/\D/g, ''))} placeholder="2500" />
          <Field label="Was (optional)" inputMode="numeric" value={form.compareAt} onChange={(e) => set('compareAt', e.target.value.replace(/\D/g, ''))} hint="Shows a sale price" />
        </div>
        <Field label="Model fit note" value={form.fit} onChange={(e) => set('fit', e.target.value)} placeholder={`Model is 5'9" wearing size L`} />
        <label className="block">
          <span className="mb-1 block text-sm font-medium">Description</span>
          <textarea value={form.description} onChange={(e) => set('description', e.target.value)} rows={3} className="w-full rounded-xl border border-brand-200 px-3 py-2.5 text-[15px]" />
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-medium">Fabric &amp; care</span>
          <textarea value={form.fabric} onChange={(e) => set('fabric', e.target.value)} rows={2} placeholder="100% cotton · Machine wash cold" className="w-full rounded-xl border border-brand-200 px-3 py-2.5 text-[15px]" />
        </label>
        <div className="flex gap-4 text-sm">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={form.active} onChange={(e) => set('active', e.target.checked)} className="h-5 w-5 accent-brand-900" /> Visible in shop
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={form.featured} onChange={(e) => set('featured', e.target.checked)} className="h-5 w-5 accent-brand-900" /> Featured on home
          </label>
        </div>
      </section>

      {/* Variant matrix */}
      <section className="space-y-4">
        <h2 className="font-semibold">Sizes, colours &amp; stock</h2>
        <div>
          <span className="mb-1 block text-sm">Sizes</span>
          <div className="flex flex-wrap gap-2">
            {sortSizes(Array.from(new Set([...presetSizes, ...sizes]))).map((s) => (
              <button
                key={s}
                onClick={() => setSizes((cur) => (cur.includes(s) ? cur.filter((x) => x !== s) : sortSizes([...cur, s])))}
                className={clsx('chip min-w-11 justify-center', sizes.includes(s) && 'chip-active')}
              >
                {s}
              </button>
            ))}
            <input
              value={customSize}
              onChange={(e) => setCustomSize(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && customSize.trim()) {
                  setSizes((cur) => sortSizes(Array.from(new Set([...cur, customSize.trim()]))));
                  setCustomSize('');
                }
              }}
              placeholder="+ other"
              className="w-20 rounded-full border border-dashed border-brand-300 px-3 py-1.5 text-sm"
            />
          </div>
        </div>
        <div>
          <span className="mb-1 block text-sm">Colours</span>
          <div className="flex flex-wrap items-center gap-2">
            {colors.map((c) => (
              <span key={c} className="chip chip-active gap-1">
                {c}
                <button onClick={() => setColors((cs) => cs.filter((x) => x !== c))} aria-label={`Remove ${c}`}>
                  <CloseIcon className="h-3 w-3" />
                </button>
              </span>
            ))}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                addColor();
              }}
              className="flex items-center gap-1"
            >
              <input value={newColor} onChange={(e) => setNewColor(e.target.value)} placeholder="e.g. Black" className="w-28 rounded-full border border-brand-200 px-3 py-1.5 text-sm" />
              <button type="submit" className="rounded-full bg-brand-100 p-1.5" aria-label="Add colour">
                <PlusIcon className="h-4 w-4" />
              </button>
            </form>
          </div>
        </div>

        {sizes.length > 0 && colors.length > 0 && (
          <div className="overflow-x-auto rounded-2xl border border-brand-100">
            <table className="w-full text-sm">
              <thead className="bg-brand-50 text-brand-600">
                <tr>
                  <th className="px-3 py-2 text-left font-medium">Size</th>
                  {colors.map((c) => (
                    <th key={c} className="px-2 py-2 font-medium">
                      {c}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {sizes.map((s) => (
                  <tr key={s} className="border-t border-brand-50">
                    <td className="px-3 py-2 font-semibold">{s}</td>
                    {colors.map((c) => (
                      <td key={c} className="px-2 py-1.5 text-center">
                        <input
                          inputMode="numeric"
                          aria-label={`Stock for ${s} ${c}`}
                          value={stock[key(s, c)] ?? ''}
                          placeholder="0"
                          onChange={(e) => setStock((st) => ({ ...st, [key(s, c)]: e.target.value.replace(/\D/g, '') }))}
                          className="w-16 rounded-lg border border-brand-200 px-2 py-2 text-center"
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="border-t border-brand-50 px-3 py-2 text-xs text-brand-500">{totalUnits} units total</p>
          </div>
        )}
      </section>

      <div className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-30 border-t border-brand-100 bg-white p-3 md:static md:border-0 md:p-0">
        <Button className="w-full py-4 text-base" onClick={save} loading={saving} disabled={uploading > 0}>
          {uploading > 0 ? 'Uploading photos…' : id ? 'Save changes' : 'Publish product'}
        </Button>
      </div>
    </div>
  );
}

export default function EditProductPage() {
  return (
    <Suspense fallback={<PageLoader />}>
      <EditInner />
    </Suspense>
  );
}
