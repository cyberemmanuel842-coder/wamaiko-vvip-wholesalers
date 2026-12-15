/**
 * POST /functions/v1/merge-guest
 * Body: { guest_access_token: string }
 * Auth: the (non-guest) account the customer just signed into.
 *
 * When a guest signs into an existing account, move their orders, pickup
 * passes, cart and push tokens across. Ownership of the guest identity is
 * proven by presenting that guest session's own (still valid) access token.
 */
import { adminClient, requireCaller } from '../_shared/supabase.ts';
import { handle, json, readJson, HttpError } from '../_shared/http.ts';

Deno.serve(
  handle(async (req) => {
    const db = adminClient();
    const caller = await requireCaller(req, db);
    if (caller.user.is_anonymous) throw new HttpError(400, 'TARGET_IS_GUEST');

    const { guest_access_token } = await readJson<{ guest_access_token?: string }>(req);
    if (!guest_access_token) throw new HttpError(400, 'INVALID_REQUEST');
    const { data: guest, error } = await db.auth.getUser(guest_access_token);
    if (error || !guest.user) throw new HttpError(401, 'GUEST_SESSION_INVALID');
    if (!guest.user.is_anonymous) throw new HttpError(403, 'NOT_A_GUEST');
    if (guest.user.id === caller.user.id) return json(req, { moved: 0 });

    const from = guest.user.id;
    const to = caller.user.id;

    const { data: moved } = await db.from('orders').update({ user_id: to }).eq('user_id', from).select('id');
    await db.from('device_tokens').update({ user_id: to }).eq('user_id', from);

    const { data: cart } = await db.from('cart_items').select('product_variant_id, quantity, bundle_id').eq('user_id', from);
    if (cart?.length) {
      await db
        .from('cart_items')
        .upsert(cart.map((c) => ({ ...c, user_id: to })), { onConflict: 'user_id,product_variant_id' });
      await db.from('cart_items').delete().eq('user_id', from);
    }

    // The empty guest identity is no longer needed.
    await db.auth.admin.deleteUser(from).catch(() => {});
    return json(req, { moved: moved?.length ?? 0 });
  }),
);
