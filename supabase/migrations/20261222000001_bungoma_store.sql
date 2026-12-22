-- The shop is at Supreme Centre, Bungoma. Moves the store details, WhatsApp
-- number and delivery zones from the original Nairobi placeholders to Bungoma.
-- Delivery fees are starting values: adjust them in Admin → Settings.

alter table public.store_settings alter column address set default 'Supreme Centre, Bungoma Town';
alter table public.store_settings alter column latitude set default 0.5635;
alter table public.store_settings alter column longitude set default 34.5606;

update public.store_settings set
  store_name      = 'Wamaiko VVIP Wholesalers',
  address         = 'Supreme Centre, Bungoma Town, Bungoma County',
  latitude        = 0.5635,
  longitude       = 34.5606,
  google_maps_url = 'https://www.google.com/maps/search/?api=1&query=Supreme+Centre+Bungoma',
  support_phone   = '254108374746',
  whatsapp_number = '254108374746'
where id = 1;

-- Retire the Nairobi-based zones (kept, not deleted, so past orders still show them).
update public.delivery_zones set is_active = false
where name in (
  'Nairobi CBD', 'Westlands / Parklands', 'Kilimani / Kileleshwa / Lavington',
  'Eastlands (Buruburu, Umoja, Donholm)', 'South B / South C / Langata', 'Karen / Rongai',
  'Ruaka / Kiambu / Thika Road', 'Kitengela / Syokimau / Athi River', 'Nakuru / Naivasha',
  'Eldoret / Kitale', 'Mombasa / Diani / Malindi', 'Kisumu / Kakamega / Bungoma',
  'Nyeri / Meru / Embu', 'Machakos / Kitui / Makueni', 'Rest of Kenya (G4S / Courier)'
);

insert into public.delivery_zones (name, region, fee_kes, eta, sort_order) values
  ('Bungoma Town',                                 'Bungoma',  100, 'Same day', 10),
  ('Kanduyi / Musikoma / Sang''alo / Mayanja',     'Bungoma',  200, 'Same day', 20),
  ('Webuye / Kimilili / Chwele / Kamukuywa',       'Bungoma County', 300, 'Next day', 30),
  ('Malaba / Busia / Mumias / Kakamega',           'Western',  350, '1–2 days', 40),
  ('Kitale / Eldoret',                             'Rift Valley', 400, '1–2 days', 50),
  ('Kisumu',                                       'Nyanza',   450, '1–2 days', 60),
  ('Nakuru / Naivasha',                            'Rift Valley', 550, '1–2 days', 70),
  ('Nairobi & Metro',                              'Nairobi',  600, '1–2 days', 80),
  ('Mombasa & Coast',                              'Coast',    700, '2–3 days', 90),
  ('Rest of Kenya (G4S / Courier)',                'Countrywide', 700, '2–4 days', 100)
on conflict (name) do update set
  region = excluded.region, fee_kes = excluded.fee_kes, eta = excluded.eta,
  sort_order = excluded.sort_order, is_active = true;
