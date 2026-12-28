// Shared helpers: settings, hashing, time, rate limit, audit.
export const enc = new TextEncoder();
export const hex = (buf) => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
export const sha256 = async (text) => hex(await crypto.subtle.digest('SHA-256', enc.encode(text)));
export function randomToken(bytes = 32) {
  const a = crypto.getRandomValues(new Uint8Array(bytes));
  return btoa(String.fromCharCode(...a)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function safeEqual(a, b) {
  a = String(a); b = String(b);
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// D1's datetime('now') format, UTC.
export const sqlTime = (ms) => new Date(ms).toISOString().slice(0, 19).replace('T', ' ');
export const parseJson = (s, fallback) => { try { return JSON.parse(s) ?? fallback; } catch { return fallback; } };

export const all = async (env, sql, ...b) => (await env.DB.prepare(sql).bind(...b).all()).results || [];
export const one = (env, sql, ...b) => env.DB.prepare(sql).bind(...b).first();
export const run = async (env, sql, ...b) => (await env.DB.prepare(sql).bind(...b).run()).meta;

export const DEFAULTS = {
  wa_automation: '0',
  wa_assistant_instructions: '',
  wa_sales_instructions: '',
  wa_tone: 'warm, plain simple English, calm',
  wa_max_reply_chars: '450',
  wa_max_questions: '6',
  wa_link_days: '7',
  wa_followups: '1',
  wa_followup_after_hours: '3',
  wa_retention_days: '180',
  wa_model_chat: 'gpt-6-luna',
  wa_model_assessment: 'gpt-6.1-terra',
  // USD per 1M tokens: model:input:output
  wa_model_prices: 'gpt-6-luna:0.10:0.50,gpt-6.1-terra:1:5,gpt-6.2-sol:2:10',
  wa_delay_per_line: '6',
  wa_delay_min: '10',
  wa_delay_max: '90',
  wa_book_title: 'Rest & Assured: When Fear Takes Over Your Relationship',
  wa_book_author: 'Beatrice',
  wa_template_language: 'en_US',
  wa_business_account_id: '',
  wa_phone_number_id: '',
};

export async function setting(env, key) {
  const row = await one(env, 'SELECT value FROM settings WHERE "key" = ?', key);
  return row && row.value !== null && row.value !== '' ? row.value : (DEFAULTS[key] ?? '');
}
export const setSetting = (env, key, value) => run(env,
  `INSERT INTO settings ("key", value, updated_at) VALUES (?, ?, datetime('now'))
   ON CONFLICT("key") DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`, key, String(value));

export const audit = (env, actor, action, target = '') =>
  run(env, 'INSERT INTO wa_audit_log (actor, action, target) VALUES (?, ?, ?)', actor, action, String(target));

export async function rateLimited(env, key, max, windowSeconds) {
  const now = Math.floor(Date.now() / 1000);
  const bucket = key + ':' + Math.floor(now / windowSeconds);
  const row = await one(env,
    `INSERT INTO wa_rate_limits (bucket, hits, expires_at) VALUES (?, 1, ?)
     ON CONFLICT(bucket) DO UPDATE SET hits = hits + 1 RETURNING hits`, bucket, now + windowSeconds * 2);
  return row.hits > max;
}
