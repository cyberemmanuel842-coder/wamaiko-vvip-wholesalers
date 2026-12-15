// deno test --allow-env supabase/functions/tests
import { assert, assertEquals } from 'jsr:@std/assert@1';
import { normalizeKePhone, prettyPhone } from '../_shared/phone.ts';
import { darajaTimestamp, parseDarajaDate, callbackIpAllowed, buildCallbackUrl } from '../_shared/daraja.ts';
import { hmacHex, safeEqual } from '../_shared/http.ts';

Deno.test('normalizes Kenyan mobile numbers', () => {
  assertEquals(normalizeKePhone('0712 345 678'), '254712345678');
  assertEquals(normalizeKePhone('0112345678'), '254112345678');
  assertEquals(normalizeKePhone('+254 712-345-678'), '254712345678');
  assertEquals(normalizeKePhone('712345678'), '254712345678');
  assertEquals(normalizeKePhone('0812345678'), null);
  assertEquals(normalizeKePhone('07123'), null);
  assertEquals(prettyPhone('254712345678'), '0712 345 678');
});

Deno.test('Daraja timestamps are East Africa Time', () => {
  // 2026-12-15 21:30:05 UTC == 2026-12-16 00:30:05 EAT
  assertEquals(darajaTimestamp(new Date(Date.UTC(2026, 11, 15, 21, 30, 5))), '20261216003005');
  const d = parseDarajaDate(20261216003005)!;
  assertEquals(d.toISOString(), '2026-12-15T21:30:05.000Z');
  assertEquals(parseDarajaDate('garbage'), null);
});

Deno.test('callback URL is signed per order and verifiable', async () => {
  Deno.env.set('SUPABASE_URL', 'https://proj.supabase.co');
  Deno.env.set('MPESA_CALLBACK_SECRET', 'test-secret');
  const url = new URL(await buildCallbackUrl('order-1'));
  assertEquals(url.pathname, '/functions/v1/payment-callback');
  assert(!/mpesa|safaricom/i.test(url.href), 'Daraja rejects these keywords in callback URLs');
  const expected = await hmacHex('test-secret', 'order:order-1');
  assert(safeEqual(url.searchParams.get('s')!, expected));
  assert(!safeEqual(url.searchParams.get('s')!, await hmacHex('test-secret', 'order:order-2')));
});

Deno.test('IP allowlist only enforced when enabled', () => {
  Deno.env.delete('MPESA_ENFORCE_IP_ALLOWLIST');
  assert(callbackIpAllowed('1.2.3.4'));
  Deno.env.set('MPESA_ENFORCE_IP_ALLOWLIST', 'true');
  assert(callbackIpAllowed('196.201.214.200'));
  assert(!callbackIpAllowed('1.2.3.4'));
  assert(!callbackIpAllowed(null));
});
