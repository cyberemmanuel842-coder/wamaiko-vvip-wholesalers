/**
 * POST /functions/v1/payment-status
 * Body: { order_id: string }
 * Auth: order owner or admin.
 *
 * Fallback for the "Waiting for M-Pesa PIN" screen. The screen primarily
 * listens to Realtime updates on its order row; it also polls this endpoint.
 * If the newest STK attempt is still 'initiated' after a grace period (the
 * callback may be delayed or lost), we ask Daraja directly via STK Query and
 * settle the payment the same way the callback would.
 */
import { adminClient, requireCaller } from '../_shared/supabase.ts';
import { handle, json, readJson, HttpError } from '../_shared/http.ts';
import { settleViaQuery } from '../_shared/payments.ts';

const GRACE_MS = 20_000; // give the callback a head start
const QUERY_THROTTLE_MS = 8_000; // Daraja rate-limits STK Query
const lastQueried = new Map<string, number>();

Deno.serve(
  handle(async (req) => {
    const db = adminClient();
    const caller = await requireCaller(req, db);
    const { order_id } = await readJson<{ order_id?: string }>(req);
    if (!order_id) throw new HttpError(400, 'INVALID_ORDER');

    const { data: order } = await db
      .from('orders')
      .select('id, user_id, order_status, payment_status, amount_paid_kes, amount_due_online_kes, total_amount_kes, mpesa_receipt_number')
      .eq('id', order_id)
      .maybeSingle();
    if (!order || (order.user_id !== caller.user.id && !caller.isAdmin)) throw new HttpError(404, 'ORDER_NOT_FOUND');

    const { data: txn } = await db
      .from('mpesa_transactions')
      .select('checkout_request_id, status, result_code, result_desc, created_at, mpesa_receipt_number, purpose, amount_kes')
      .eq('order_id', order_id)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    let latest = txn;
    if (txn && txn.status === 'initiated' && txn.checkout_request_id) {
      const age = Date.now() - new Date(txn.created_at).getTime();
      const last = lastQueried.get(txn.checkout_request_id) ?? 0;
      if (age > GRACE_MS && Date.now() - last > QUERY_THROTTLE_MS) {
        lastQueried.set(txn.checkout_request_id, Date.now());
        try {
          const r = await settleViaQuery(db, txn.checkout_request_id);
          if (r !== 'pending') {
            const { data: fresh } = await db
              .from('mpesa_transactions')
              .select('checkout_request_id, status, result_code, result_desc, created_at, mpesa_receipt_number, purpose, amount_kes')
              .eq('checkout_request_id', txn.checkout_request_id)
              .single();
            latest = fresh;
          }
        } catch (e) {
          console.warn('STK query failed', e);
        }
      }
    }

    const { data: freshOrder } = await db
      .from('orders')
      .select('order_status, payment_status, amount_paid_kes, amount_due_online_kes, total_amount_kes, mpesa_receipt_number, pickup_pin')
      .eq('id', order_id)
      .single();

    return json(req, { order: freshOrder, transaction: latest });
  }),
);
