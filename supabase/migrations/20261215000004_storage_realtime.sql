-- =============================================================================
-- Storage bucket for product photos + Realtime publication
-- =============================================================================

-- Public-read bucket; images are served from the CDN by URL.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('product-images', 'product-images', true, 8 * 1024 * 1024,
        array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create policy "product images are public"
  on storage.objects for select to anon, authenticated
  using (bucket_id = 'product-images');

create policy "admins upload product images"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'product-images' and (select public.is_admin()));

create policy "admins update product images"
  on storage.objects for update to authenticated
  using (bucket_id = 'product-images' and (select public.is_admin()));

create policy "admins delete product images"
  on storage.objects for delete to authenticated
  using (bucket_id = 'product-images' and (select public.is_admin()));

-- Realtime: the "Waiting for M-Pesa PIN" screen subscribes to its own order row
-- (RLS applies to Realtime postgres_changes, so a customer only receives their
-- own updates). Admin dashboards subscribe to new orders and stock changes.
alter publication supabase_realtime add table public.orders;
alter publication supabase_realtime add table public.mpesa_transactions;
alter publication supabase_realtime add table public.product_variants;
alter publication supabase_realtime add table public.cart_items;  -- live cart sync across devices
