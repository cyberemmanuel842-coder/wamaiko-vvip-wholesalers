/**
 * Normalise a Kenyan mobile number to MSISDN (2547XXXXXXXX / 2541XXXXXXXX).
 * Mirrors public.normalize_ke_phone() in the database.
 */
export function normalizeKePhone(input: string | null | undefined): string | null {
  const digits = (input ?? '').replace(/\D/g, '');
  if (/^0[17]\d{8}$/.test(digits)) return '254' + digits.slice(1);
  if (/^[17]\d{8}$/.test(digits)) return '254' + digits;
  if (/^254[17]\d{8}$/.test(digits)) return digits;
  return null;
}

/** 254712345678 -> 0712 345 678 (for messages) */
export function prettyPhone(msisdn: string): string {
  const local = '0' + msisdn.slice(3);
  return `${local.slice(0, 4)} ${local.slice(4, 7)} ${local.slice(7)}`;
}
