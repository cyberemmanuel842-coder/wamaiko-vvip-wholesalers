/**
 * POST /functions/v1/payment-callback?o=<order_id>&s=<hmac>
 * Called by Safaricom with the STK Push result. Deployed with verify_jwt=false
 * (Safaricom cannot send a Supabase JWT), so it authenticates the request itself:
 *
 *   1. HMAC-SHA256 signature over the order id in the URL (secret never leaves
 *      the server) — forged callbacks are rejected before any DB work.
 *   2. Optional source-IP allowlist of Safaricom's published callback IPs.
 *   3. Strict payload shape validation.
 *   4. The CheckoutRequestID must exist, be 'initiated', and belong to the
 *      signed order; MerchantRequestID, amount and phone must match.
 *   5. A success result is RE-CONFIRMED with Daraja's STK Query API before
 *      the order is credited (defence in depth if the URL ever leaks).
 *   6. Settlement is idempotent in the DB (row lock + unique receipt), so
 *      Safaricom retries or replays can never double-credit.
 *
 * Safaricom is always answered quickly with ResultCode 0 for authentic
 * requests, otherwise it keeps retrying.
 */
import { adminClient } from '../_shared/supabase.ts';
import { clientIp, hmacHex, requireEnv, safeEqual } from '../_shared/http.ts';
import { callbackIpAllowed, parseDarajaDate, stkQuery } from '../_shared/daraja.ts';
import { applyResult } from '../_shared/payments.ts';

const ACK = () =>
  new Response(JSON.stringify({ ResultCode: 0, ResultDesc: 'Accepted' }), {
    headers: { 'Content-Type': 'application/json' },
  });
const REJECT = (status: number) =>
  new Response(JSON.stringify({ ResultCode: 1, ResultDesc: 'Rejected' }), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

interface CallbackItem {
  Name: string;
  Value?: string | number;
}
interface StkCallback {
  MerchantRequestID: string;
  CheckoutRequestID: string;
  ResultCode: number;
  ResultDesc: string;
  CallbackMetadata?: { Item: CallbackItem[] };
}

function parsePayload(raw: unknown): StkCallback | null {
  const cb = (raw as { Body?: { stkCallback?: StkCallback } })?.Body?.stkCallback;
  if (!cb || typeof cb !== 'object') return null;
  if (typeof cb.CheckoutRequestID !== 'string' || !/^[\w-]{5,64}$/.test(cb.CheckoutRequestID)) return null;
  if (typeof cb.MerchantRequestID !== 'string') return null;
  if (typeof cb.ResultCode !== 'number' && typeof cb.ResultCode !== 'string') return null;
  cb.ResultCode = Number(cb.ResultCode);
  if (!Number.isInteger(cb.ResultCode)) return null;
  if (cb.CallbackMetadata && !Array.isArray(cb.CallbackMetadata.Item)) return null;
  return cb;
}

function meta(cb: StkCallback, name: string): string | number | undefined {
  return cb.CallbackMetadata?.Item.find((i) => i.Name === name)?.Value;
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return REJECT(405);
  const url = new URL(req.url);
  const ip = clientIp(req);

  // 1. Signature
  const orderId = url.searchParams.get('o') ?? '';
  const sig = url.searchParams.get('s') ?? '';
  const expected = await hmacHex(requireEnv('MPESA_CALLBACK_SECRET'), `order:${orderId}`);
  if (!orderId || !safeEqual(sig, expected)) {
    console.warn('payment-callback: bad signature from', ip);
    return REJECT(403);
  }

  // 2. Source IP
  if (!callbackIpAllowed(ip)) {
    console.warn('payment-callback: IP not allowlisted', ip);
    return REJECT(403);
  }

  // 3. Payload
  const text = await req.text();
  if (text.length > 16_384) return REJECT(413);
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return REJECT(400);
  }
  const cb = parsePayload(raw);
  if (!cb) {
    console.warn('payment-callback: malformed payload');
    return REJECT(400);
  }

  const db = adminClient();

  try {
    // 4. Bind to our transaction record
    const { data: txn } = await db
      .from('mpesa_transactions')
      .select('id, order_id, merchant_request_id, amount_kes, phone_number, status')
      .eq('checkout_request_id', cb.CheckoutRequestID)
      .maybeSingle();

    if (!txn || txn.order_id !== orderId || txn.merchant_request_id !== cb.MerchantRequestID) {
      console.warn('payment-callback: unknown or mismatched request', cb.CheckoutRequestID);
      return ACK(); // authentic-looking but not ours; acknowledge so Safaricom stops retrying
    }

    if (cb.ResultCode !== 0) {
      await applyResult(db, {
        checkoutRequestId: cb.CheckoutRequestID,
        resultCode: cb.ResultCode,
        resultDesc: cb.ResultDesc,
        raw,
        ip,
      });
      return ACK();
    }

    const receipt = String(meta(cb, 'MpesaReceiptNumber') ?? '');
    const amount = Number(meta(cb, 'Amount'));
    const phone = String(meta(cb, 'PhoneNumber') ?? '');
    const txnDate = parseDarajaDate(meta(cb, 'TransactionDate'));

    if (!/^[A-Z0-9]{10}$/.test(receipt) || !Number.isFinite(amount)) {
      console.warn('payment-callback: success without valid metadata', cb.CheckoutRequestID);
      return ACK(); // leave 'initiated'; payment-status polling will resolve via STK Query
    }
    if (amount !== txn.amount_kes || (phone && phone !== txn.phone_number)) {
      // Amount/phone are fixed by us in the STK request; a mismatch means tampering.
      console.error('payment-callback: amount/phone mismatch', { expected: txn.amount_kes, amount, phone });
      return ACK();
    }

    // 5. Re-confirm with Safaricom before crediting (skip only if explicitly disabled)
    if (Deno.env.get('MPESA_VERIFY_WITH_QUERY') !== 'false' && txn.status === 'initiated') {
      try {
        const q = await stkQuery(cb.CheckoutRequestID);
        if (q.state !== 'success') {
          console.error('payment-callback: STK Query disagrees with success callback', q);
          return ACK();
        }
      } catch (e) {
        // Daraja temporarily unreachable: do not credit on an unverified callback.
        // The customer's status poll (or the next retry) will settle it.
        console.error('payment-callback: STK Query failed, deferring', e);
        return ACK();
      }
    }

    // 6. Idempotent settlement
    const result = await applyResult(db, {
      checkoutRequestId: cb.CheckoutRequestID,
      resultCode: 0,
      resultDesc: cb.ResultDesc,
      receipt,
      amount,
      phone,
      transactionDate: txnDate,
      raw,
      ip,
    });
    console.log('payment-callback settled', cb.CheckoutRequestID, result.outcome);
    return ACK();
  } catch (e) {
    console.error('payment-callback: processing error', e);
    // Non-2xx makes Safaricom retry later; settlement is idempotent so that is safe.
    return REJECT(500);
  }
});
