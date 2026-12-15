/**
 * POST /functions/v1/stk-push
 * Body: { order_id: string, phone?: string, purpose?: 'full' | 'deposit' | 'balance' }
 * Auth: the order's owner (guest or registered), or an admin (e.g. collecting a
 *       reservation balance at the counter).
 *
 * Sends an M-Pesa Express prompt to the customer's handset. The amount is
 * ALWAYS computed here from the order row — the client never sends an amount.
 */
import { adminClient, requireCaller } from '../_shared/supabase.ts';
import { handle, json, readJson, HttpError } from '../_shared/http.ts';
import { normalizeKePhone } from '../_shared/phone.ts';
import { buildCallbackUrl, stkPush, DarajaError } from '../_shared/daraja.ts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const RETRY_COOLDOWN_SECONDS = 45; // one live prompt at a time per order
const MAX_ATTEMPTS_PER_HOUR = 6;

Deno.serve(
  handle(async (req) => {
    const db = adminClient();
    const caller = await requireCaller(req, db);
    const body = await readJson<{ order_id?: string; phone?: string; purpose?: string }>(req);

    if (!body.order_id || !UUID.test(body.order_id)) throw new HttpError(400, 'INVALID_ORDER');

    const { data: order, error } = await db.from('orders').select('*').eq('id', body.order_id).maybeSingle();
    if (error) throw error;
    if (!order) throw new HttpError(404, 'ORDER_NOT_FOUND');
    if (order.user_id !== caller.user.id && !caller.isAdmin) throw new HttpError(404, 'ORDER_NOT_FOUND');

    // ---- Work out what is being paid for, and how much (server-side truth)
    let purpose: 'full' | 'deposit' | 'balance';
    let amount: number;
    if (body.purpose === 'balance') {
      if (!['confirmed', 'ready_for_pickup', 'out_for_delivery'].includes(order.order_status)) {
        throw new HttpError(409, 'ORDER_NOT_PAYABLE');
      }
      purpose = 'balance';
      amount = order.total_amount_kes - order.amount_paid_kes;
    } else {
      if (order.order_status !== 'pending_payment') {
        throw new HttpError(409, order.order_status === 'expired' ? 'ORDER_EXPIRED' : 'ORDER_ALREADY_PAID');
      }
      purpose = order.fulfillment_type === 'reserve_try_on' ? 'deposit' : 'full';
      amount = order.amount_due_online_kes - order.amount_paid_kes;
    }
    if (amount < 1) throw new HttpError(409, 'NOTHING_TO_PAY');

    const phone = normalizeKePhone(body.phone ?? order.customer_phone);
    if (!phone) throw new HttpError(400, 'INVALID_PHONE', 'Use a Safaricom number like 0712 345 678');

    // ---- Abuse / double-prompt protection
    const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const { data: recent } = await db
      .from('mpesa_transactions')
      .select('status, created_at')
      .eq('order_id', order.id)
      .gte('created_at', since)
      .order('created_at', { ascending: false });
    if ((recent?.length ?? 0) >= MAX_ATTEMPTS_PER_HOUR) throw new HttpError(429, 'TOO_MANY_ATTEMPTS');
    const live = recent?.find(
      (t) => t.status === 'initiated' && Date.now() - new Date(t.created_at).getTime() < RETRY_COOLDOWN_SECONDS * 1000,
    );
    if (live) throw new HttpError(429, 'PROMPT_ALREADY_SENT', 'Check your phone for the M-Pesa prompt');

    // ---- Fire the STK push
    let res;
    try {
      res = await stkPush({
        amount,
        phone,
        accountReference: order.order_number,
        description: purpose === 'deposit' ? 'Reservation' : 'Order payment',
        callbackUrl: await buildCallbackUrl(order.id),
      });
    } catch (e) {
      if (e instanceof DarajaError) {
        console.error('STK push rejected', e.code, e.message);
        throw new HttpError(502, 'MPESA_UNAVAILABLE', 'M-Pesa could not send the prompt. Please try again.');
      }
      throw e;
    }

    const { error: recErr } = await db.rpc('record_stk_request', {
      p_order_id: order.id,
      p_purpose: purpose,
      p_phone: phone,
      p_amount: amount,
      p_merchant_request_id: res.MerchantRequestID,
      p_checkout_request_id: res.CheckoutRequestID,
    });
    if (recErr) throw recErr;

    return json(req, {
      checkout_request_id: res.CheckoutRequestID,
      amount_kes: amount,
      purpose,
      phone,
      message: res.CustomerMessage,
    });
  }),
);
