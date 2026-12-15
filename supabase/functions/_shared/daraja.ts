/**
 * Safaricom Daraja API client — M-Pesa Express (STK Push) + STK Query.
 *
 * Security notes
 *  - Consumer key/secret and passkey live only in Edge Function secrets; they
 *    are never shipped to the web/Android client.
 *  - The OAuth token is cached in memory for its lifetime (minus a margin) so
 *    we do not hammer the OAuth endpoint (Daraja rate-limits it).
 *  - Every request has a timeout so a slow Daraja never hangs the function.
 */
import { requireEnv, hmacHex } from './http.ts';

export type DarajaEnv = 'sandbox' | 'production';

interface DarajaConfig {
  env: DarajaEnv;
  baseUrl: string;
  consumerKey: string;
  consumerSecret: string;
  shortcode: string; // Paybill number or Till "store number" (HO number)
  partyB: string; // Paybill number, or the Till number for Buy Goods
  passkey: string;
  transactionType: 'CustomerPayBillOnline' | 'CustomerBuyGoodsOnline';
}

export function darajaConfig(): DarajaConfig {
  const env = (Deno.env.get('MPESA_ENV') ?? 'sandbox') as DarajaEnv;
  const shortcode = requireEnv('MPESA_SHORTCODE');
  const transactionType = (Deno.env.get('MPESA_TRANSACTION_TYPE') ?? 'CustomerPayBillOnline') as DarajaConfig['transactionType'];
  return {
    env,
    // MPESA_API_BASE_URL is only for pointing tests at a mock Daraja server.
    baseUrl:
      Deno.env.get('MPESA_API_BASE_URL') ??
      (env === 'production' ? 'https://api.safaricom.co.ke' : 'https://sandbox.safaricom.co.ke'),
    consumerKey: requireEnv('MPESA_CONSUMER_KEY'),
    consumerSecret: requireEnv('MPESA_CONSUMER_SECRET'),
    shortcode,
    partyB: Deno.env.get('MPESA_TILL_NUMBER') ?? shortcode,
    passkey: requireEnv('MPESA_PASSKEY'),
    transactionType,
  };
}

let cachedToken: { token: string; expiresAt: number } | null = null;

async function fetchWithTimeout(url: string, init: RequestInit, ms = 15_000): Promise<Response> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: ctrl.signal });
  } finally {
    clearTimeout(t);
  }
}

export async function getAccessToken(cfg = darajaConfig()): Promise<string> {
  if (cachedToken && cachedToken.expiresAt > Date.now()) return cachedToken.token;
  const basic = btoa(`${cfg.consumerKey}:${cfg.consumerSecret}`);
  const res = await fetchWithTimeout(`${cfg.baseUrl}/oauth/v1/generate?grant_type=client_credentials`, {
    headers: { Authorization: `Basic ${basic}` },
  });
  if (!res.ok) throw new Error(`Daraja OAuth failed: ${res.status} ${await res.text()}`);
  const body = (await res.json()) as { access_token: string; expires_in: string };
  const ttl = Number(body.expires_in || 3599) * 1000;
  cachedToken = { token: body.access_token, expiresAt: Date.now() + ttl - 60_000 };
  return body.access_token;
}

/** Daraja timestamps are YYYYMMDDHHmmss in East Africa Time (UTC+3, no DST). */
export function darajaTimestamp(d = new Date()): string {
  const eat = new Date(d.getTime() + 3 * 60 * 60 * 1000);
  const p = (n: number) => String(n).padStart(2, '0');
  return (
    eat.getUTCFullYear() +
    p(eat.getUTCMonth() + 1) +
    p(eat.getUTCDate()) +
    p(eat.getUTCHours()) +
    p(eat.getUTCMinutes()) +
    p(eat.getUTCSeconds())
  );
}

/** Parse Daraja's 20241215143005 (EAT) into a Date. */
export function parseDarajaDate(v: string | number | undefined): Date | null {
  const s = String(v ?? '');
  const m = s.match(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})$/);
  if (!m) return null;
  const [, y, mo, d, h, mi, se] = m.map(Number);
  return new Date(Date.UTC(y, mo - 1, d, h - 3, mi, se));
}

function password(cfg: DarajaConfig, timestamp: string): string {
  return btoa(`${cfg.shortcode}${cfg.passkey}${timestamp}`);
}

/**
 * Build the callback URL. It carries the order id and an HMAC over it, so a
 * callback can be bound to the order it was issued for and forged callbacks
 * without the server secret are rejected before touching the database.
 */
export async function buildCallbackUrl(orderId: string): Promise<string> {
  const base = Deno.env.get('MPESA_CALLBACK_BASE_URL') ?? `${requireEnv('SUPABASE_URL')}/functions/v1`;
  const sig = await hmacHex(requireEnv('MPESA_CALLBACK_SECRET'), `order:${orderId}`);
  // NB: Daraja rejects callback URLs containing the words "mpesa"/"safaricom",
  // hence the neutral function name.
  return `${base}/payment-callback?o=${encodeURIComponent(orderId)}&s=${sig}`;
}

export interface StkPushRequest {
  amount: number;
  phone: string; // 2547XXXXXXXX
  accountReference: string; // max 12 chars (shown on the customer's prompt)
  description: string; // max 13 chars
  callbackUrl: string;
}

export interface StkPushResponse {
  MerchantRequestID: string;
  CheckoutRequestID: string;
  ResponseCode: string;
  ResponseDescription: string;
  CustomerMessage: string;
}

export async function stkPush(req: StkPushRequest, cfg = darajaConfig()): Promise<StkPushResponse> {
  if (!Number.isInteger(req.amount) || req.amount < 1 || req.amount > 250_000) {
    throw new Error('Amount must be a whole number of KES between 1 and 250,000');
  }
  const timestamp = darajaTimestamp();
  const token = await getAccessToken(cfg);
  const res = await fetchWithTimeout(`${cfg.baseUrl}/mpesa/stkpush/v1/processrequest`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      BusinessShortCode: cfg.shortcode,
      Password: password(cfg, timestamp),
      Timestamp: timestamp,
      TransactionType: cfg.transactionType,
      Amount: req.amount,
      PartyA: req.phone,
      PartyB: cfg.partyB,
      PhoneNumber: req.phone,
      CallBackURL: req.callbackUrl,
      AccountReference: req.accountReference.slice(0, 12),
      TransactionDesc: req.description.slice(0, 13),
    }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || body.ResponseCode !== '0') {
    const msg = body.errorMessage ?? body.ResponseDescription ?? `HTTP ${res.status}`;
    throw new DarajaError(msg, body.errorCode ?? body.ResponseCode);
  }
  return body as StkPushResponse;
}

export class DarajaError extends Error {
  constructor(message: string, public code?: string) {
    super(message);
  }
}

export type StkQueryOutcome =
  | { state: 'pending' }
  | { state: 'success'; resultDesc: string }
  | { state: 'failed'; resultCode: number; resultDesc: string };

/**
 * Ask Safaricom for the authoritative state of an STK request. Used to
 * (1) double-check a success callback before crediting, and
 * (2) resolve payments whose callback never arrived.
 */
export async function stkQuery(checkoutRequestId: string, cfg = darajaConfig()): Promise<StkQueryOutcome> {
  const timestamp = darajaTimestamp();
  const token = await getAccessToken(cfg);
  const res = await fetchWithTimeout(`${cfg.baseUrl}/mpesa/stkpushquery/v1/query`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      BusinessShortCode: cfg.shortcode,
      Password: password(cfg, timestamp),
      Timestamp: timestamp,
      CheckoutRequestID: checkoutRequestId,
    }),
  });
  const body = await res.json().catch(() => ({}));
  // "The transaction is being processed" — the customer hasn't finished yet.
  if (body.errorCode === '500.001.1001' || body.errorCode === '500.003.02') return { state: 'pending' };
  if (body.ResultCode === undefined || body.ResultCode === null) {
    throw new DarajaError(body.errorMessage ?? `STK query failed (HTTP ${res.status})`, body.errorCode);
  }
  const code = Number(body.ResultCode);
  if (code === 0) return { state: 'success', resultDesc: String(body.ResultDesc ?? 'Success') };
  return { state: 'failed', resultCode: code, resultDesc: String(body.ResultDesc ?? 'Failed') };
}

/** Safaricom's published callback source IPs (override with MPESA_CALLBACK_IPS). */
export const SAFARICOM_CALLBACK_IPS = [
  '196.201.214.200',
  '196.201.214.206',
  '196.201.213.114',
  '196.201.214.207',
  '196.201.214.208',
  '196.201.213.44',
  '196.201.212.127',
  '196.201.212.138',
  '196.201.212.129',
  '196.201.212.136',
  '196.201.212.74',
  '196.201.212.69',
];

export function callbackIpAllowed(ip: string | null): boolean {
  if (Deno.env.get('MPESA_ENFORCE_IP_ALLOWLIST') !== 'true') return true;
  const list = (Deno.env.get('MPESA_CALLBACK_IPS') ?? SAFARICOM_CALLBACK_IPS.join(','))
    .split(',')
    .map((s) => s.trim());
  return !!ip && list.includes(ip);
}
