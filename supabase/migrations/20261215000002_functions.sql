-- =============================================================================
-- Business logic in the database.
--
-- Anything that touches money or stock runs here, inside a single transaction
-- with row locks, so the client can never set its own prices and two buyers can
-- never both take the last unit. Functions callable by customers are
-- SECURITY DEFINER and derive identity from auth.uid(), never from arguments.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Identity helpers
-- ---------------------------------------------------------------------------
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (select 1 from public.users where id = auth.uid() and role = 'admin');
$$;

create or replace function public.assert_admin()
returns void
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN' using errcode = '42501', hint = 'Admin role required';
  end if;
end;
$$;

-- Mirror auth.users into public.users
create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.users (id, email, full_name, phone_number, is_guest)
  values (
    new.id,
    new.email,
    nullif(new.raw_user_meta_data ->> 'full_name', ''),
    public.normalize_ke_phone(new.raw_user_meta_data ->> 'phone'),
    coalesce(new.is_anonymous, false)
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_auth_user();

-- When a guest upgrades (adds email/password) keep the profile in sync.
create or replace function public.handle_auth_user_updated()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update public.users
     set email = new.email,
         is_guest = coalesce(new.is_anonymous, false),
         full_name = coalesce(full_name, nullif(new.raw_user_meta_data ->> 'full_name', ''))
   where id = new.id;
  return new;
end;
$$;

create trigger on_auth_user_updated
  after update of email, is_anonymous on auth.users
  for each row execute function public.handle_auth_user_updated();

-- Customers may edit their own profile but never their role.
create or replace function public.prevent_role_escalation()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if new.role is distinct from old.role
     and current_user in ('authenticated', 'anon')
     and not public.is_admin() then
    raise exception 'FORBIDDEN' using errcode = '42501', hint = 'Role changes require an admin';
  end if;
  if current_user in ('authenticated', 'anon')
     and (new.id is distinct from old.id or new.is_guest is distinct from old.is_guest) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if new.phone_number is not null then
    new.phone_number := coalesce(public.normalize_ke_phone(new.phone_number), new.phone_number);
  end if;
  return new;
end;
$$;

create trigger users_prevent_role_escalation
  before update on public.users
  for each row execute function public.prevent_role_escalation();

-- ---------------------------------------------------------------------------
-- Internal: random pickup credentials (crypto-grade randomness via pgcrypto)
-- ---------------------------------------------------------------------------
create or replace function public.issue_pickup_credentials(p_order_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  b bytea;
  pin text;
  attempts int := 0;
begin
  loop
    attempts := attempts + 1;
    b := extensions.gen_random_bytes(4);
    pin := lpad((((get_byte(b, 0)::bigint << 24) | (get_byte(b, 1) << 16) | (get_byte(b, 2) << 8) | get_byte(b, 3)) % 1000000)::text, 6, '0');
    begin
      update public.orders
         set pickup_pin = pin,
             pickup_qr_code = coalesce(pickup_qr_code, encode(extensions.gen_random_bytes(18), 'hex'))
       where id = p_order_id;
      return;
    exception when unique_violation then
      if attempts >= 15 then
        raise;
      end if;
    end;
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Internal: commit / release stock for an order (row-locked, all-or-nothing)
-- Returns true when stock was committed, false when any line is short
-- (the order is then flagged stock_issue for the admin to resolve).
-- ---------------------------------------------------------------------------
create or replace function public.commit_order_stock(p_order_id uuid, p_actor uuid default null)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  r record;
  v_stock int;
  v_short boolean := false;
begin
  if (select stock_committed from public.orders where id = p_order_id) then
    return true;
  end if;

  -- Lock variant rows in a deterministic order to avoid deadlocks.
  for r in
    select product_variant_id, sum(quantity)::int as qty
      from public.order_items where order_id = p_order_id
     group by product_variant_id
     order by product_variant_id
  loop
    select stock_quantity into v_stock from public.product_variants where id = r.product_variant_id for update;
    if v_stock is null or v_stock < r.qty then
      v_short := true;
    end if;
  end loop;

  if v_short then
    update public.orders set stock_issue = true where id = p_order_id;
    return false;
  end if;

  for r in
    select product_variant_id, sum(quantity)::int as qty
      from public.order_items where order_id = p_order_id
     group by product_variant_id
  loop
    update public.product_variants set stock_quantity = stock_quantity - r.qty where id = r.product_variant_id;
    insert into public.inventory_movements (product_variant_id, delta, reason, order_id, actor_id)
    values (r.product_variant_id, -r.qty, 'online_sale', p_order_id, p_actor);
  end loop;

  update public.orders set stock_committed = true, stock_issue = false where id = p_order_id;
  return true;
end;
$$;

create or replace function public.release_order_stock(p_order_id uuid, p_reason text, p_actor uuid default null)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  r record;
begin
  if not coalesce((select stock_committed from public.orders where id = p_order_id for update), false) then
    return;
  end if;
  for r in
    select product_variant_id, sum(quantity)::int as qty
      from public.order_items where order_id = p_order_id
     group by product_variant_id
     order by product_variant_id
  loop
    update public.product_variants set stock_quantity = stock_quantity + r.qty where id = r.product_variant_id;
    insert into public.inventory_movements (product_variant_id, delta, reason, order_id, actor_id)
    values (r.product_variant_id, r.qty, p_reason, p_order_id, p_actor);
  end loop;
  update public.orders set stock_committed = false where id = p_order_id;
end;
$$;

-- Moves an order into "confirmed" once the online amount is covered.
create or replace function public.confirm_order(p_order_id uuid, p_note text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  o public.orders;
  v_hours int;
begin
  select * into o from public.orders where id = p_order_id for update;
  perform public.commit_order_stock(p_order_id);

  select reservation_hours into v_hours from public.store_settings where id = 1;

  update public.orders
     set order_status = 'confirmed',
         paid_at = case when amount_paid_kes > 0 then coalesce(paid_at, now()) else paid_at end,
         reservation_expires_at = case when o.fulfillment_type = 'reserve_try_on'
                                       then now() + make_interval(hours => v_hours) else null end
   where id = p_order_id;

  if o.fulfillment_type in ('pickup', 'reserve_try_on') then
    perform public.issue_pickup_credentials(p_order_id);
  end if;

  insert into public.order_status_history (order_id, status, note) values (p_order_id, 'confirmed', p_note);

  -- The order now owns these items; drop them from the customer's cart.
  delete from public.cart_items c
   using public.order_items oi
   where oi.order_id = p_order_id
     and c.user_id = o.user_id
     and c.product_variant_id = oi.product_variant_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- place_order — the ONLY way a customer creates an order.
-- Prices, discounts, delivery fees and deposits are computed here from the
-- database; the client only says *what* it wants, never *how much* it costs.
--
-- p_items: [{ "variant_id": uuid, "quantity": int, "bundle_id": uuid|null }, ...]
-- ---------------------------------------------------------------------------
create or replace function public.place_order(
  p_items             jsonb,
  p_fulfillment       public.fulfillment_type,
  p_customer_name     text,
  p_customer_phone    text,
  p_delivery_zone_id  uuid default null,
  p_delivery_address  text default null,
  p_delivery_notes    text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid        uuid := auth.uid();
  v_phone      text := public.normalize_ke_phone(p_customer_phone);
  v_name       text := btrim(coalesce(p_customer_name, ''));
  v_settings   public.store_settings;
  v_zone       public.delivery_zones;
  v_subtotal   int := 0;
  v_discount   int := 0;
  v_fee        int := 0;
  v_total      int;
  v_due        int;
  v_order_id   uuid;
  v_order_no   text;
  v_recent     int;
  r            record;
  b            record;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = '28000';
  end if;
  if v_phone is null then
    raise exception 'INVALID_PHONE' using hint = 'Use a Kenyan mobile number like 0712345678 or 0112345678';
  end if;
  if length(v_name) < 2 or length(v_name) > 80 then
    raise exception 'INVALID_NAME';
  end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 or jsonb_array_length(p_items) > 30 then
    raise exception 'INVALID_CART';
  end if;

  -- Abuse guard: at most 5 unpaid orders per customer per hour.
  select count(*) into v_recent from public.orders
   where user_id = v_uid and order_status = 'pending_payment' and created_at > now() - interval '1 hour';
  if v_recent >= 5 then
    raise exception 'TOO_MANY_PENDING_ORDERS';
  end if;

  select * into v_settings from public.store_settings where id = 1;

  -- Normalise the requested lines (merge duplicate variants) into a temp table.
  create temporary table if not exists _cart_lines (
    variant_id uuid primary key,
    quantity int not null,
    bundle_id uuid,
    product_id uuid,
    unit_price int,
    product_name text,
    size text,
    color text,
    image_url text,
    stock int
  ) on commit drop;
  truncate _cart_lines;

  insert into _cart_lines (variant_id, quantity, bundle_id)
  select (e ->> 'variant_id')::uuid,
         sum(greatest(1, least(20, coalesce((e ->> 'quantity')::int, 1)))),
         (array_agg(nullif(e ->> 'bundle_id', '')::uuid))[1]
    from jsonb_array_elements(p_items) e
   group by (e ->> 'variant_id')::uuid;

  update _cart_lines l
     set product_id = p.id,
         unit_price = p.price_kes,
         product_name = p.name,
         size = v.size,
         color = v.color,
         image_url = p.images[1],
         stock = v.stock_quantity
    from public.product_variants v
    join public.products p on p.id = v.product_id and p.is_active
   where v.id = l.variant_id;

  if exists (select 1 from _cart_lines where product_id is null) then
    raise exception 'PRODUCT_UNAVAILABLE';
  end if;
  if exists (select 1 from _cart_lines where quantity > 20) then
    raise exception 'INVALID_CART';
  end if;
  for r in select * from _cart_lines where stock < quantity loop
    raise exception 'INSUFFICIENT_STOCK' using detail = r.variant_id::text,
      hint = format('Only %s left of %s (%s / %s)', r.stock, r.product_name, r.size, r.color);
  end loop;

  select coalesce(sum(unit_price * quantity), 0) into v_subtotal from _cart_lines;

  -- Bundle discount: only when EVERY product of the bundle is in the cart
  -- tagged with that bundle. Otherwise the tag is silently dropped.
  for b in
    select ob.* from public.outfit_bundles ob
     where ob.is_active and ob.id in (select distinct bundle_id from _cart_lines where bundle_id is not null)
  loop
    if (select count(distinct product_id) from _cart_lines
         where bundle_id = b.id and product_id = any (b.product_ids)) = cardinality(b.product_ids) then
      v_discount := v_discount + floor(
        (select sum(unit_price * quantity) from _cart_lines where bundle_id = b.id and product_id = any (b.product_ids))
        * b.discount_percentage / 100.0)::int;
    else
      update _cart_lines set bundle_id = null where bundle_id = b.id;
    end if;
  end loop;
  update _cart_lines set bundle_id = null
   where bundle_id is not null
     and bundle_id not in (select id from public.outfit_bundles where is_active);

  if p_fulfillment = 'delivery' then
    select * into v_zone from public.delivery_zones where id = p_delivery_zone_id and is_active;
    if v_zone.id is null then
      raise exception 'INVALID_DELIVERY_ZONE';
    end if;
    if length(btrim(coalesce(p_delivery_address, ''))) < 5 then
      raise exception 'INVALID_DELIVERY_ADDRESS';
    end if;
    v_fee := v_zone.fee_kes;
  end if;

  v_total := v_subtotal - v_discount + v_fee;

  v_due := case
    when p_fulfillment <> 'reserve_try_on' then v_total
    when v_settings.reservation_deposit_type = 'fixed' then least(v_settings.reservation_deposit_value, v_total)
    when v_settings.reservation_deposit_type = 'percent' then least(v_total, ceil(v_total * v_settings.reservation_deposit_value / 100.0)::int)
    else 0
  end;

  insert into public.orders (
    user_id, customer_name, customer_phone, fulfillment_type,
    delivery_zone, delivery_zone_id, delivery_address, delivery_notes,
    subtotal_kes, discount_kes, delivery_fee_kes, total_amount_kes, amount_due_online_kes
  ) values (
    v_uid, v_name, v_phone, p_fulfillment,
    case when p_fulfillment = 'delivery' then v_zone.name end,
    case when p_fulfillment = 'delivery' then v_zone.id end,
    case when p_fulfillment = 'delivery' then btrim(p_delivery_address) end,
    nullif(btrim(coalesce(p_delivery_notes, '')), ''),
    v_subtotal, v_discount, v_fee, v_total, v_due
  )
  returning id, order_number into v_order_id, v_order_no;

  insert into public.order_items (order_id, product_variant_id, quantity, unit_price_kes, product_name, size, color, image_url, bundle_id)
  select v_order_id, variant_id, quantity, unit_price, product_name, size, color, image_url, bundle_id
    from _cart_lines;

  insert into public.order_status_history (order_id, status, note, changed_by)
  values (v_order_id, 'pending_payment', 'Order placed', v_uid);

  -- Save the phone on the profile for next time.
  update public.users set phone_number = coalesce(phone_number, v_phone), full_name = coalesce(full_name, v_name)
   where id = v_uid;

  -- Free reservation: nothing to pay online, confirm right away.
  if v_due = 0 then
    perform public.confirm_order(v_order_id, 'Reservation confirmed (no deposit required)');
  end if;

  return jsonb_build_object(
    'order_id', v_order_id,
    'order_number', v_order_no,
    'subtotal_kes', v_subtotal,
    'discount_kes', v_discount,
    'delivery_fee_kes', v_fee,
    'total_amount_kes', v_total,
    'amount_due_online_kes', v_due,
    'requires_payment', v_due > 0
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Quote (no side effects) — lets checkout display server-truth totals.
-- ---------------------------------------------------------------------------
create or replace function public.quote_order(
  p_items jsonb,
  p_fulfillment public.fulfillment_type,
  p_delivery_zone_id uuid default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_settings public.store_settings;
  v_subtotal int := 0;
  v_discount int := 0;
  v_fee int := 0;
  v_total int;
  v_due int;
  b record;
  v_lines jsonb;
begin
  select * into v_settings from public.store_settings where id = 1;

  with req as (
    select (e ->> 'variant_id')::uuid as variant_id,
           greatest(1, least(20, coalesce((e ->> 'quantity')::int, 1))) as quantity,
           nullif(e ->> 'bundle_id', '')::uuid as bundle_id
      from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) e
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'variant_id', req.variant_id, 'quantity', req.quantity, 'bundle_id', req.bundle_id,
           'product_id', p.id, 'unit_price', p.price_kes, 'stock', v.stock_quantity)), '[]'::jsonb)
    into v_lines
    from req
    join public.product_variants v on v.id = req.variant_id
    join public.products p on p.id = v.product_id and p.is_active;

  select coalesce(sum((l ->> 'unit_price')::int * (l ->> 'quantity')::int), 0)
    into v_subtotal from jsonb_array_elements(v_lines) l;

  for b in
    select ob.* from public.outfit_bundles ob
     where ob.is_active
       and ob.id in (select (l ->> 'bundle_id')::uuid from jsonb_array_elements(v_lines) l where l ->> 'bundle_id' is not null)
  loop
    if (select count(distinct (l ->> 'product_id')::uuid) from jsonb_array_elements(v_lines) l
         where (l ->> 'bundle_id')::uuid = b.id and (l ->> 'product_id')::uuid = any (b.product_ids)) = cardinality(b.product_ids) then
      v_discount := v_discount + floor(
        (select sum((l ->> 'unit_price')::int * (l ->> 'quantity')::int) from jsonb_array_elements(v_lines) l
          where (l ->> 'bundle_id')::uuid = b.id and (l ->> 'product_id')::uuid = any (b.product_ids))
        * b.discount_percentage / 100.0)::int;
    end if;
  end loop;

  if p_fulfillment = 'delivery' and p_delivery_zone_id is not null then
    select coalesce((select fee_kes from public.delivery_zones where id = p_delivery_zone_id and is_active), 0) into v_fee;
  end if;

  v_total := v_subtotal - v_discount + v_fee;
  v_due := case
    when p_fulfillment <> 'reserve_try_on' then v_total
    when v_settings.reservation_deposit_type = 'fixed' then least(v_settings.reservation_deposit_value, v_total)
    when v_settings.reservation_deposit_type = 'percent' then least(v_total, ceil(v_total * v_settings.reservation_deposit_value / 100.0)::int)
    else 0
  end;

  return jsonb_build_object(
    'subtotal_kes', v_subtotal,
    'discount_kes', v_discount,
    'delivery_fee_kes', v_fee,
    'total_amount_kes', v_total,
    'amount_due_online_kes', v_due,
    'lines', v_lines
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- M-Pesa: register an STK attempt (service role only — called by Edge Function
-- after Daraja accepts the push request).
-- ---------------------------------------------------------------------------
create or replace function public.record_stk_request(
  p_order_id uuid,
  p_purpose public.payment_purpose,
  p_phone text,
  p_amount int,
  p_merchant_request_id text,
  p_checkout_request_id text
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_id uuid;
begin
  insert into public.mpesa_transactions (order_id, purpose, phone_number, amount_kes, merchant_request_id, checkout_request_id)
  values (p_order_id, p_purpose, p_phone, p_amount, p_merchant_request_id, p_checkout_request_id)
  returning id into v_id;
  -- A fresh attempt clears a previous 'failed' flag so the UI shows "waiting".
  update public.orders set payment_status = case when amount_paid_kes > 0 then 'partial'::public.payment_status else 'pending'::public.payment_status end
   where id = p_order_id and payment_status = 'failed';
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- M-Pesa: apply a callback / STK query result. Idempotent & replay-safe:
--   * the transaction row is locked; only an 'initiated' row can change,
--   * a receipt number can only ever be credited once (unique constraint),
--   * the credited amount is the amount WE requested, capped by what M-Pesa
--     reports, so a forged larger amount can never over-credit an order.
-- ---------------------------------------------------------------------------
create or replace function public.apply_mpesa_result(
  p_checkout_request_id text,
  p_result_code int,
  p_result_desc text,
  p_receipt text default null,
  p_amount int default null,
  p_phone text default null,
  p_transaction_date timestamptz default null,
  p_raw jsonb default null,
  p_ip text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  t public.mpesa_transactions;
  o public.orders;
  v_credit int;
  v_new_status public.mpesa_txn_status;
  v_newly_confirmed boolean := false;
begin
  select * into t from public.mpesa_transactions where checkout_request_id = p_checkout_request_id for update;
  if t.id is null then
    return jsonb_build_object('outcome', 'unknown_request');
  end if;
  if t.status <> 'initiated' then
    -- A payment confirmed earlier through STK Query has no receipt yet; the
    -- late callback carries it, so backfill (never re-credit).
    if t.status = 'success' and t.mpesa_receipt_number is null and p_result_code = 0
       and p_receipt ~ '^[A-Z0-9]{10}$'
       and not exists (select 1 from public.mpesa_transactions where mpesa_receipt_number = p_receipt) then
      update public.mpesa_transactions
         set mpesa_receipt_number = p_receipt,
             transaction_date = coalesce(p_transaction_date, transaction_date),
             raw_callback = coalesce(p_raw, raw_callback), callback_ip = coalesce(p_ip, callback_ip)
       where id = t.id;
      update public.orders set mpesa_receipt_number = p_receipt where id = t.order_id and mpesa_receipt_number is null;
      return jsonb_build_object('outcome', 'receipt_backfilled', 'order_id', t.order_id, 'receipt', p_receipt);
    end if;
    return jsonb_build_object('outcome', 'duplicate', 'order_id', t.order_id, 'status', t.status);
  end if;

  select * into o from public.orders where id = t.order_id for update;

  if p_result_code <> 0 then
    v_new_status := case p_result_code
      when 1032 then 'cancelled'::public.mpesa_txn_status   -- user cancelled the prompt
      when 1037 then 'timeout'::public.mpesa_txn_status     -- phone unreachable / no PIN entered
      else 'failed'::public.mpesa_txn_status end;
    update public.mpesa_transactions
       set status = v_new_status, result_code = p_result_code, result_desc = p_result_desc,
           raw_callback = coalesce(p_raw, raw_callback), callback_ip = coalesce(p_ip, callback_ip)
     where id = t.id;
    if o.payment_status in ('pending', 'partial') and o.amount_paid_kes = 0 then
      update public.orders set payment_status = 'failed' where id = o.id;
    end if;
    return jsonb_build_object('outcome', 'failed', 'order_id', o.id, 'status', v_new_status,
                              'result_code', p_result_code, 'result_desc', p_result_desc);
  end if;

  -- Success path
  -- p_receipt may be NULL only when success was confirmed through STK Query
  -- (Daraja's query API does not return the receipt number).
  if p_receipt is not null and p_receipt !~ '^[A-Z0-9]{10}$' then
    raise exception 'INVALID_RECEIPT';
  end if;
  if p_receipt is not null and exists (select 1 from public.mpesa_transactions where mpesa_receipt_number = p_receipt) then
    -- Same receipt replayed against a different request: refuse to double-credit.
    update public.mpesa_transactions
       set status = 'failed', result_code = -1, result_desc = 'Duplicate receipt rejected', raw_callback = p_raw
     where id = t.id;
    return jsonb_build_object('outcome', 'duplicate_receipt', 'order_id', o.id);
  end if;

  v_credit := least(t.amount_kes, coalesce(p_amount, t.amount_kes));

  update public.mpesa_transactions
     set status = 'success', result_code = 0, result_desc = p_result_desc,
         mpesa_receipt_number = p_receipt, transaction_date = coalesce(p_transaction_date, now()),
         amount_kes = v_credit, raw_callback = coalesce(p_raw, raw_callback), callback_ip = coalesce(p_ip, callback_ip)
   where id = t.id;

  update public.orders
     set amount_paid_kes = amount_paid_kes + v_credit,
         mpesa_receipt_number = coalesce(p_receipt, mpesa_receipt_number),
         payment_status = case when amount_paid_kes + v_credit >= total_amount_kes then 'paid'::public.payment_status else 'partial'::public.payment_status end
   where id = o.id
  returning * into o;

  if o.order_status in ('pending_payment', 'expired') and o.amount_paid_kes >= o.amount_due_online_kes then
    perform public.confirm_order(o.id, format('M-Pesa payment received: %s (KES %s)', coalesce(p_receipt, 'receipt pending'), v_credit));
    v_newly_confirmed := true;
  else
    insert into public.order_status_history (order_id, status, note)
    values (o.id, o.order_status, format('M-Pesa payment received: %s (KES %s)', coalesce(p_receipt, 'receipt pending'), v_credit));
  end if;

  select * into o from public.orders where id = o.id;
  return jsonb_build_object(
    'outcome', 'success',
    'order_id', o.id,
    'order_number', o.order_number,
    'receipt', p_receipt,
    'amount_kes', v_credit,
    'purpose', t.purpose,
    'newly_confirmed', v_newly_confirmed,
    'stock_issue', o.stock_issue
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Sweeper: expire unpaid orders and lapsed reservations (called by pg_cron
-- and by the reservation-sweeper Edge Function).
-- ---------------------------------------------------------------------------
create or replace function public.expire_stale_orders()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_ttl int;
  v_unpaid int := 0;
  v_reservations uuid[] := '{}';
  r record;
begin
  select unpaid_order_ttl_minutes into v_ttl from public.store_settings where id = 1;

  -- Unpaid orders (no stock was taken, so nothing to release). Skip any with an
  -- STK prompt still in flight so a late PIN entry is not lost.
  for r in
    select o.id from public.orders o
     where o.order_status = 'pending_payment'
       and o.created_at < now() - make_interval(mins => v_ttl)
       and not exists (select 1 from public.mpesa_transactions t
                        where t.order_id = o.id and t.status = 'initiated'
                          and t.created_at > now() - interval '5 minutes')
     for update skip locked
  loop
    update public.orders set order_status = 'expired' where id = r.id;
    insert into public.order_status_history (order_id, status, note) values (r.id, 'expired', 'Payment not received in time');
    v_unpaid := v_unpaid + 1;
  end loop;

  -- Reservations past their hold window: release the held stock.
  for r in
    select o.id from public.orders o
     where o.fulfillment_type = 'reserve_try_on'
       and o.order_status in ('confirmed', 'ready_for_pickup')
       and o.reservation_expires_at < now()
     for update skip locked
  loop
    perform public.release_order_stock(r.id, 'reservation_release');
    update public.orders set order_status = 'expired' where id = r.id;
    insert into public.order_status_history (order_id, status, note)
    values (r.id, 'expired', 'Reservation window ended; items returned to stock');
    v_reservations := v_reservations || r.id;
  end loop;

  return jsonb_build_object('expired_unpaid', v_unpaid, 'expired_reservations', to_jsonb(v_reservations));
end;
$$;

-- ---------------------------------------------------------------------------
-- Restock alerts (anyone, incl. logged-out visitors)
-- ---------------------------------------------------------------------------
create or replace function public.request_restock_alert(p_variant_id uuid, p_phone text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_phone text := public.normalize_ke_phone(p_phone);
  v_stock int;
begin
  if v_phone is null then
    raise exception 'INVALID_PHONE';
  end if;
  select stock_quantity into v_stock from public.product_variants where id = p_variant_id;
  if v_stock is null then
    raise exception 'PRODUCT_UNAVAILABLE';
  end if;
  if v_stock > 0 then
    raise exception 'IN_STOCK';
  end if;
  if (select count(*) from public.restock_alerts where phone_number = v_phone and not notified) >= 20 then
    raise exception 'TOO_MANY_ALERTS';
  end if;
  insert into public.restock_alerts (product_variant_id, phone_number)
  values (p_variant_id, v_phone)
  on conflict (product_variant_id, phone_number) where not notified do nothing;
  return jsonb_build_object('ok', true, 'phone', v_phone);
end;
$$;

-- ---------------------------------------------------------------------------
-- Admin: inventory
-- ---------------------------------------------------------------------------
create or replace function public.admin_adjust_stock(p_variant_id uuid, p_delta int, p_reason text default 'adjustment')
returns int
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_new int;
begin
  perform public.assert_admin();
  if p_reason not in ('walk_in_sale', 'restock', 'adjustment') then
    raise exception 'INVALID_REASON';
  end if;
  update public.product_variants
     set stock_quantity = stock_quantity + p_delta
   where id = p_variant_id
  returning stock_quantity into v_new;
  if v_new is null then
    raise exception 'PRODUCT_UNAVAILABLE';
  end if;
  insert into public.inventory_movements (product_variant_id, delta, reason, actor_id)
  values (p_variant_id, p_delta, p_reason, auth.uid());
  return v_new;
exception when check_violation then
  raise exception 'STOCK_CANNOT_BE_NEGATIVE';
end;
$$;

create or replace function public.admin_set_stock(p_variant_id uuid, p_quantity int)
returns int
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_old int;
begin
  perform public.assert_admin();
  if p_quantity < 0 then
    raise exception 'STOCK_CANNOT_BE_NEGATIVE';
  end if;
  select stock_quantity into v_old from public.product_variants where id = p_variant_id for update;
  if v_old is null then
    raise exception 'PRODUCT_UNAVAILABLE';
  end if;
  if v_old <> p_quantity then
    update public.product_variants set stock_quantity = p_quantity where id = p_variant_id;
    insert into public.inventory_movements (product_variant_id, delta, reason, actor_id)
    values (p_variant_id, p_quantity - v_old, case when p_quantity > v_old then 'restock' else 'adjustment' end, auth.uid());
  end if;
  return p_quantity;
end;
$$;

-- ---------------------------------------------------------------------------
-- Admin: order workflow
-- ---------------------------------------------------------------------------
create or replace function public.admin_update_order_status(p_order_id uuid, p_status public.order_status, p_note text default null)
returns public.orders
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  o public.orders;
  ok boolean;
begin
  perform public.assert_admin();
  select * into o from public.orders where id = p_order_id for update;
  if o.id is null then
    raise exception 'ORDER_NOT_FOUND';
  end if;

  ok := case
    when o.order_status = 'pending_payment' then p_status = 'cancelled'
    when o.order_status = 'confirmed' then
      (p_status = 'ready_for_pickup' and o.fulfillment_type in ('pickup', 'reserve_try_on'))
      or (p_status = 'out_for_delivery' and o.fulfillment_type = 'delivery')
      or p_status = 'cancelled'
    when o.order_status = 'ready_for_pickup' then p_status = 'cancelled'   -- completion goes through admin_complete_pickup
    when o.order_status = 'out_for_delivery' then p_status in ('completed', 'cancelled')
    else false
  end;
  if not ok then
    raise exception 'INVALID_STATUS_TRANSITION' using hint = format('%s -> %s', o.order_status, p_status);
  end if;

  if p_status = 'cancelled' then
    perform public.release_order_stock(o.id, 'order_cancelled', auth.uid());
  end if;

  update public.orders
     set order_status = p_status,
         completed_at = case when p_status = 'completed' then now() else completed_at end,
         -- cash-on-delivery balance (if any) is considered collected on completion
         payment_status = case when p_status = 'completed' then 'paid' else payment_status end,
         amount_paid_kes = case when p_status = 'completed' then greatest(amount_paid_kes, total_amount_kes) else amount_paid_kes end
   where id = o.id
  returning * into o;

  insert into public.order_status_history (order_id, status, note, changed_by) values (o.id, p_status, p_note, auth.uid());
  return o;
end;
$$;

-- Find a collectable order by scanned QR payload, raw token or 6-digit PIN.
create or replace function public.admin_lookup_pickup(p_code text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_code text := btrim(coalesce(p_code, ''));
  o public.orders;
begin
  perform public.assert_admin();
  v_code := regexp_replace(v_code, '^WAMAIKO-PICKUP:', '', 'i');

  if v_code ~ '^\d{6}$' then
    select * into o from public.orders
     where pickup_pin = v_code and order_status in ('confirmed', 'ready_for_pickup')
     limit 1;
  elsif v_code ~ '^[0-9a-f]{36}$' then
    select * into o from public.orders where pickup_qr_code = v_code;
  end if;

  if o.id is null then
    return jsonb_build_object('found', false);
  end if;

  return jsonb_build_object(
    'found', true,
    'order', to_jsonb(o),
    'balance_due_kes', greatest(0, o.total_amount_kes - o.amount_paid_kes),
    'collectable', o.order_status in ('confirmed', 'ready_for_pickup'),
    'items', (select coalesce(jsonb_agg(to_jsonb(oi) order by oi.product_name), '[]'::jsonb)
                from public.order_items oi where oi.order_id = o.id)
  );
end;
$$;

create or replace function public.admin_complete_pickup(
  p_order_id uuid,
  p_balance_collected_kes int default 0,
  p_payment_method text default 'cash'
)
returns public.orders
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  o public.orders;
  v_balance int;
begin
  perform public.assert_admin();
  select * into o from public.orders where id = p_order_id for update;
  if o.id is null then
    raise exception 'ORDER_NOT_FOUND';
  end if;
  if o.fulfillment_type not in ('pickup', 'reserve_try_on') or o.order_status not in ('confirmed', 'ready_for_pickup') then
    raise exception 'ORDER_NOT_COLLECTABLE';
  end if;
  if p_payment_method not in ('cash', 'mpesa_till', 'card', 'mpesa_stk') then
    raise exception 'INVALID_PAYMENT_METHOD';
  end if;

  v_balance := greatest(0, o.total_amount_kes - o.amount_paid_kes);
  if coalesce(p_balance_collected_kes, 0) < v_balance then
    raise exception 'BALANCE_DUE' using hint = format('KES %s still to collect', v_balance);
  end if;

  update public.orders
     set amount_paid_kes = amount_paid_kes + v_balance,
         payment_status = 'paid',
         order_status = 'completed',
         completed_at = now()
   where id = o.id
  returning * into o;

  insert into public.order_status_history (order_id, status, note, changed_by)
  values (o.id, 'completed',
          case when v_balance > 0 then format('Picked up · balance KES %s collected via %s', v_balance, p_payment_method)
               else 'Picked up at the shop' end,
          auth.uid());
  return o;
end;
$$;

-- ---------------------------------------------------------------------------
-- Admin: analytics (Africa/Nairobi calendar)
-- ---------------------------------------------------------------------------
create or replace function public.admin_revenue_series(p_from timestamptz, p_to timestamptz, p_bucket text default 'day')
returns table (bucket date, revenue_kes bigint, orders bigint)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
#variable_conflict use_column
begin
  perform public.assert_admin();
  if p_bucket not in ('day', 'week', 'month') then
    raise exception 'INVALID_BUCKET';
  end if;
  return query
  with buckets as (
    select generate_series(
             date_trunc(p_bucket, p_from at time zone 'Africa/Nairobi'),
             date_trunc(p_bucket, p_to at time zone 'Africa/Nairobi'),
             ('1 ' || p_bucket)::interval)::date as b
  ), sales as (
    select date_trunc(p_bucket, coalesce(o.paid_at, o.completed_at) at time zone 'Africa/Nairobi')::date as b,
           sum(o.amount_paid_kes)::bigint as rev,
           count(*)::bigint as n
      from public.orders o
     where o.amount_paid_kes > 0
       and o.order_status not in ('cancelled')
       and o.payment_status <> 'refunded'
       and coalesce(o.paid_at, o.completed_at) between p_from and p_to
     group by 1
  )
  select buckets.b, coalesce(sales.rev, 0), coalesce(sales.n, 0)
    from buckets left join sales on sales.b = buckets.b
   order by buckets.b;
end;
$$;

create or replace function public.admin_kpis(p_from timestamptz, p_to timestamptz)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_threshold int;
  result jsonb;
begin
  perform public.assert_admin();
  select low_stock_threshold into v_threshold from public.store_settings where id = 1;
  select jsonb_build_object(
    'revenue_kes', coalesce((select sum(amount_paid_kes) from public.orders
                              where amount_paid_kes > 0 and order_status <> 'cancelled' and payment_status <> 'refunded'
                                and coalesce(paid_at, completed_at) between p_from and p_to), 0),
    'paid_orders', (select count(*) from public.orders
                     where amount_paid_kes > 0 and order_status <> 'cancelled'
                       and coalesce(paid_at, completed_at) between p_from and p_to),
    'units_sold', coalesce((select sum(oi.quantity) from public.order_items oi join public.orders o on o.id = oi.order_id
                             where o.stock_committed and o.order_status <> 'cancelled'
                               and coalesce(o.paid_at, o.created_at) between p_from and p_to), 0),
    'needs_delivery', (select count(*) from public.orders where fulfillment_type = 'delivery' and order_status in ('confirmed', 'out_for_delivery')),
    'awaiting_pickup', (select count(*) from public.orders where fulfillment_type = 'pickup' and order_status in ('confirmed', 'ready_for_pickup')),
    'active_reservations', (select count(*) from public.orders where fulfillment_type = 'reserve_try_on' and order_status in ('confirmed', 'ready_for_pickup')),
    'stock_issues', (select count(*) from public.orders where stock_issue and order_status not in ('cancelled', 'completed')),
    'low_stock_variants', (select count(*) from public.product_variants v join public.products p on p.id = v.product_id
                            where p.is_active and v.stock_quantity <= v_threshold),
    'failed_payments', (select count(*) from public.mpesa_transactions where status in ('failed', 'cancelled', 'timeout')
                          and created_at between p_from and p_to)
  ) into result;
  return result;
end;
$$;

create or replace function public.admin_best_sellers(p_from timestamptz, p_to timestamptz, p_limit int default 10)
returns table (product_id uuid, name text, image_url text, units bigint, revenue_kes bigint)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
#variable_conflict use_column
begin
  perform public.assert_admin();
  return query
  select p.id, p.name, p.images[1], sum(oi.quantity)::bigint, sum(oi.quantity * oi.unit_price_kes)::bigint
    from public.order_items oi
    join public.orders o on o.id = oi.order_id
    join public.product_variants v on v.id = oi.product_variant_id
    join public.products p on p.id = v.product_id
   where o.stock_committed and o.order_status <> 'cancelled'
     and coalesce(o.paid_at, o.created_at) between p_from and p_to
   group by p.id, p.name, p.images[1]
   order by 4 desc, 5 desc
   limit greatest(1, least(p_limit, 50));
end;
$$;

create or replace function public.admin_low_stock()
returns table (variant_id uuid, product_id uuid, product_name text, size text, color text, stock_quantity int, image_url text, pending_alerts bigint)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
#variable_conflict use_column
declare
  v_threshold int;
begin
  perform public.assert_admin();
  select low_stock_threshold into v_threshold from public.store_settings where id = 1;
  return query
  select v.id, p.id, p.name, v.size, v.color, v.stock_quantity, p.images[1],
         (select count(*) from public.restock_alerts a where a.product_variant_id = v.id and not a.notified)
    from public.product_variants v
    join public.products p on p.id = v.product_id
   where p.is_active and v.stock_quantity <= v_threshold
   order by v.stock_quantity, p.name;
end;
$$;

-- ---------------------------------------------------------------------------
-- Function privileges: deny by default, grant explicitly.
-- ---------------------------------------------------------------------------
revoke execute on all functions in schema public from public, anon, authenticated;

grant execute on function public.normalize_ke_phone(text) to anon, authenticated;
grant execute on function public.is_admin() to anon, authenticated;
grant execute on function public.place_order(jsonb, public.fulfillment_type, text, text, uuid, text, text) to authenticated;
grant execute on function public.quote_order(jsonb, public.fulfillment_type, uuid) to anon, authenticated;
grant execute on function public.request_restock_alert(uuid, text) to anon, authenticated;
grant execute on function public.admin_adjust_stock(uuid, int, text) to authenticated;
grant execute on function public.admin_set_stock(uuid, int) to authenticated;
grant execute on function public.admin_update_order_status(uuid, public.order_status, text) to authenticated;
grant execute on function public.admin_lookup_pickup(text) to authenticated;
grant execute on function public.admin_complete_pickup(uuid, int, text) to authenticated;
grant execute on function public.admin_revenue_series(timestamptz, timestamptz, text) to authenticated;
grant execute on function public.admin_kpis(timestamptz, timestamptz) to authenticated;
grant execute on function public.admin_best_sellers(timestamptz, timestamptz, int) to authenticated;
grant execute on function public.admin_low_stock() to authenticated;
-- Trigger functions & assert_admin are invoked internally; RLS policies call is_admin().
grant execute on function public.assert_admin() to authenticated;
grant execute on function public.touch_updated_at() to anon, authenticated;
grant execute on function public.prevent_role_escalation() to authenticated;

-- Payment + sweeper internals: service role only (Edge Functions).
grant execute on function public.record_stk_request(uuid, public.payment_purpose, text, int, text, text) to service_role;
grant execute on function public.apply_mpesa_result(text, int, text, text, int, text, timestamptz, jsonb, text) to service_role;
grant execute on function public.expire_stale_orders() to service_role;
grant execute on function public.confirm_order(uuid, text) to service_role;
grant execute on function public.commit_order_stock(uuid, uuid) to service_role;
grant execute on function public.release_order_stock(uuid, text, uuid) to service_role;
grant execute on function public.issue_pickup_credentials(uuid) to service_role;

-- Future functions are not executable by API roles unless granted.
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;
