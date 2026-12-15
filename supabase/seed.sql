-- Demo data for local development (`supabase db reset` runs this automatically).
-- Images use Unsplash CDN URLs; replace with your own uploads in production.

insert into public.delivery_zones (name, region, fee_kes, eta, sort_order) values
  ('Nairobi CBD',                      'Nairobi',  150, 'Same day',   10),
  ('Westlands / Parklands',            'Nairobi',  250, 'Same day',   20),
  ('Kilimani / Kileleshwa / Lavington','Nairobi',  300, 'Same day',   30),
  ('Eastlands (Buruburu, Umoja, Donholm)', 'Nairobi', 300, 'Same day', 40),
  ('South B / South C / Langata',      'Nairobi',  300, 'Same day',   50),
  ('Karen / Rongai',                   'Nairobi',  400, 'Next day',   60),
  ('Ruaka / Kiambu / Thika Road',      'Nairobi Metro', 400, 'Next day', 70),
  ('Kitengela / Syokimau / Athi River','Nairobi Metro', 450, 'Next day', 80),
  ('Nakuru / Naivasha',                'Rift Valley', 500, '1–2 days', 90),
  ('Eldoret / Kitale',                 'Rift Valley', 550, '1–2 days', 100),
  ('Mombasa / Diani / Malindi',        'Coast',       600, '1–2 days', 110),
  ('Kisumu / Kakamega / Bungoma',      'Western & Nyanza', 600, '1–2 days', 120),
  ('Nyeri / Meru / Embu',              'Central & Eastern', 500, '1–2 days', 130),
  ('Machakos / Kitui / Makueni',       'Eastern', 500, '1–2 days', 140),
  ('Rest of Kenya (G4S / Courier)',    'Countrywide', 700, '2–4 days', 150);

update public.store_settings set
  store_name = 'Wamaiko VVIP Wholesalers',
  address = 'Shop 14, Kimathi House, Kimathi Street, Nairobi CBD',
  latitude = -1.2841, longitude = 36.8233,
  google_maps_url = 'https://maps.google.com/?q=-1.2841,36.8233',
  support_phone = '254712345678',
  whatsapp_number = '254712345678',
  reservation_deposit_type = 'percent',
  reservation_deposit_value = 20
where id = 1;

with p as (
  insert into public.products (id, name, description, fabric_details, price_kes, compare_at_price_kes, category, model_fit_note, images, is_featured) values
  ('11111111-1111-4111-8111-000000000001', 'Linen Resort Shirt', 'Breezy short-sleeve shirt with a relaxed camp collar. Made for Nairobi afternoons and Diani evenings.', '100% linen · Machine wash cold · Relaxed fit', 2800, 3500, 'men', 'Model is 6''0" wearing size L', array['https://images.unsplash.com/photo-1596755094514-f87e34085b2c?w=1000','https://images.unsplash.com/photo-1602810318383-e386cc2a3ccf?w=1000'], true),
  ('11111111-1111-4111-8111-000000000002', 'Tailored Chino Trousers', 'Slim-tapered chinos with a touch of stretch — office to weekend.', '98% cotton, 2% elastane · Mid-rise', 3200, null, 'men', 'Model is 6''0" wearing size 32 (M)', array['https://images.unsplash.com/photo-1473966968600-fa801b869a1a?w=1000'], true),
  ('11111111-1111-4111-8111-000000000003', 'Classic White Sneakers', 'Minimal leather low-tops with a cushioned sole.', 'Genuine leather upper · Rubber sole', 4500, 5200, 'shoes', 'True to size. Half sizes: go up.', array['https://images.unsplash.com/photo-1549298916-b41d501d3772?w=1000'], true),
  ('11111111-1111-4111-8111-000000000004', 'Kitenge Wrap Dress', 'Bold African-print wrap dress that flatters every shape.', '100% cotton wax print · Hand wash', 3900, null, 'women', 'Model is 5''9" wearing size M', array['https://images.unsplash.com/photo-1595777457583-95e059d581b8?w=1000'], true),
  ('11111111-1111-4111-8111-000000000005', 'High-Waist Wide-Leg Jeans', 'Rigid denim with a flattering high rise and full-length wide leg.', '100% cotton denim · 12oz', 3400, 4000, 'women', 'Model is 5''7" wearing size S', array['https://images.unsplash.com/photo-1541099649105-f69ad21f3246?w=1000'], false),
  ('11111111-1111-4111-8111-000000000006', 'Maasai Beaded Leather Belt', 'Handcrafted in Kajiado by women artisans.', 'Full-grain leather · Glass beads', 1500, null, 'accessories', 'One size, adjustable 80–110 cm', array['https://images.unsplash.com/photo-1624222247344-550fb60583dc?w=1000'], false)
  returning id
)
select count(*) from p;

insert into public.product_variants (product_id, size, color, stock_quantity, sku) values
  ('11111111-1111-4111-8111-000000000001', 'S',  'Sand', 4, 'LRS-SND-S'),
  ('11111111-1111-4111-8111-000000000001', 'M',  'Sand', 6, 'LRS-SND-M'),
  ('11111111-1111-4111-8111-000000000001', 'L',  'Sand', 2, 'LRS-SND-L'),
  ('11111111-1111-4111-8111-000000000001', 'XL', 'Sand', 0, 'LRS-SND-XL'),
  ('11111111-1111-4111-8111-000000000001', 'M',  'Olive', 3, 'LRS-OLV-M'),
  ('11111111-1111-4111-8111-000000000002', 'S',  'Khaki', 5, 'TCT-KHK-S'),
  ('11111111-1111-4111-8111-000000000002', 'M',  'Khaki', 7, 'TCT-KHK-M'),
  ('11111111-1111-4111-8111-000000000002', 'L',  'Khaki', 4, 'TCT-KHK-L'),
  ('11111111-1111-4111-8111-000000000002', 'M',  'Navy', 0, 'TCT-NVY-M'),
  ('11111111-1111-4111-8111-000000000003', '40', 'White', 3, 'CWS-WHT-40'),
  ('11111111-1111-4111-8111-000000000003', '41', 'White', 5, 'CWS-WHT-41'),
  ('11111111-1111-4111-8111-000000000003', '42', 'White', 4, 'CWS-WHT-42'),
  ('11111111-1111-4111-8111-000000000003', '43', 'White', 1, 'CWS-WHT-43'),
  ('11111111-1111-4111-8111-000000000004', 'S',  'Ankara Blue', 3, 'KWD-BLU-S'),
  ('11111111-1111-4111-8111-000000000004', 'M',  'Ankara Blue', 5, 'KWD-BLU-M'),
  ('11111111-1111-4111-8111-000000000004', 'L',  'Ankara Blue', 2, 'KWD-BLU-L'),
  ('11111111-1111-4111-8111-000000000005', 'XS', 'Indigo', 2, 'HWJ-IND-XS'),
  ('11111111-1111-4111-8111-000000000005', 'S',  'Indigo', 4, 'HWJ-IND-S'),
  ('11111111-1111-4111-8111-000000000005', 'M',  'Indigo', 0, 'HWJ-IND-M'),
  ('11111111-1111-4111-8111-000000000006', 'One Size', 'Brown', 10, 'MBB-BRN-OS');

insert into public.outfit_bundles (title, description, cover_image, product_ids, discount_percentage) values
  ('Weekend in Diani', 'Linen shirt, chinos and clean white sneakers — the easy coastal uniform.',
   'https://images.unsplash.com/photo-1507679799987-c73779587ccf?w=1200',
   array['11111111-1111-4111-8111-000000000001','11111111-1111-4111-8111-000000000002','11111111-1111-4111-8111-000000000003']::uuid[], 10);
