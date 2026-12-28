// Official WhatsApp Business Platform Cloud API only.
// Docs: developers.facebook.com/documentation/business-messaging/whatsapp
import { enc, hex, safeEqual, setting } from './core.js';

export const DEFAULT_GRAPH_VERSION = 'v27.0';
export const WINDOW_MS = 24 * 60 * 60 * 1000;

export async function validSignature(env, rawBytes, header) {
  if (!env.WHATSAPP_APP_SECRET || !String(header || '').startsWith('sha256=')) return false;
  const key = await crypto.subtle.importKey('raw', enc.encode(env.WHATSAPP_APP_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return safeEqual(hex(await crypto.subtle.sign('HMAC', key, rawBytes)), header.slice(7).toLowerCase());
}

export function verifyHandshake(env, url) {
  const q = url.searchParams;
  if (q.get('hub.mode') === 'subscribe' && env.WHATSAPP_VERIFY_TOKEN && safeEqual(q.get('hub.verify_token') || '', env.WHATSAPP_VERIFY_TOKEN)) {
    return new Response(q.get('hub.challenge') || '', { status: 200, headers: { 'Content-Type': 'text/plain' } });
  }
  return new Response('Forbidden', { status: 403 });
}

export const windowOpen = (lastInboundAt, now = Date.now()) =>
  !!lastInboundAt && now - Date.parse(lastInboundAt.replace(' ', 'T') + 'Z') < WINDOW_MS - 60_000;

// Returns { ok, wamid } or { ok:false, error, retry }. Only a 429 is safe to retry:
// after a timeout or 5xx Meta may already have accepted it, and a retry would message her twice.
export async function sendMessage(env, phoneNumberId, customer, content) {
  if (!env.WHATSAPP_ACCESS_TOKEN) return { ok: false, error: 'WHATSAPP_ACCESS_TOKEN is not set', retry: false };
  const version = env.WHATSAPP_GRAPH_VERSION || DEFAULT_GRAPH_VERSION;
  const body = { messaging_product: 'whatsapp', recipient_type: 'individual' };
  // Phone number when Meta gives us one, otherwise the business-scoped user ID.
  if (customer.phone) body.to = customer.phone; else body.recipient = customer.bsuid;
  if (content.template) {
    body.type = 'template';
    body.template = { name: content.template, language: { code: await setting(env, 'wa_template_language') } };
  } else {
    body.type = 'text';
    body.text = { preview_url: /https:\/\//.test(content.text), body: content.text };
  }
  try {
    const res = await fetch(`https://graph.facebook.com/${version}/${encodeURIComponent(phoneNumberId)}/messages`, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + env.WHATSAPP_ACCESS_TOKEN, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    });
    const data = await res.json().catch(() => null);
    const wamid = data?.messages?.[0]?.id;
    if (res.ok && wamid) return { ok: true, wamid };
    const e = data?.error;
    return { ok: false, retry: res.status === 429, error: e ? `${e.code}: ${e.message}`.slice(0, 300) : 'HTTP ' + res.status };
  } catch (err) {
    return { ok: false, retry: false, error: 'Network error or timeout (delivery unknown)' };
  }
}
