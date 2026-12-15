/**
 * POST /functions/v1/restock-alerts
 * Auth: admin JWT, or header `x-cron-secret: $CRON_SECRET` for schedulers.
 * Body (optional): { variant_ids?: string[] }  — limit to specific variants.
 *
 * Sends "back in stock" WhatsApp/SMS to everyone waiting on a variant that now
 * has stock, then marks those alerts notified. Safe to run repeatedly.
 */
import { adminClient, requireAdmin } from '../_shared/supabase.ts';
import { handle, json, readJson, safeEqual } from '../_shared/http.ts';
import { notifyPhone } from '../_shared/notify.ts';
import { restockMessage } from '../_shared/messages.ts';

const BATCH = 200;

Deno.serve(
  handle(async (req) => {
    const db = adminClient();
    const cronSecret = Deno.env.get('CRON_SECRET');
    const presented = req.headers.get('x-cron-secret');
    if (!(cronSecret && presented && safeEqual(presented, cronSecret))) {
      await requireAdmin(req, db);
    }
    const body = await readJson<{ variant_ids?: string[] }>(req).catch(() => ({} as { variant_ids?: string[] }));

    let q = db
      .from('restock_alerts')
      .select('id, phone_number, product_variant_id, product_variants!inner(id, size, color, stock_quantity, products!inner(id, name, is_active))')
      .eq('notified', false)
      .gt('product_variants.stock_quantity', 0)
      .eq('product_variants.products.is_active', true)
      .order('created_at')
      .limit(BATCH);
    if (Array.isArray(body.variant_ids) && body.variant_ids.length) {
      q = q.in('product_variant_id', body.variant_ids.slice(0, 100));
    }
    const { data: alerts, error } = await q;
    if (error) throw error;

    let sent = 0;
    for (const a of alerts ?? []) {
      // deno-lint-ignore no-explicit-any
      const v = a.product_variants as any;
      const msg = restockMessage(v.products.name, v.size, v.color, v.products.id);
      // Mark first (optimistic claim) so concurrent runs don't double-send.
      const { data: claimed } = await db
        .from('restock_alerts')
        .update({ notified: true, notified_at: new Date().toISOString() })
        .eq('id', a.id)
        .eq('notified', false)
        .select('id');
      if (!claimed?.length) continue;
      const ok = await notifyPhone(db, a.phone_number, msg);
      if (ok) sent++;
      else await db.from('restock_alerts').update({ notified: false, notified_at: null }).eq('id', a.id);
    }
    return json(req, { processed: alerts?.length ?? 0, sent });
  }),
);
