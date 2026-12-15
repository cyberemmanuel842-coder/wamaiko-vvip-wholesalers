-- =============================================================================
-- Wamaiko VVIP Wholesalers — core schema
-- -----------------------------------------------------------------------------
-- Conventions
--   * Money is stored in whole Kenyan Shillings (integer). M-Pesa only accepts
--     whole-shilling amounts, so there is never a fractional KES to round.
--   * Phone numbers are stored normalised to MSISDN format: 2547XXXXXXXX / 2541XXXXXXXX.
--   * Every customer (including guests, via Supabase anonymous sign-in) has an
--     auth.users row, so RLS can always key on auth.uid().
-- =============================================================================

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------------
-- Enumerated types
-- ---------------------------------------------------------------------------
create type public.user_role as enum ('customer', 'admin');
create type public.product_category as enum ('men', 'women', 'shoes', 'accessories');
create type public.fulfillment_type as enum ('delivery', 'pickup', 'reserve_try_on');
create type public.payment_status as enum ('pending', 'partial', 'paid', 'failed', 'refunded');
create type public.order_status as enum (
  'pending_payment',   -- created, waiting for M-Pesa
  'confirmed',         -- paid (or reservation secured)
  'ready_for_pickup',  -- packed & waiting at the shop (pickup / reserve_try_on)
  'out_for_delivery',  -- rider dispatched (delivery)
  'completed',         -- delivered or picked up
  'cancelled',
  'expired'            -- unpaid order / reservation timed out, stock released
);
create type public.mpesa_txn_status as enum ('initiated', 'success', 'failed', 'cancelled', 'timeout');
create type public.payment_purpose as enum ('full', 'deposit', 'balance');

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

-- Normalise a Kenyan mobile number to 2547XXXXXXXX / 2541XXXXXXXX.
-- Accepts 07XXXXXXXX, 01XXXXXXXX, 7XXXXXXXX, 1XXXXXXXX, +2547..., 2547...
-- Returns NULL for anything that is not a valid Safaricom/Airtel/Telkom mobile.
create or replace function public.normalize_ke_phone(p text)
returns text
language plpgsql
immutable
set search_path = public, pg_temp
as $$
declare
  digits text := regexp_replace(coalesce(p, ''), '\D', '', 'g');
begin
  if digits ~ '^0[17]\d{8}$' then
    return '254' || substring(digits from 2);
  elsif digits ~ '^[17]\d{8}$' then
    return '254' || digits;
  elsif digits ~ '^254[17]\d{8}$' then
    return digits;
  end if;
  return null;
end;
$$;

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- users (public profile mirroring auth.users)
-- ---------------------------------------------------------------------------
create table public.users (
  id            uuid primary key references auth.users (id) on delete cascade,
  full_name     text,
  phone_number  text check (phone_number is null or phone_number ~ '^254[17]\d{8}$'),
  email         text,
  role          public.user_role not null default 'customer',
  is_guest      boolean not null default false,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create trigger users_touch before update on public.users
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Store settings (singleton row id = 1)
-- ---------------------------------------------------------------------------
create table public.store_settings (
  id                          int primary key default 1 check (id = 1),
  store_name                  text not null default 'Wamaiko VVIP Wholesalers',
  address                     text not null default 'Moi Avenue, Nairobi CBD',
  latitude                    double precision default -1.2833,
  longitude                   double precision default 36.8236,
  google_maps_url             text,
  opening_hours               text not null default 'Mon–Sat 8:30am – 7:30pm · Sun 11am – 5pm',
  support_phone               text,
  whatsapp_number             text,
  -- Reserve & Try On configuration
  reservation_hours           int  not null default 24 check (reservation_hours between 1 and 168),
  reservation_deposit_type    text not null default 'none' check (reservation_deposit_type in ('none', 'fixed', 'percent')),
  reservation_deposit_value   int  not null default 0 check (reservation_deposit_value >= 0),
  -- Orders left in pending_payment longer than this are expired by the sweeper
  unpaid_order_ttl_minutes    int  not null default 30 check (unpaid_order_ttl_minutes between 5 and 1440),
  low_stock_threshold         int  not null default 3 check (low_stock_threshold >= 0),
  updated_at                  timestamptz not null default now()
);
create trigger store_settings_touch before update on public.store_settings
  for each row execute function public.touch_updated_at();
insert into public.store_settings (id) values (1);

-- ---------------------------------------------------------------------------
-- Delivery zones
-- ---------------------------------------------------------------------------
create table public.delivery_zones (
  id          uuid primary key default gen_random_uuid(),
  name        text not null unique,
  region      text not null,               -- e.g. 'Nairobi', 'Central', 'Coast'
  fee_kes     int  not null check (fee_kes >= 0),
  eta         text not null default '1–2 days',
  is_active   boolean not null default true,
  sort_order  int not null default 100,
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Products & variants
-- ---------------------------------------------------------------------------
create table public.products (
  id                    uuid primary key default gen_random_uuid(),
  name                  text not null check (length(name) between 2 and 140),
  description           text not null default '',
  fabric_details        text not null default '',
  price_kes             int  not null check (price_kes > 0),
  compare_at_price_kes  int  check (compare_at_price_kes is null or compare_at_price_kes > 0),
  category              public.product_category not null,
  model_fit_note        text not null default '',
  images                text[] not null default '{}',
  is_active             boolean not null default true,
  is_featured           boolean not null default false,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);
create index products_category_idx on public.products (category) where is_active;
create index products_created_idx on public.products (created_at desc);
create index products_name_search_idx on public.products
  using gin (to_tsvector('simple', name || ' ' || description));
create trigger products_touch before update on public.products
  for each row execute function public.touch_updated_at();

create table public.product_variants (
  id              uuid primary key default gen_random_uuid(),
  product_id      uuid not null references public.products (id) on delete cascade,
  size            text not null check (length(size) between 1 and 12),
  color           text not null check (length(color) between 1 and 40),
  stock_quantity  int  not null default 0 check (stock_quantity >= 0),
  sku             text unique,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (product_id, size, color)
);
create index product_variants_product_idx on public.product_variants (product_id);
create trigger product_variants_touch before update on public.product_variants
  for each row execute function public.touch_updated_at();

-- Inventory audit trail: every stock change (online sale, walk-in sale, restock)
create table public.inventory_movements (
  id                  bigint generated always as identity primary key,
  product_variant_id  uuid not null references public.product_variants (id) on delete cascade,
  delta               int  not null,
  reason              text not null check (reason in ('online_sale', 'walk_in_sale', 'restock', 'adjustment', 'reservation_release', 'order_cancelled')),
  order_id            uuid,
  actor_id            uuid references auth.users (id) on delete set null,
  created_at          timestamptz not null default now()
);
create index inventory_movements_variant_idx on public.inventory_movements (product_variant_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Outfit bundles ("Shop the Look")
-- ---------------------------------------------------------------------------
create table public.outfit_bundles (
  id                   uuid primary key default gen_random_uuid(),
  title                text not null,
  description          text not null default '',
  cover_image          text,
  product_ids          uuid[] not null check (cardinality(product_ids) between 2 and 8),
  discount_percentage  numeric(5,2) not null default 0 check (discount_percentage >= 0 and discount_percentage <= 50),
  is_active            boolean not null default true,
  created_at           timestamptz not null default now()
);
create index outfit_bundles_products_idx on public.outfit_bundles using gin (product_ids);

-- ---------------------------------------------------------------------------
-- Persistent cart (synced across web + Android because it lives server-side)
-- ---------------------------------------------------------------------------
create table public.cart_items (
  user_id             uuid not null references auth.users (id) on delete cascade,
  product_variant_id  uuid not null references public.product_variants (id) on delete cascade,
  quantity            int  not null check (quantity between 1 and 20),
  bundle_id           uuid references public.outfit_bundles (id) on delete set null,
  added_at            timestamptz not null default now(),
  primary key (user_id, product_variant_id)
);

-- ---------------------------------------------------------------------------
-- Orders
-- ---------------------------------------------------------------------------
create sequence public.order_number_seq start 10001;

create table public.orders (
  id                      uuid primary key default gen_random_uuid(),
  order_number            text not null unique default ('WV' || nextval('public.order_number_seq')),
  user_id                 uuid not null references auth.users (id) on delete restrict,
  customer_name           text not null,
  customer_phone          text not null check (customer_phone ~ '^254[17]\d{8}$'),
  fulfillment_type        public.fulfillment_type not null,
  delivery_zone           text,
  delivery_zone_id        uuid references public.delivery_zones (id) on delete set null,
  delivery_address        text,
  delivery_notes          text,
  subtotal_kes            int not null check (subtotal_kes >= 0),
  discount_kes            int not null default 0 check (discount_kes >= 0),
  delivery_fee_kes        int not null default 0 check (delivery_fee_kes >= 0),
  total_amount_kes        int not null check (total_amount_kes >= 0),
  -- How much must be paid online before the order is confirmed:
  -- = total for delivery/pickup, = deposit for reserve_try_on (may be 0).
  amount_due_online_kes   int not null check (amount_due_online_kes >= 0),
  amount_paid_kes         int not null default 0 check (amount_paid_kes >= 0),
  payment_status          public.payment_status not null default 'pending',
  mpesa_receipt_number    text,
  pickup_qr_code          text unique,       -- opaque random token encoded in the QR
  pickup_pin              text check (pickup_pin is null or pickup_pin ~ '^\d{6}$'),
  order_status            public.order_status not null default 'pending_payment',
  reservation_expires_at  timestamptz,
  stock_committed         boolean not null default false,
  stock_issue             boolean not null default false,  -- paid but stock ran out (needs admin refund/swap)
  paid_at                 timestamptz,
  completed_at            timestamptz,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now(),
  constraint delivery_requires_zone check (
    fulfillment_type <> 'delivery' or (delivery_zone_id is not null and delivery_address is not null)
  ),
  constraint total_consistent check (total_amount_kes = subtotal_kes - discount_kes + delivery_fee_kes)
);
create index orders_user_idx on public.orders (user_id, created_at desc);
create index orders_status_idx on public.orders (order_status, fulfillment_type);
create index orders_created_idx on public.orders (created_at desc);
-- A PIN only needs to be unique among orders that can still be collected.
create unique index orders_active_pin_uidx on public.orders (pickup_pin)
  where pickup_pin is not null and order_status in ('confirmed', 'ready_for_pickup');
create trigger orders_touch before update on public.orders
  for each row execute function public.touch_updated_at();

create table public.order_items (
  id                  uuid primary key default gen_random_uuid(),
  order_id            uuid not null references public.orders (id) on delete cascade,
  product_variant_id  uuid not null references public.product_variants (id) on delete restrict,
  quantity            int  not null check (quantity between 1 and 20),
  unit_price_kes      int  not null check (unit_price_kes >= 0),
  -- Snapshots so receipts stay correct even if the product is later edited
  product_name        text not null,
  size                text not null,
  color               text not null,
  image_url           text,
  bundle_id           uuid references public.outfit_bundles (id) on delete set null
);
create index order_items_order_idx on public.order_items (order_id);
create index order_items_variant_idx on public.order_items (product_variant_id);

create table public.order_status_history (
  id          bigint generated always as identity primary key,
  order_id    uuid not null references public.orders (id) on delete cascade,
  status      public.order_status not null,
  note        text,
  changed_by  uuid references auth.users (id) on delete set null,
  created_at  timestamptz not null default now()
);
create index order_status_history_order_idx on public.order_status_history (order_id, created_at);

-- ---------------------------------------------------------------------------
-- M-Pesa transaction log (one row per STK Push attempt)
-- ---------------------------------------------------------------------------
create table public.mpesa_transactions (
  id                    uuid primary key default gen_random_uuid(),
  order_id              uuid not null references public.orders (id) on delete cascade,
  purpose               public.payment_purpose not null,
  phone_number          text not null check (phone_number ~ '^254[17]\d{8}$'),
  amount_kes            int  not null check (amount_kes > 0),
  merchant_request_id   text,
  checkout_request_id   text unique,
  status                public.mpesa_txn_status not null default 'initiated',
  result_code           int,
  result_desc           text,
  mpesa_receipt_number  text unique,
  transaction_date      timestamptz,
  raw_callback          jsonb,
  callback_ip           text,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);
create index mpesa_transactions_order_idx on public.mpesa_transactions (order_id, created_at desc);
create index mpesa_transactions_status_idx on public.mpesa_transactions (status, created_at);
create trigger mpesa_transactions_touch before update on public.mpesa_transactions
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Restock alerts
-- ---------------------------------------------------------------------------
create table public.restock_alerts (
  id                  uuid primary key default gen_random_uuid(),
  product_variant_id  uuid not null references public.product_variants (id) on delete cascade,
  phone_number        text not null check (phone_number ~ '^254[17]\d{8}$'),
  notified            boolean not null default false,
  notified_at         timestamptz,
  created_at          timestamptz not null default now()
);
-- One pending alert per phone per variant
create unique index restock_alerts_pending_uidx on public.restock_alerts (product_variant_id, phone_number)
  where not notified;

-- ---------------------------------------------------------------------------
-- Notification log (WhatsApp / SMS / push) + device tokens for push
-- ---------------------------------------------------------------------------
create table public.notifications_log (
  id                 bigint generated always as identity primary key,
  channel            text not null check (channel in ('whatsapp', 'sms', 'push')),
  recipient          text not null,
  template           text not null,
  body               text not null,
  order_id           uuid references public.orders (id) on delete set null,
  success            boolean not null,
  provider_response  jsonb,
  created_at         timestamptz not null default now()
);
create index notifications_log_order_idx on public.notifications_log (order_id);

create table public.device_tokens (
  token       text primary key,
  user_id     uuid not null references auth.users (id) on delete cascade,
  platform    text not null check (platform in ('android', 'ios', 'web')),
  updated_at  timestamptz not null default now()
);
create index device_tokens_user_idx on public.device_tokens (user_id);
