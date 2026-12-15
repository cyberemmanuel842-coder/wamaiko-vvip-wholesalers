# Wamaiko VVIP Wholesalers — omni-channel fashion store for Kenya (Web + Android)

One Next.js + Tailwind codebase that ships as a **website (PWA)** and an
**Android app (Capacitor)**, backed by **Supabase** (Postgres + RLS, Auth,
Storage, Realtime, Edge Functions) with **M-Pesa Express (STK Push)** via
Safaricom Daraja and **WhatsApp / SMS / push** notifications.

| Customers | Store owner (`/admin`) |
|---|---|
| Browse & filter by category, size, colour, KES price, in-stock | Dashboard: daily/weekly/monthly revenue, best sellers, low-stock |
| Size guide + model fit note, live stock per size | Add products from the phone camera, multi-angle, size×colour stock matrix |
| Restock alerts by phone (07XX/01XX) | Quick +/− stock for walk-in sales and restocks (audited) |
| "Shop the Look" outfit bundles with bundle discount | Orders by Needs Delivery / In-Store Pickup / Reserved to Try On |
| Cart synced across web & app (Realtime) | QR scanner + 6-digit PIN verifier, collect balance, mark Picked Up |
| Delivery (zone fees countrywide), Pickup, or Reserve & Try On (deposit configurable) | M-Pesa transaction log, outfit bundles, delivery zones & store settings |
| M-Pesa STK Push → live "Waiting for PIN" → receipt with M-Pesa code | Customers automatically notified on every status change |
| Order tracking + QR pickup pass | |

## Architecture

```
Next.js (static export, out/) ──► Web (any CDN)  /  Capacitor ──► Android .aab
        │ supabase-js (anon key, RLS)                    │
        ▼                                                ▼
Supabase Postgres ── RLS policies + SECURITY DEFINER functions (prices, stock, payments)
        │ Realtime (orders, cart, stock)
Edge Functions (Deno): stk-push · payment-callback · payment-status · send-notification
                       restock-alerts · reservation-sweeper · merge-guest
        │                                  │
   Safaricom Daraja                WhatsApp Cloud API / Africa's Talking / Twilio / FCM
```

Guests check out with Supabase **anonymous sign-in**, so their cart and orders are
protected by RLS exactly like registered users; they can upgrade to an account
later without losing anything.

## Repository layout

```
src/app/                 pages (storefront + /admin)
src/components/          UI, admin widgets (QR scanner, chart, pickup panel)
src/providers/           auth (guest sessions), cart (server-synced), store settings
src/lib/                 supabase client, catalogue, orders, formatting, native bridge
supabase/migrations/     schema, business-logic functions, RLS, storage/realtime, cron
supabase/functions/      Edge Functions + shared Daraja/notification modules
supabase/tests/          SQL behaviour tests (run on plain Postgres)
tests/e2e/               Playwright end-to-end test + mock Daraja server
capacitor.config.ts, android/   Android app
docs/ANDROID_RELEASE.md  signed .aab + Play Store guide
```

## Local development

```bash
npm install
npx supabase start                       # needs Docker; applies migrations + seed
cp .env.example .env.local               # use the API URL + anon key printed above
cp supabase/functions/.env.example supabase/functions/.env   # Daraja sandbox keys etc.
npx supabase functions serve --env-file supabase/functions/.env
npm run dev                              # http://localhost:3000
```

Make yourself an admin: sign up in the app, then in the SQL editor:

```sql
update public.users set role = 'admin' where email = 'you@example.com';
```

M-Pesa callbacks must reach a public HTTPS URL. For sandbox testing locally,
expose port 54321 with a tunnel and set `MPESA_CALLBACK_BASE_URL` to
`https://<tunnel>/functions/v1`. Even without callbacks, the pay screen settles
payments through STK Query.

## Tests

```bash
# Database logic (pricing, bundles, deposits, idempotent payments, stock locks, RLS, pickup)
PGHOST=... PGUSER=postgres ./supabase/tests/run.sh

# Edge Function unit tests
deno test --allow-env supabase/functions/tests

# Full browser E2E against a local stack + mock Daraja
node tests/e2e/mock-daraja.mjs &   # set MPESA_API_BASE_URL to it in functions/.env
node tests/e2e/checkout.e2e.cjs ./screenshots
```

## Deploying

1. **Supabase**: create a project, then
   `npx supabase link --project-ref <ref> && npx supabase db push`.
   Enable *Anonymous sign-ins* (Auth → Providers). Optionally run `seed.sql` for demo data.
2. **Secrets**: `npx supabase secrets set --env-file supabase/functions/.env`
   (see `supabase/functions/.env.example`; generate `MPESA_CALLBACK_SECRET` and
   `CRON_SECRET` with `openssl rand -hex 32`).
3. **Functions**: `npx supabase functions deploy` (`payment-callback`,
   `reservation-sweeper` and `restock-alerts` deploy with `verify_jwt = false`
   per `supabase/config.toml` because they authenticate themselves).
4. **Schedules** (Dashboard → Integrations → Cron): POST `reservation-sweeper` and
   `restock-alerts` every 10 min with header `x-cron-secret`. (`expire_stale_orders()`
   already runs every 5 min via pg_cron.)
5. **Web**: `npm run build` and upload `out/` to any static host (Vercel, Netlify,
   Cloudflare Pages, S3+CloudFront). Add the site origin to `ALLOWED_ORIGINS`.
6. **Android**: see [docs/ANDROID_RELEASE.md](docs/ANDROID_RELEASE.md).

### Going live with M-Pesa

1. Apply for Lipa na M-Pesa (Paybill or Till) and go live on the Daraja portal
   to get production consumer key/secret and passkey.
2. Set `MPESA_ENV=production`, `MPESA_SHORTCODE`, `MPESA_PASSKEY`, and for a Till
   `MPESA_TRANSACTION_TYPE=CustomerBuyGoodsOnline` + `MPESA_TILL_NUMBER`.
3. Keep `MPESA_ENFORCE_IP_ALLOWLIST=true` and `MPESA_VERIFY_WITH_QUERY=true`.

## Payment security

- **Amounts are never taken from the client.** `place_order()` prices every line
  from the database, applies bundle discounts, delivery fees and deposits;
  `stk-push` charges `amount_due − amount_paid` from the order row.
- **Callback authentication**, layered: per-order HMAC-SHA256 signature in the
  callback URL (constant-time compare) → Safaricom source-IP allowlist → strict
  payload validation → CheckoutRequestID / MerchantRequestID / order binding →
  amount and phone must equal what we requested → **success re-confirmed with
  Daraja STK Query** before crediting.
- **Idempotent, replay-safe settlement** in one DB transaction: the transaction
  row is locked, only `initiated` rows can change, a receipt number can be
  credited once (unique constraint), and the credit is capped at the requested amount.
- **No overselling**: stock is checked at order time and deducted at payment
  time under row locks (`SELECT … FOR UPDATE`, deterministic lock order). If an
  item sells out mid-payment the order is flagged `stock_issue` for the admin.
- Lost callbacks are recovered by STK Query polling; unpaid orders and lapsed
  reservations are expired automatically and held stock is released.
- Prompt spam limits (one live prompt per order, 6 attempts/hour, 5 unpaid orders/hour).
- Daraja credentials, passkey and service-role key exist only as Edge Function
  secrets. Raw callback payloads are not readable by customers (column grants).
- RBAC: admin-only functions call `assert_admin()`; customers cannot change their
  own role (trigger) and have no write access to orders, prices or stock.

## Notifications

`NOTIFY_CHANNELS=whatsapp,sms` tries WhatsApp Cloud API first and falls back to
SMS (Africa's Talking or Twilio); Android push via FCM is sent too. WhatsApp
messages outside the 24-hour window need approved templates. Map event → template
in `WHATSAPP_TEMPLATES`; variables are filled in the order listed in
`supabase/functions/_shared/messages.ts`. Every send is logged in `notifications_log`.
