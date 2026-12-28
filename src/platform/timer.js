// Natural reply pacing. The wait grows with the length of what she wrote.
// A Durable Object alarm wakes the Worker at the right second; the one-minute cron is the backup.
import { all, run, setting, sqlTime } from './core.js';

export const linesIn = (text) => String(text).split('\n').reduce((n, l) => n + Math.max(1, Math.ceil(l.length / 40)), 0);

export async function replyDelaySeconds(env, texts, random = Math.random) {
  const number = async (key, fallback) => { const v = Number(await setting(env, key)); return Number.isFinite(v) && v >= 0 ? v : fallback; };
  const perLine = await number('wa_delay_per_line', 6);
  if (!perLine) return 0;
  const min = await number('wa_delay_min', 10), max = Math.min(600, await number('wa_delay_max', 90));
  const lines = texts.reduce((n, t) => n + linesIn(t), 0);
  // +-15% so it is never exactly the same.
  return Math.round(Math.min(max, Math.max(min, lines * perLine * (0.85 + random() * 0.3))));
}

// Each new message restarts the wait, so several quick messages get one answer.
export async function setDue(env, conversationId, urgent) {
  const rows = await all(env, 'SELECT body FROM wa_messages WHERE conversation_id = ? AND needs_reply = 1', conversationId);
  const seconds = urgent ? 0 : await replyDelaySeconds(env, rows.map(r => r.body));
  await run(env, `INSERT INTO wa_reply_due (conversation_id, due_at) VALUES (?, ?)
    ON CONFLICT(conversation_id) DO UPDATE SET due_at = excluded.due_at`, conversationId, sqlTime(Date.now() + seconds * 1000));
}

export async function scheduleAlarms(env, origin) {
  if (!env.REPLY_TIMER) return;
  const rows = await all(env, `SELECT d.conversation_id id, d.due_at FROM wa_reply_due d WHERE d.due_at > datetime('now')
    AND EXISTS (SELECT 1 FROM wa_messages m WHERE m.conversation_id = d.conversation_id AND m.needs_reply = 1)`);
  for (const r of rows) {
    const stub = env.REPLY_TIMER.get(env.REPLY_TIMER.idFromName(String(r.id)));
    await stub.fetch('https://timer/set', { method: 'POST', body: JSON.stringify({ at: Date.parse(r.due_at.replace(' ', 'T') + 'Z') + 1000, origin }) });
  }
}
