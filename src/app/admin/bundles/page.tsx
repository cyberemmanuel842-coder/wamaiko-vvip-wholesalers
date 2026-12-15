'use client';

import { useEffect, useState } from 'react';
import clsx from 'clsx';
import { supabase } from '@/lib/supabase';
import { uploadProductImage } from '@/lib/image';
import { friendlyError } from '@/lib/errors';
import { imageUrl, kes } from '@/lib/format';
import type { Bundle, Product } from '@/lib/types';
import { useToast } from '@/providers/ToastProvider';
import { Button, Field, PageLoader, Sheet } from '@/components/ui';
import { PlusIcon } from '@/components/icons';

const EMPTY = { id: '', title: '', description: '', cover_image: '', product_ids: [] as string[], discount_percentage: 10, is_active: true };

/** Create "Shop the Look" outfit bundles from existing products. */
export default function BundlesAdmin() {
  const toast = useToast();
  const [bundles, setBundles] = useState<Bundle[] | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [edit, setEdit] = useState<typeof EMPTY | null>(null);
  const [saving, setSaving] = useState(false);

  const load = async () => {
    const [b, p] = await Promise.all([
      supabase.from('outfit_bundles').select('*').order('created_at', { ascending: false }),
      supabase.from('products').select('id, name, price_kes, images, is_active').eq('is_active', true).order('name'),
    ]);
    setBundles((b.data ?? []) as Bundle[]);
    setProducts((p.data ?? []) as Product[]);
  };
  useEffect(() => {
    load();
  }, []);

  async function save() {
    if (!edit) return;
    if (edit.title.trim().length < 2) return toast('Give the look a title', 'error');
    if (edit.product_ids.length < 2) return toast('Pick at least 2 products', 'error');
    setSaving(true);
    const row = {
      title: edit.title.trim(),
      description: edit.description.trim(),
      cover_image: edit.cover_image || products.find((p) => p.id === edit.product_ids[0])?.images[0] || null,
      product_ids: edit.product_ids,
      discount_percentage: Math.max(0, Math.min(50, Number(edit.discount_percentage) || 0)),
      is_active: edit.is_active,
    };
    const { error } = edit.id ? await supabase.from('outfit_bundles').update(row).eq('id', edit.id) : await supabase.from('outfit_bundles').insert(row);
    setSaving(false);
    if (error) return toast(friendlyError(error), 'error');
    toast('Look saved', 'success');
    setEdit(null);
    load();
  }

  if (!bundles) return <PageLoader />;
  const sum = edit ? products.filter((p) => edit.product_ids.includes(p.id)).reduce((s, p) => s + p.price_kes, 0) : 0;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="section-title">Outfit bundles</h1>
        <Button onClick={() => setEdit({ ...EMPTY })}>
          <PlusIcon className="h-4 w-4" /> New look
        </Button>
      </div>
      <ul className="grid gap-3 sm:grid-cols-2">
        {bundles.map((b) => (
          <li key={b.id}>
            <button
              onClick={() => setEdit({ ...b, cover_image: b.cover_image ?? '', discount_percentage: Number(b.discount_percentage) })}
              className="flex w-full gap-3 rounded-2xl border border-brand-100 p-3 text-left hover:border-brand-300"
            >
              <img src={imageUrl(b.cover_image, 200)} alt="" className="h-20 w-16 rounded-xl object-cover" />
              <div>
                <p className="font-semibold">
                  {b.title} {!b.is_active && <span className="text-xs text-brand-400">(hidden)</span>}
                </p>
                <p className="text-xs text-brand-500">
                  {b.product_ids.length} pieces · {Number(b.discount_percentage)}% off
                </p>
              </div>
            </button>
          </li>
        ))}
      </ul>

      <Sheet open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? 'Edit look' : 'New look'}>
        {edit && (
          <div className="space-y-4">
            <Field label="Title" value={edit.title} onChange={(e) => setEdit({ ...edit, title: e.target.value })} placeholder="Weekend in Diani" />
            <Field label="Description" value={edit.description} onChange={(e) => setEdit({ ...edit, description: e.target.value })} />
            <Field
              label="Bundle discount (%)"
              inputMode="numeric"
              value={String(edit.discount_percentage)}
              onChange={(e) => setEdit({ ...edit, discount_percentage: Number(e.target.value.replace(/\D/g, '')) })}
              hint={sum ? `Full outfit ${kes(sum)} → ${kes(sum - Math.floor((sum * edit.discount_percentage) / 100))}` : 'Max 50%'}
            />
            <label className="block text-sm">
              <span className="mb-1 block font-medium">Cover photo (optional)</span>
              <input
                type="file"
                accept="image/*"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  try {
                    setEdit({ ...edit, cover_image: await uploadProductImage(f, 'bundles') });
                  } catch (err) {
                    toast(friendlyError(err), 'error');
                  }
                }}
              />
            </label>
            <div>
              <p className="mb-2 text-sm font-medium">Products ({edit.product_ids.length} selected)</p>
              <ul className="max-h-64 space-y-1 overflow-y-auto">
                {products.map((p) => {
                  const on = edit.product_ids.includes(p.id);
                  return (
                    <li key={p.id}>
                      <button
                        onClick={() =>
                          setEdit({ ...edit, product_ids: on ? edit.product_ids.filter((x) => x !== p.id) : [...edit.product_ids, p.id].slice(0, 8) })
                        }
                        className={clsx('flex w-full items-center gap-3 rounded-xl p-2 text-left text-sm', on ? 'bg-brand-900 text-white' : 'hover:bg-brand-50')}
                      >
                        <img src={imageUrl(p.images[0], 80)} alt="" className="h-10 w-8 rounded object-cover" />
                        <span className="flex-1 truncate">{p.name}</span>
                        <span>{kes(p.price_kes)}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={edit.is_active} onChange={(e) => setEdit({ ...edit, is_active: e.target.checked })} className="h-5 w-5 accent-brand-900" />
              Visible in shop
            </label>
            <Button className="w-full" onClick={save} loading={saving}>
              Save look
            </Button>
          </div>
        )}
      </Sheet>
    </div>
  );
}
