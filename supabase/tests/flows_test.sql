-- Behavioural tests for the order / payment / stock / RLS logic.
-- Run against a fresh DB with stubs + migrations + seed applied.
\set ON_ERROR_STOP 1
begin;

insert into auth.users (id, email, is_anonymous, raw_user_meta_data) values
  ('aaaaaaaa-0000-4000-8000-000000000001', null, true, '{}'),
  ('aaaaaaaa-0000-4000-8000-000000000002', 'owner@shop.test', false, '{"full_name":"Owner"}'),
  ('aaaaaaaa-0000-4000-8000-000000000003', 'eve@x.test', false, '{}');
update public.users set role = 'admin' where id = 'aaaaaaaa-0000-4000-8000-000000000002';

create temp table ctx (k text primary key, v text);
grant all on ctx to authenticated, anon, service_role;

-- helper to act as a user
create or replace function pg_temp.act(uid text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', uid, true);
  execute 'set local role authenticated';
end $$;

-- ===== 1. Guest places a delivery order; server computes price
select pg_temp.act('aaaaaaaa-0000-4000-8000-000000000001');
do $$
declare r jsonb; v uuid; z uuid;
begin
  select id into v from public.product_variants where sku = 'LRS-SND-L';  -- stock 2, price 2800
  select id into z from public.delivery_zones where name = 'Bungoma Town'; -- fee 100
  r := public.place_order(jsonb_build_array(jsonb_build_object('variant_id', v, 'quantity', 2)),
                          'delivery', 'Wanjiku M', '0712 345 678', z, 'Kenyatta Ave, Room 4', null);
  assert (r->>'total_amount_kes')::int = 5700, 'total ' || r;
  assert (r->>'amount_due_online_kes')::int = 5700;
  insert into ctx values ('o1', r->>'order_id');
  -- cannot buy more than in stock
  begin
    perform public.place_order(jsonb_build_array(jsonb_build_object('variant_id', v, 'quantity', 3)), 'pickup', 'Wanjiku', '0712345678');
    raise exception 'should have failed';
  exception when others then assert sqlerrm = 'INSUFFICIENT_STOCK', sqlerrm; end;
  -- bad phone
  begin
    perform public.place_order(jsonb_build_array(jsonb_build_object('variant_id', v, 'quantity', 1)), 'pickup', 'Wanjiku', '0812345678');
    raise exception 'should have failed';
  exception when others then assert sqlerrm = 'INVALID_PHONE', sqlerrm; end;
end $$;
-- customer cannot tamper with order totals directly
do $$ begin
  update public.orders set total_amount_kes = 1;
  raise exception 'update should be denied';
exception when insufficient_privilege then null; end $$;
-- customer cannot call service-only payment function
do $$ begin
  perform public.apply_mpesa_result('x', 0, 'ok');
  raise exception 'should be denied';
exception when insufficient_privilege then null; end $$;
-- customer cannot make themselves admin
do $$ begin
  update public.users set role = 'admin' where id = auth.uid();
  raise exception 'escalation should fail';
exception when insufficient_privilege then null; end $$;
reset role;

-- ===== 2. Payment: STK recorded, callback success => stock deducted, confirmed
set local role service_role;
select public.record_stk_request((select v::uuid from ctx where k='o1'), 'full', '254712345678', 5700, 'mr-1', 'ws_CO_1');
do $$
declare r jsonb; o public.orders;
begin
  r := public.apply_mpesa_result('ws_CO_1', 0, 'Processed', 'QWE123RTY4', 5700, '254712345678', now(), '{}'::jsonb, '196.201.214.200');
  assert r->>'outcome' = 'success', r::text;
  assert (r->>'newly_confirmed')::boolean;
  select * into o from public.orders where id = (select v::uuid from ctx where k='o1');
  assert o.order_status = 'confirmed' and o.payment_status = 'paid' and o.stock_committed and o.amount_paid_kes = 5700;
  assert o.mpesa_receipt_number = 'QWE123RTY4';
  assert (select stock_quantity from public.product_variants where sku='LRS-SND-L') = 0, 'stock not deducted';
  -- replay of same callback is a no-op
  r := public.apply_mpesa_result('ws_CO_1', 0, 'Processed', 'QWE123RTY4', 5700, '254712345678', now(), '{}'::jsonb, null);
  assert r->>'outcome' = 'duplicate', r::text;
  assert (select amount_paid_kes from public.orders where id = o.id) = 5700;
  -- delivery order has no pickup pin
  assert o.pickup_pin is null;
end $$;
reset role;

-- ===== 3. Bundle discount + reserve & try on with 20% deposit; failed then success
select pg_temp.act('aaaaaaaa-0000-4000-8000-000000000003');
do $$
declare r jsonb; b uuid; items jsonb;
begin
  select id into b from public.outfit_bundles limit 1;
  items := jsonb_build_array(
    jsonb_build_object('variant_id', (select id from public.product_variants where sku='LRS-SND-M'), 'quantity', 1, 'bundle_id', b),
    jsonb_build_object('variant_id', (select id from public.product_variants where sku='TCT-KHK-M'), 'quantity', 1, 'bundle_id', b),
    jsonb_build_object('variant_id', (select id from public.product_variants where sku='CWS-WHT-42'), 'quantity', 1, 'bundle_id', b));
  -- 2800+3200+4500 = 10500, 10% = 1050 => 9450, deposit 20% => 1890
  r := public.quote_order(items, 'reserve_try_on', null);
  assert (r->>'discount_kes')::int = 1050 and (r->>'amount_due_online_kes')::int = 1890, r::text;
  r := public.place_order(items, 'reserve_try_on', 'Eve Otieno', '0112345678');
  assert (r->>'total_amount_kes')::int = 9450 and (r->>'amount_due_online_kes')::int = 1890, r::text;
  insert into ctx values ('o2', r->>'order_id');
  -- partial bundle gets no discount
  r := public.quote_order(jsonb_build_array(items->0, items->1), 'pickup', null);
  assert (r->>'discount_kes')::int = 0, r::text;
end $$;
-- other customers cannot see this order
select pg_temp.act('aaaaaaaa-0000-4000-8000-000000000001');
do $$ begin assert (select count(*) from public.orders where id = (select v::uuid from ctx where k='o2')) = 0, 'RLS leak'; end $$;
reset role;

set local role service_role;
select public.record_stk_request((select v::uuid from ctx where k='o2'), 'deposit', '254112345678', 1890, 'mr-2', 'ws_CO_2');
do $$ declare r jsonb; begin
  r := public.apply_mpesa_result('ws_CO_2', 1032, 'Request cancelled by user');
  assert r->>'outcome' = 'failed' and r->>'status' = 'cancelled', r::text;
  assert (select payment_status from public.orders where id = (select v::uuid from ctx where k='o2')) = 'failed';
end $$;
select public.record_stk_request((select v::uuid from ctx where k='o2'), 'deposit', '254112345678', 1890, 'mr-3', 'ws_CO_3');
do $$ declare r jsonb; o public.orders; begin
  -- forged callback claiming more money is capped to what we requested
  r := public.apply_mpesa_result('ws_CO_3', 0, 'Processed', 'ABC456DEF7', 999999, '254112345678', now(), null, null);
  select * into o from public.orders where id = (select v::uuid from ctx where k='o2');
  assert o.amount_paid_kes = 1890 and o.payment_status = 'partial' and o.order_status = 'confirmed', row_to_json(o)::text;
  assert o.pickup_pin ~ '^\d{6}$' and length(o.pickup_qr_code) = 36;
  assert o.reservation_expires_at > now() + interval '23 hours';
  insert into ctx values ('pin2', o.pickup_pin), ('qr2', o.pickup_qr_code);
  -- receipt replay on a different request is refused
  perform public.record_stk_request(o.id, 'balance', '254112345678', 100, 'mr-4', 'ws_CO_4');
  r := public.apply_mpesa_result('ws_CO_4', 0, 'Processed', 'ABC456DEF7', 100, null, null, null, null);
  assert r->>'outcome' = 'duplicate_receipt', r::text;
end $$;
-- payment confirmed via STK Query (no receipt), callback later backfills it
do $$ declare r jsonb; v_order uuid; begin
  insert into public.orders (user_id, customer_name, customer_phone, fulfillment_type, subtotal_kes, total_amount_kes, amount_due_online_kes)
  values ('aaaaaaaa-0000-4000-8000-000000000003', 'Eve', '254112345678', 'pickup', 1500, 1500, 1500) returning id into v_order;
  insert into public.order_items (order_id, product_variant_id, quantity, unit_price_kes, product_name, size, color)
  values (v_order, (select id from public.product_variants where sku='MBB-BRN-OS'), 1, 1500, 'Belt', 'One Size', 'Brown');
  perform public.record_stk_request(v_order, 'full', '254112345678', 1500, 'mr-5', 'ws_CO_5');
  r := public.apply_mpesa_result('ws_CO_5', 0, 'Confirmed via STK Query');
  assert r->>'outcome' = 'success' and (r->>'newly_confirmed')::boolean, r::text;
  r := public.apply_mpesa_result('ws_CO_5', 0, 'Processed', 'RKT9XYZ123', 1500, null, now(), null, null);
  assert r->>'outcome' = 'receipt_backfilled', r::text;
  assert (select mpesa_receipt_number from public.orders where id = v_order) = 'RKT9XYZ123';
  assert (select amount_paid_kes from public.orders where id = v_order) = 1500;
end $$;
reset role;

-- ===== 4. Admin verifies pickup by QR and by PIN; balance must be collected
select pg_temp.act('aaaaaaaa-0000-4000-8000-000000000002');
do $$ declare r jsonb; o public.orders; begin
  r := public.admin_lookup_pickup('WAMAIKO-PICKUP:' || (select v from ctx where k='qr2'));
  assert (r->>'found')::boolean and (r->>'balance_due_kes')::int = 7560, r::text;
  r := public.admin_lookup_pickup((select v from ctx where k='pin2'));
  assert (r->>'found')::boolean;
  begin
    perform public.admin_complete_pickup((select v::uuid from ctx where k='o2'), 0, 'cash');
    raise exception 'should require balance';
  exception when others then assert sqlerrm = 'BALANCE_DUE', sqlerrm; end;
  o := public.admin_complete_pickup((select v::uuid from ctx where k='o2'), 7560, 'mpesa_till');
  assert o.order_status = 'completed' and o.payment_status = 'paid' and o.amount_paid_kes = 9450;
  -- walk-in sale adjusts stock with audit trail
  assert public.admin_adjust_stock((select id from public.product_variants where sku='MBB-BRN-OS'), -1, 'walk_in_sale') = 8;
  begin
    perform public.admin_adjust_stock((select id from public.product_variants where sku='LRS-SND-L'), -1, 'walk_in_sale');
    raise exception 'negative stock allowed';
  exception when others then assert sqlerrm = 'STOCK_CANNOT_BE_NEGATIVE', sqlerrm; end;
  -- delivery workflow
  perform public.admin_update_order_status((select v::uuid from ctx where k='o1'), 'out_for_delivery', 'Rider: Juma');
  perform public.admin_update_order_status((select v::uuid from ctx where k='o1'), 'completed', null);
  begin
    perform public.admin_update_order_status((select v::uuid from ctx where k='o1'), 'confirmed', null);
    raise exception 'bad transition allowed';
  exception when others then assert sqlerrm = 'INVALID_STATUS_TRANSITION', sqlerrm; end;
  r := public.admin_kpis(now() - interval '1 day', now() + interval '1 minute');
  assert (r->>'revenue_kes')::int = 5700 + 9450 + 1500, r::text;
  assert (select count(*) from public.admin_revenue_series(now() - interval '6 days', now(), 'day')) = 7;
  assert (select count(*) from public.admin_best_sellers(now() - interval '1 day', now() + interval '1 minute', 5)) >= 3;
  assert (select count(*) from public.admin_low_stock()) > 0;
end $$;
reset role;

-- non-admin cannot use admin functions
select pg_temp.act('aaaaaaaa-0000-4000-8000-000000000003');
do $$ begin
  perform public.admin_lookup_pickup('123456');
  raise exception 'should be forbidden';
exception when insufficient_privilege then null; end $$;
-- restock alert for out-of-stock size
do $$ declare r jsonb; begin
  r := public.request_restock_alert((select id from public.product_variants where sku='LRS-SND-XL'), '0722 000 111');
  assert r->>'phone' = '254722000111';
  r := public.request_restock_alert((select id from public.product_variants where sku='LRS-SND-XL'), '0722000111'); -- idempotent
end $$;
reset role;

-- ===== 5. Free reservation confirms instantly; sweeper expires & releases stock
update public.store_settings set reservation_deposit_type = 'none';
select pg_temp.act('aaaaaaaa-0000-4000-8000-000000000003');
do $$ declare r jsonb; begin
  r := public.place_order(jsonb_build_array(jsonb_build_object('variant_id', (select id from public.product_variants where sku='KWD-BLU-L'), 'quantity', 2)),
                          'reserve_try_on', 'Eve', '0712000000');
  assert not (r->>'requires_payment')::boolean;
  insert into ctx values ('o3', r->>'order_id');
end $$;
reset role;
do $$ begin
  assert (select stock_quantity from public.product_variants where sku='KWD-BLU-L') = 0;
  update public.orders set reservation_expires_at = now() - interval '1 minute' where id = (select v::uuid from ctx where k='o3');
  perform public.expire_stale_orders();
  assert (select order_status from public.orders where id = (select v::uuid from ctx where k='o3')) = 'expired';
  assert (select stock_quantity from public.product_variants where sku='KWD-BLU-L') = 2, 'stock not released';
end $$;

select 'ALL TESTS PASSED' as result;
rollback;
