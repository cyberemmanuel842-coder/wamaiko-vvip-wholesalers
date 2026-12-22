-- Exact Google Maps pin for the shop at Supreme Centre, Bungoma
-- (place id from the owner's Google Maps link; tracking parameters removed).
update public.store_settings
set google_maps_url = 'https://maps.google.com/maps?ftid=0x1781d7005b326349:0xcf8529b4d562d611'
where id = 1;
