-- =============================================================================
-- Row Level Security
--   anon          : logged-out visitor (catalogue only)
--   authenticated : guest (anonymous session) or registered customer, or admin
--   service_role  : Edge Functions (bypasses RLS)
-- Writes that involve money/stock are NOT granted here at all; they go through
-- the SECURITY DEFINER functions in the previous migration.
-- =============================================================================

alter table public.users                 enable row level security;
alter table public.store_settings        enable row level security;
alter table public.delivery_zones        enable row level security;
alter table public.products              enable row level security;
alter table public.product_variants      enable row level security;
alter table public.inventory_movements   enable row level security;
alter table public.outfit_bundles        enable row level security;
alter table public.cart_items            enable row level security;
alter table public.orders                enable row level security;
alter table public.order_items           enable row level security;
alter table public.order_status_history  enable row level security;
alter table public.mpesa_transactions    enable row level security;
alter table public.restock_alerts        enable row level security;
alter table public.notifications_log     enable row level security;
alter table public.device_tokens         enable row level security;

-- Start from zero privileges for API roles, then grant precisely.
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
alter default privileges in schema public revoke all on tables from anon, authenticated;

-- ---------------------------------------------------------------------------
-- users
-- ---------------------------------------------------------------------------
grant select on public.users to authenticated;
grant update (full_name, phone_number) on public.users to authenticated;
grant update (role) on public.users to authenticated;  -- guarded by trigger + policy (admins only)

create policy users_select_self_or_admin on public.users
  for select to authenticated
  using (id = (select auth.uid()) or (select public.is_admin()));

create policy users_update_self on public.users
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

create policy users_update_admin on public.users
  for update to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

-- ---------------------------------------------------------------------------
-- store_settings & delivery_zones: public read, admin write
-- ---------------------------------------------------------------------------
grant select on public.store_settings to anon, authenticated;
grant update on public.store_settings to authenticated;
create policy store_settings_read on public.store_settings for select to anon, authenticated using (true);
create policy store_settings_admin_update on public.store_settings for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

grant select on public.delivery_zones to anon, authenticated;
grant insert, update, delete on public.delivery_zones to authenticated;
create policy delivery_zones_read on public.delivery_zones for select to anon, authenticated
  using (is_active or (select public.is_admin()));
create policy delivery_zones_admin_write on public.delivery_zones for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

-- ---------------------------------------------------------------------------
-- Catalogue: products, variants, bundles
-- ---------------------------------------------------------------------------
grant select on public.products, public.product_variants, public.outfit_bundles to anon, authenticated;
grant insert, update, delete on public.products, public.outfit_bundles to authenticated;
-- Variants: admins may create/delete and edit descriptive columns. Stock is only
-- changed through admin_adjust_stock / admin_set_stock so every change is audited,
-- except the initial quantity on insert.
grant insert, delete on public.product_variants to authenticated;
grant update (size, color, sku) on public.product_variants to authenticated;

create policy products_read on public.products for select to anon, authenticated
  using (is_active or (select public.is_admin()));
create policy products_admin_write on public.products for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

create policy variants_read on public.product_variants for select to anon, authenticated
  using (exists (select 1 from public.products p where p.id = product_id and (p.is_active or (select public.is_admin()))));
create policy variants_admin_write on public.product_variants for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

create policy bundles_read on public.outfit_bundles for select to anon, authenticated
  using (is_active or (select public.is_admin()));
create policy bundles_admin_write on public.outfit_bundles for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

grant select on public.inventory_movements to authenticated;
create policy inventory_movements_admin_read on public.inventory_movements for select to authenticated
  using ((select public.is_admin()));

-- ---------------------------------------------------------------------------
-- Cart: owner only
-- ---------------------------------------------------------------------------
grant select, insert, update, delete on public.cart_items to authenticated;
create policy cart_owner on public.cart_items for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- Orders & children: owner reads, admin reads; writes via functions only
-- ---------------------------------------------------------------------------
grant select on public.orders, public.order_items, public.order_status_history to authenticated;

create policy orders_read on public.orders for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

create policy order_items_read on public.order_items for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_id
                 and (o.user_id = (select auth.uid()) or (select public.is_admin()))));

create policy order_history_read on public.order_status_history for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_id
                 and (o.user_id = (select auth.uid()) or (select public.is_admin()))));

-- M-Pesa log: customers see attempts for their own orders (status screen),
-- but never the raw callback payload.
grant select (id, order_id, purpose, amount_kes, status, result_code, result_desc,
              mpesa_receipt_number, transaction_date, created_at, updated_at, checkout_request_id)
  on public.mpesa_transactions to authenticated;
grant select on public.mpesa_transactions to service_role;
create policy mpesa_txn_read on public.mpesa_transactions for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_id
                 and (o.user_id = (select auth.uid()) or (select public.is_admin()))));

-- ---------------------------------------------------------------------------
-- Restock alerts & notifications: admin read only (inserts via function)
-- ---------------------------------------------------------------------------
grant select on public.restock_alerts, public.notifications_log to authenticated;
create policy restock_alerts_admin on public.restock_alerts for select to authenticated using ((select public.is_admin()));
create policy notifications_admin on public.notifications_log for select to authenticated using ((select public.is_admin()));

-- ---------------------------------------------------------------------------
-- Push device tokens: owner manages own
-- ---------------------------------------------------------------------------
grant select, insert, update, delete on public.device_tokens to authenticated;
create policy device_tokens_owner on public.device_tokens for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Service role (Edge Functions) needs full table access.
grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;
