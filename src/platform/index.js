// Entry points the existing Worker calls.
import { rateLimited } from './core.js';
import { verifyHandshake, validSignature } from './whatsapp.js';
import { storeEvent, processEvents, processReplies, flushOutbox, followUps, retention } from './conversation.js';
import { scheduleAlarms } from './timer.js';
export { privacyPage } from './privacy.js';
export { handleQuizRoute } from './quiz-pages.js';
export { handleDashboard } from './dashboard.js';
export { rateLimited };

export async function work(env, deps, origin) {
  await processEvents(env, deps);
  const base = String(env.APP_URL || origin).replace(/\/+$/, '');
  await scheduleAlarms(env, base);
  await processReplies(env, deps, base);
  await flushOutbox(env);
}

// Durable Object: one per conversation, holding one alarm.
export class ReplyTimerBase {
  constructor(state, env, deps) { this.state = state; this.env = env; this.deps = deps; }
  async fetch(request) {
    const { at, origin } = await request.json();
    await this.state.storage.put('origin', origin);
    await this.state.storage.setAlarm(at);
    return new Response('OK');
  }
  async alarm() { await work(this.env, this.deps, await this.state.storage.get('origin')); }
}

export async function handleWebhook(request, env, exec, deps, url) {
  if (request.method === 'GET') return verifyHandshake(env, url);
  if (request.method !== 'POST') return new Response('Method not allowed', { status: 405 });
  const raw = await request.arrayBuffer();
  if (raw.byteLength > 3_000_000) return new Response('Too large', { status: 413 });
  if (!(await validSignature(env, raw, request.headers.get('X-Hub-Signature-256')))) return new Response('Invalid signature', { status: 401 });
  // Stored before we answer 200; processed afterwards. The cron retries anything left.
  await storeEvent(env, new TextDecoder().decode(raw));
  const job = work(env, deps, url.origin).catch(err => console.error('Webhook work failed', err?.message));
  if (exec?.waitUntil) exec.waitUntil(job); else await job;
  return new Response('OK');
}

export async function cron(env, deps) {
  await processEvents(env, deps);
  // Without APP_URL a quiz link cannot be built from a cron run.
  if (env.APP_URL) await processReplies(env, deps, String(env.APP_URL).replace(/\/+$/, ''));
  await followUps(env, deps);
  await flushOutbox(env);
  await retention(env);
}
