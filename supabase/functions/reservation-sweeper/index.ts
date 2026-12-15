/**
 * POST /functions/v1/reservation-sweeper   (header: x-cron-secret: $CRON_SECRET)
 *
 * Expires unpaid orders and lapsed "Reserve & Try On" holds (returning the held
 * stock), then tells affected customers. pg_cron already runs the SQL part every
 * 5 minutes; schedule this function too (e.g. Supabase Dashboard → Cron →
 * HTTP request every 10 min) to also send the "reservation expired" messages.
 */
import { adminClient } from '../_shared/supabase.ts';
import { handle, json, requireEnv, safeEqual, HttpError } from '../_shared/http.ts';
import { notifyOrderEvent } from '../_shared/messages.ts';

Deno.serve(
  handle(async (req) => {
    const presented = req.headers.get('x-cron-secret') ?? '';
    if (!safeEqual(presented, requireEnv('CRON_SECRET'))) throw new HttpError(401, 'NOT_AUTHENTICATED');

    const db = adminClient();
    const { data, error } = await db.rpc('expire_stale_orders');
    if (error) throw error;

    // Also notify reservations expired by pg_cron since the last run that
    // haven't been told yet.
    const since = new Date(Date.now() - 30 * 60 * 1000).toISOString();
    const { data: expired } = await db
      .from('orders')
      .select('id')
      .eq('fulfillment_type', 'reserve_try_on')
      .eq('order_status', 'expired')
      .gte('updated_at', since);

    let notified = 0;
    for (const o of expired ?? []) {
      const { count } = await db
        .from('notifications_log')
        .select('id', { count: 'exact', head: true })
        .eq('order_id', o.id)
        .eq('template', 'reservation_expired');
      if (count) continue;
      if (await notifyOrderEvent(db, o.id, 'reservation_expired')) notified++;
    }
    return json(req, { ...data, notified });
  }),
);
