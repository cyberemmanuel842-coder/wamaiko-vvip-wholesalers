-- The shop's exact location: The Supreme Centre, Bungoma (owner's Google Maps place link).
update public.store_settings set
  address         = 'The Supreme Centre, Bungoma Town, Bungoma County',
  latitude        = 0.5604405,
  longitude       = 34.5615757,
  google_maps_url = 'https://www.google.com/maps/place/The+Supreme+Centre/@0.5604405,34.5602882,18z/data=!3m1!4b1!4m6!3m5!1s0x1781d7005b326349:0xcf8529b4d562d611!8m2!3d0.5604405!4d34.5615757!16s%2Fg%2F11y41pq6p2',
  support_phone   = '254108374746',
  whatsapp_number = '254108374746'
where id = 1;
