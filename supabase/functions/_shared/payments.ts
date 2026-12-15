/**
 * Shared payment-settlement logic used by both the Daraja callback and the
 * client's status poll, so a payment is credited exactly the same way whether
 * Safaricom's callback arrives or not.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { stkQuery } from './daraja.ts';
import { notifyOrderEvent } from './messages.ts';
import { background } from './http.ts';

export interface ApplyResult {
  outcome: 'success' | 'failed' | 'duplicate' | 'duplicate_receipt' | 'unknown_request' | 'receipt_backfilled';
  order_id?: string;
  newly_confirmed?: boolean;
  purpose?: 'full' | 'deposit' | 'balance';
  amount_kes?: number;
  stock_issue?: boolean;
  [k: string]: unknown;
}

export interface SettleInput {
  checkoutRequestId: string;
  resultCode: number;
  resultDesc: string;
  receipt?: string | null;
  amount?: number | null;
  phone?: string | null;
  transactionDate?: Date | null;
  raw?: unknown;
  ip?: string | null;
}

export async function applyResult(db: SupabaseClient, input: SettleInput): Promise<ApplyResult> {
  const { data, error } = await db.rpc('apply_mpesa_result', {
    p_checkout_request_id: input.checkoutRequestId,
    p_result_code: input.resultCode,
    p_result_desc: input.resultDesc,
    p_receipt: input.receipt ?? null,
    p_amount: input.amount ?? null,
    p_phone: input.phone ?? null,
    p_transaction_date: input.transactionDate?.toISOString() ?? null,
    p_raw: input.raw ?? null,
    p_ip: input.ip ?? null,
  });
  if (error) throw new Error(`apply_mpesa_result failed: ${error.message}`);
  const result = data as ApplyResult;
  if (result.outcome === 'success' && result.order_id) {
    background(sendPaymentNotifications(db, result));
  }
  return result;
}

async function sendPaymentNotifications(db: SupabaseClient, r: ApplyResult) {
  const { data: order } = await db.from('orders').select('fulfillment_type').eq('id', r.order_id!).single();
  if (!order) return;
  if (r.newly_confirmed) {
    await notifyOrderEvent(db, r.order_id!, order.fulfillment_type === 'reserve_try_on' ? 'reservation_confirmed' : 'order_confirmed');
  } else {
    await notifyOrderEvent(db, r.order_id!, 'payment_received', { amount: r.amount_kes });
  }
}

/**
 * Resolve an 'initiated' transaction by asking Daraja directly. Returns the
 * new state or 'pending' if the customer has not finished on their phone.
 */
export async function settleViaQuery(db: SupabaseClient, checkoutRequestId: string): Promise<'pending' | ApplyResult> {
  const q = await stkQuery(checkoutRequestId);
  if (q.state === 'pending') return 'pending';
  if (q.state === 'success') {
    return applyResult(db, { checkoutRequestId, resultCode: 0, resultDesc: `${q.resultDesc} (confirmed via STK Query)` });
  }
  return applyResult(db, { checkoutRequestId, resultCode: q.resultCode, resultDesc: q.resultDesc });
}
