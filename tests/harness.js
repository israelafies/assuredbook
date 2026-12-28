// A small D1 stand-in on node:sqlite, plus fake Meta, OpenAI and Paystack. Everything here is synthetic.
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { createHmac } from 'node:crypto';
import worker from '../src/index.js';

const root = new URL('..', import.meta.url);
const read = (f) => readFileSync(new URL(f, root), 'utf8');

function d1(db) {
  const stmt = (sql, binds = []) => ({
    bind: (...b) => stmt(sql, b),
    async first() { return db.prepare(sql).get(...binds) ?? null; },
    async all() { return { results: db.prepare(sql).all(...binds) }; },
    async run() { const r = db.prepare(sql).run(...binds); return { meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } }; },
  });
  return { prepare: (sql) => stmt(sql), async batch(list) { const out = []; for (const s of list) out.push(await s.run()); return out; } };
}

export const fake = { sent: [], openai: null, paystack: new Map(), graphStatus: 200, calls: [] };
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });

globalThis.fetch = async (input, init = {}) => {
  const url = String(input), body = init.body ? JSON.parse(init.body) : null;
  fake.calls.push(url);
  if (url.startsWith('https://graph.facebook.com/')) {
    if (fake.graphStatus !== 200) return json({ error: { code: 130429, message: 'rate limit' } }, fake.graphStatus);
    fake.sent.push({ url, body });
    return json({ messages: [{ id: 'wamid.out' + fake.sent.length }] });
  }
  if (url === 'https://api.openai.com/v1/responses') {
    const task = body.text.format.name;
    const value = fake.openai ? await fake.openai(task, body) : null;
    if (!value) return json({ error: { code: 'server_error' } }, 400);
    return json({ output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify(value) }] }], usage: { input_tokens: 500, output_tokens: 100 } });
  }
  if (url === 'https://api.paystack.co/transaction/initialize') {
    fake.paystack.set(body.reference, { status: 'pending', reference: body.reference, currency: 'NGN', amount: body.amount });
    return json({ status: true, data: { authorization_url: 'https://checkout.paystack.com/' + body.reference } });
  }
  if (url.startsWith('https://api.paystack.co/transaction/verify/')) return json({ status: true, data: fake.paystack.get(url.split('/').pop()) });
  throw new Error('Unexpected network call: ' + url);
};

export function makeEnv(extra = {}) {
  const db = new DatabaseSync(':memory:');
  db.exec(read('schema.sql'));
  db.exec(read('migrations/0001_platform.sql'));
  db.exec(read('migrations/0002_delay_and_book_links.sql'));
  Object.assign(fake, { sent: [], openai: null, paystack: new Map(), graphStatus: 200, calls: [] });
  const env = {
    DB: d1(db), APP_SECRET: 'test-secret-not-real', APP_URL: 'https://example.test',
    WHATSAPP_APP_SECRET: 'meta-app-secret-test', WHATSAPP_VERIFY_TOKEN: 'verify-me', WHATSAPP_ACCESS_TOKEN: 'test-token',
    OPENAI_API_KEY: 'sk-test', PAYSTACK_SECRET_KEY: 'sk_test_fake', ...extra,
  };
  const setting = (k, v) => db.prepare('INSERT OR REPLACE INTO settings ("key", value) VALUES (?, ?)').run(k, v);
  setting('wa_automation', '1');
  setting('wa_delay_per_line', '0'); // no waiting in tests unless a test asks for it
  return { env, db, setting, q: (sql, ...b) => db.prepare(sql).all(...b) };
}

export async function call(env, path, init = {}) {
  const jobs = [];
  const res = await worker.fetch(new Request('https://example.test' + path, init), env, { waitUntil: (p) => jobs.push(p) });
  await Promise.all(jobs);
  return res;
}
export const cron = (env) => worker.scheduled({}, env);
export const form = (data) => ({ method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(data).toString() });

let n = 0;
export function inbound(text, { from = '2348000000001', id = 'wamid.in' + (++n), bsuid = 'NG.TestUser1', phone = true } = {}) {
  return { object: 'whatsapp_business_account', entry: [{ id: 'WABA_TEST', changes: [{ field: 'messages', value: {
    messaging_product: 'whatsapp', metadata: { phone_number_id: 'PNID_TEST', display_phone_number: '15550000000' },
    contacts: [{ user_id: bsuid, ...(phone ? { wa_id: from } : {}), profile: { name: 'Test Woman' } }],
    messages: [{ id, from_user_id: bsuid, ...(phone ? { from } : {}), timestamp: String(Math.floor(Date.now() / 1000)), type: 'text', text: { body: text } }],
  } }] }] };
}
export function deliver(env, payload, secret = env.WHATSAPP_APP_SECRET) {
  const body = JSON.stringify(payload);
  return call(env, '/webhooks/whatsapp', { method: 'POST', headers: { 'X-Hub-Signature-256': 'sha256=' + createHmac('sha256', secret).update(body).digest('hex') }, body });
}

// A believable stand-in for the model.
export function scriptedAI(overrides = {}) {
  return (task) => overrides[task] !== undefined ? overrides[task] : ({
    context_summary: { summary: 'Her boyfriend became distant and ignores calls.', reported_facts: ['He ignores her calls'], fears: ['He may leave'], past_experience: '', covered_topics: ['current_change', 'trigger'], signals: ['present_concern'] },
    assistant_reply: { reply: 'That sounds unsettling. A short assessment can help you see what is shaping the worry.', action: 'offer_quiz' },
    adaptive_question: null, assessment: null, guidance: null, sales_bridge: null,
  })[task];
}

export const linkFrom = (msg) => msg.body.text.body.match(/https:\/\/example\.test(\/quiz\/session\/[\w-]{43})/)?.[1];

export async function finishQuiz(env, path) {
  const seen = [];
  for (let i = 0; i < 12; i++) {
    let res = await call(env, path + '?go=1');
    if (res.status === 303) res = await call(env, res.headers.get('Location'));
    const html = await res.text();
    const qid = html.match(/name="q" value="(\d+)"/)?.[1];
    if (!qid) return { html, seen };
    seen.push(html.match(/<h1>(.*?)<\/h1>/)[1]);
    await call(env, path + '/answer', form(html.includes('<textarea') ? { q: qid, text: '' } : { q: qid, a: '0' }));
  }
  throw new Error('Quiz did not end');
}
