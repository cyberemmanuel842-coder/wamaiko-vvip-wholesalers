/**
 * POST /functions/v1/send-notification
 * Body: { order_id: string, event: 'ready_for_pickup' | 'out_for_delivery' | 'completed' | 'cancelled' }
 * Auth: admin.
 *
 * Called by the admin dashboard after it changes an order's status, so the
 * customer gets a WhatsApp/SMS (+ push) update. The message is built from the
 * database, never from client-supplied text, so this can't be used to spam
 * arbitrary content.
 */
import { adminClient, requireAdmin } from '../_shared/supabase.ts';
import { handle, json, readJson, HttpError } from '../_shared/http.ts';
import { notifyOrderEvent, type OrderEvent } from '../_shared/messages.ts';

const ALLOWED: Record<string, string[]> = {
  ready_for_pickup: ['ready_for_pickup'],
  out_for_delivery: ['out_for_delivery'],
  completed: ['completed'],
  cancelled: ['cancelled'],
};

Deno.serve(
  handle(async (req) => {
    const db = adminClient();
    await requireAdmin(req, db);
    const { order_id, event } = await readJson<{ order_id?: string; event?: string }>(req);
    if (!order_id || !event || !(event in ALLOWED)) throw new HttpError(400, 'INVALID_REQUEST');

    const { data: order } = await db.from('orders').select('order_status').eq('id', order_id).maybeSingle();
    if (!order) throw new HttpError(404, 'ORDER_NOT_FOUND');
    // Only announce a status the order is actually in.
    if (!ALLOWED[event].includes(order.order_status)) throw new HttpError(409, 'STATUS_MISMATCH');

    const delivered = await notifyOrderEvent(db, order_id, event as OrderEvent);
    return json(req, { delivered });
  }),
);
