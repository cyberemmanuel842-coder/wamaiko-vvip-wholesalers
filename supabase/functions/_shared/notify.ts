/**
 * Customer notifications: WhatsApp Business (Cloud API) → SMS (Africa's Talking
 * or Twilio) fallback, plus Android push via Firebase Cloud Messaging.
 *
 * Channel order is configured with NOTIFY_CHANNELS (default "whatsapp,sms"):
 * the first channel that succeeds wins. Every attempt is written to
 * notifications_log so the owner can audit what customers were told.
 *
 * WhatsApp business-initiated messages outside a 24-hour customer window must
 * use pre-approved templates. Map events to template names with
 * WHATSAPP_TEMPLATES='{"order_confirmed":"order_confirmed_v1",...}'. Each
 * template receives the `params` listed in messages.ts as {{1}}, {{2}}, ...
 * Events without a template are sent as plain text (works inside the window).
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { prettyPhone } from './phone.ts';

export interface Message {
  event: string;
  text: string; // full SMS / WhatsApp text
  params: string[]; // ordered WhatsApp template variables
  title: string; // push notification title
}

interface SendResult {
  ok: boolean;
  response: unknown;
}

async function postJson(url: string, headers: Record<string, string>, body: unknown): Promise<SendResult> {
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });
    const response = await res.json().catch(() => ({ status: res.status }));
    return { ok: res.ok, response };
  } catch (e) {
    return { ok: false, response: { error: String(e) } };
  }
}

// ---------------------------------------------------------------------------
// WhatsApp Cloud API
// ---------------------------------------------------------------------------
async function sendWhatsApp(msisdn: string, msg: Message): Promise<SendResult> {
  const token = Deno.env.get('WHATSAPP_ACCESS_TOKEN');
  const phoneId = Deno.env.get('WHATSAPP_PHONE_NUMBER_ID');
  if (!token || !phoneId) return { ok: false, response: { skipped: 'whatsapp not configured' } };

  let templates: Record<string, string> = {};
  try {
    templates = JSON.parse(Deno.env.get('WHATSAPP_TEMPLATES') ?? '{}');
  } catch {
    console.warn('WHATSAPP_TEMPLATES is not valid JSON');
  }
  const template = templates[msg.event];
  const body = template
    ? {
        messaging_product: 'whatsapp',
        to: msisdn,
        type: 'template',
        template: {
          name: template,
          language: { code: Deno.env.get('WHATSAPP_TEMPLATE_LANG') ?? 'en' },
          components: [{ type: 'body', parameters: msg.params.map((text) => ({ type: 'text', text })) }],
        },
      }
    : { messaging_product: 'whatsapp', to: msisdn, type: 'text', text: { preview_url: false, body: msg.text } };

  const version = Deno.env.get('WHATSAPP_API_VERSION') ?? 'v21.0';
  return postJson(`https://graph.facebook.com/${version}/${phoneId}/messages`, { Authorization: `Bearer ${token}` }, body);
}

// ---------------------------------------------------------------------------
// SMS: Africa's Talking (default) or Twilio
// ---------------------------------------------------------------------------
async function sendSms(msisdn: string, msg: Message): Promise<SendResult> {
  const provider = Deno.env.get('SMS_PROVIDER') ?? 'africastalking';
  try {
    if (provider === 'twilio') {
      const sid = Deno.env.get('TWILIO_ACCOUNT_SID');
      const auth = Deno.env.get('TWILIO_AUTH_TOKEN');
      const from = Deno.env.get('TWILIO_FROM');
      if (!sid || !auth || !from) return { ok: false, response: { skipped: 'twilio not configured' } };
      const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
        method: 'POST',
        headers: { Authorization: `Basic ${btoa(`${sid}:${auth}`)}`, 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ To: `+${msisdn}`, From: from, Body: msg.text }),
        signal: AbortSignal.timeout(15_000),
      });
      return { ok: res.ok, response: await res.json().catch(() => ({})) };
    }

    const username = Deno.env.get('AT_USERNAME');
    const apiKey = Deno.env.get('AT_API_KEY');
    if (!username || !apiKey) return { ok: false, response: { skipped: "africa's talking not configured" } };
    const host = username === 'sandbox' ? 'api.sandbox.africastalking.com' : 'api.africastalking.com';
    const form = new URLSearchParams({ username, to: `+${msisdn}`, message: msg.text });
    const senderId = Deno.env.get('AT_SENDER_ID');
    if (senderId) form.set('from', senderId);
    const res = await fetch(`https://${host}/version1/messaging`, {
      method: 'POST',
      headers: { apiKey, Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form,
      signal: AbortSignal.timeout(15_000),
    });
    const response = await res.json().catch(() => ({}));
    const recipient = response?.SMSMessageData?.Recipients?.[0];
    return { ok: res.ok && (recipient?.statusCode === 101 || recipient?.status === 'Success'), response };
  } catch (e) {
    return { ok: false, response: { error: String(e) } };
  }
}

// ---------------------------------------------------------------------------
// Firebase Cloud Messaging (HTTP v1) using a service account
// ---------------------------------------------------------------------------
let fcmToken: { token: string; expiresAt: number } | null = null;

function b64url(data: ArrayBuffer | string): string {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : new Uint8Array(data);
  let s = '';
  bytes.forEach((b) => (s += String.fromCharCode(b)));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function fcmAccessToken(sa: { client_email: string; private_key: string }): Promise<string> {
  if (fcmToken && fcmToken.expiresAt > Date.now()) return fcmToken.token;
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = b64url(
    JSON.stringify({
      iss: sa.client_email,
      scope: 'https://www.googleapis.com/auth/firebase.messaging',
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600,
    }),
  );
  const pem = sa.private_key.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
  const der = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(`${header}.${claims}`));
  const jwt = `${header}.${claims}.${b64url(sig)}`;
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: jwt }),
  });
  const body = await res.json();
  if (!res.ok) throw new Error(`FCM OAuth failed: ${JSON.stringify(body)}`);
  fcmToken = { token: body.access_token, expiresAt: Date.now() + (body.expires_in - 60) * 1000 };
  return fcmToken.token;
}

async function sendPush(db: SupabaseClient, userId: string, msg: Message, orderId?: string): Promise<void> {
  const raw = Deno.env.get('FCM_SERVICE_ACCOUNT_JSON');
  if (!raw) return;
  const { data: tokens } = await db.from('device_tokens').select('token').eq('user_id', userId);
  if (!tokens?.length) return;
  const sa = JSON.parse(raw);
  const access = await fcmAccessToken(sa);
  for (const { token } of tokens) {
    const result = await postJson(
      `https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`,
      { Authorization: `Bearer ${access}` },
      {
        message: {
          token,
          notification: { title: msg.title, body: msg.text.slice(0, 240) },
          data: { event: msg.event, order_id: orderId ?? '' },
          android: { priority: 'high', notification: { channel_id: 'orders' } },
        },
      },
    );
    // Remove tokens FCM says are no longer valid.
    const status = (result.response as { error?: { status?: string } })?.error?.status;
    if (status === 'NOT_FOUND' || status === 'UNREGISTERED') {
      await db.from('device_tokens').delete().eq('token', token);
    }
    await db.from('notifications_log').insert({
      channel: 'push',
      recipient: token.slice(0, 16) + '…',
      template: msg.event,
      body: msg.text,
      order_id: orderId ?? null,
      success: result.ok,
      provider_response: result.response,
    });
  }
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------
export async function notifyPhone(
  db: SupabaseClient,
  msisdn: string,
  msg: Message,
  opts: { orderId?: string; userId?: string } = {},
): Promise<boolean> {
  const channels = (Deno.env.get('NOTIFY_CHANNELS') ?? 'whatsapp,sms').split(',').map((c) => c.trim());
  let delivered = false;
  for (const channel of channels) {
    if (channel !== 'whatsapp' && channel !== 'sms') continue;
    const result = channel === 'whatsapp' ? await sendWhatsApp(msisdn, msg) : await sendSms(msisdn, msg);
    const skipped = (result.response as { skipped?: string })?.skipped;
    if (!skipped) {
      await db.from('notifications_log').insert({
        channel,
        recipient: msisdn,
        template: msg.event,
        body: msg.text,
        order_id: opts.orderId ?? null,
        success: result.ok,
        provider_response: result.response,
      });
    }
    if (result.ok) {
      delivered = true;
      break;
    }
  }
  if (opts.userId) {
    await sendPush(db, opts.userId, msg, opts.orderId).catch((e) => console.error('push failed', e));
  }
  if (!delivered) console.warn(`No channel delivered "${msg.event}" to ${prettyPhone(msisdn)}`);
  return delivered;
}
