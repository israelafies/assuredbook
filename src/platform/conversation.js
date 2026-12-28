// Incoming events, replies, takeover, opt-out, outbox and follow-ups.
import { all, one, run, setting, audit, rateLimited, sha256, parseJson, sqlTime } from './core.js';
import { sendMessage, windowOpen } from './whatsapp.js';
import * as ai from './ai.js';
import { setDue } from './timer.js';
import { createSession, tokenFor } from './quiz.js';

const OPT_OUT = /^\s*(stop|unsubscribe|opt[ -]?out|stop messaging me|don'?t message me)\s*[.!]*\s*$/i;
const OPT_IN = /^\s*(start|resume|subscribe)\s*[.!]*\s*$/i;
export const SAFETY_REPLY = 'I am really glad you told me. Your safety comes first. If you are in danger or might hurt yourself, please call 112 now or go to the nearest hospital, and tell someone you trust where you are. I am an automated assistant, so I have also asked a person to look at this chat.';
const LINK_TEXT = 'Your private assessment (this link is only for you):';

export async function storeEvent(env, raw) {
  await run(env, 'INSERT OR IGNORE INTO wa_webhook_events (body_hash, payload) VALUES (?, ?)', await sha256(raw), raw);
}

async function upsertCustomer(env, { bsuid, phone, name }) {
  let row = (bsuid && await one(env, 'SELECT * FROM wa_customers WHERE bsuid = ?', bsuid)) ||
    (phone && await one(env, 'SELECT * FROM wa_customers WHERE phone = ?', phone));
  if (!row) {
    await run(env, 'INSERT OR IGNORE INTO wa_customers (bsuid, phone, name) VALUES (?,?,?)', bsuid, phone, name);
    return one(env, 'SELECT * FROM wa_customers WHERE bsuid = ? OR phone = ?', bsuid, phone);
  }
  await run(env, 'UPDATE OR IGNORE wa_customers SET bsuid = COALESCE(bsuid, ?), phone = COALESCE(?, phone), name = COALESCE(?, name) WHERE id = ?', bsuid, phone, name, row.id);
  return row;
}

const RANK = { queued: 0, sending: 0, sent: 1, delivered: 2, read: 3, failed: 4 };

async function applyEvent(env, deps, payload) {
  if (payload?.object !== 'whatsapp_business_account') return;
  for (const entry of payload.entry || []) for (const change of entry.changes || []) {
    if (change.field !== 'messages') continue;
    const v = change.value || {};
    const pnid = v.metadata?.phone_number_id;
    if (!pnid) continue;
    // If a phone number ID is configured, ignore events for any other number.
    const only = await setting(env, 'wa_phone_number_id') || env.WHATSAPP_PHONE_NUMBER_ID;
    if (only && only !== pnid) continue;
    await run(env, 'INSERT OR IGNORE INTO wa_channels (phone_number_id, display_number, waba_id) VALUES (?,?,?)', pnid, v.metadata.display_phone_number || null, entry.id || null);

    for (const m of v.messages || []) {
      const contact = (v.contacts || []).find(c => (m.from_user_id && c.user_id === m.from_user_id) || (m.from && c.wa_id === m.from)) || {};
      const bsuid = m.from_user_id || contact.user_id || null, phone = m.from || contact.wa_id || null;
      if (!m.id || (!bsuid && !phone) || m.type === 'system' || m.type === 'reaction') continue;
      if (await one(env, 'SELECT 1 FROM wa_messages WHERE wamid = ?', m.id)) continue;
      const customer = await upsertCustomer(env, { bsuid, phone, name: contact.profile?.name || null });
      await run(env, 'INSERT OR IGNORE INTO wa_conversations (customer_id, phone_number_id) VALUES (?,?)', customer.id, pnid);
      const conv = await one(env, 'SELECT * FROM wa_conversations WHERE customer_id = ? AND phone_number_id = ?', customer.id, pnid);
      const body = m.text?.body || m.button?.text || m.interactive?.button_reply?.title || m.interactive?.list_reply?.title || null;
      const at = sqlTime((Number(m.timestamp) || Date.now() / 1000) * 1000);
      await run(env, `INSERT OR IGNORE INTO wa_messages (conversation_id, wamid, direction, sender, kind, body, status, needs_reply, created_at)
        VALUES (?,?,'in','customer',?,?,'received',1,?)`, conv.id, m.id, m.type, body ? body.slice(0, 4000) : `[${m.type} message]`, at);
      // STOP and anything about danger are answered at once.
      await setDue(env, conv.id, !!body && (OPT_OUT.test(body) || deps.AI_SAFETY_RE.test(body)));
      await run(env, "UPDATE wa_conversations SET last_inbound_at = MAX(COALESCE(last_inbound_at,''), ?), updated_at = datetime('now') WHERE id = ?", at, conv.id);
    }
    for (const s of v.statuses || []) {
      if (!s.id || !(s.status in RANK)) continue;
      const error = s.errors?.[0] ? `${s.errors[0].code}: ${s.errors[0].title || ''}` : null;
      await run(env, 'INSERT OR IGNORE INTO wa_delivery_statuses (wamid, status, error) VALUES (?,?,?)', s.id, s.status, error);
      const msg = await one(env, 'SELECT id, status FROM wa_messages WHERE wamid = ?', s.id);
      // Statuses arrive out of order; never move backwards.
      if (msg && RANK[s.status] > RANK[msg.status]) await run(env, "UPDATE wa_messages SET status = ?, error = ?, updated_at = datetime('now') WHERE id = ?", s.status, error, msg.id);
    }
  }
}

export async function processEvents(env, deps) {
  const rows = await all(env, "SELECT * FROM wa_webhook_events WHERE status = 'pending' AND (locked_until IS NULL OR locked_until < datetime('now')) ORDER BY id LIMIT 20");
  for (const ev of rows) {
    const claim = await run(env, "UPDATE wa_webhook_events SET locked_until = datetime('now','+60 seconds'), attempts = attempts + 1 WHERE id = ? AND status = 'pending' AND (locked_until IS NULL OR locked_until < datetime('now'))", ev.id);
    if (!claim.changes) continue;
    try {
      await applyEvent(env, deps, parseJson(ev.payload, null));
      // The raw body is dropped once applied: the messages table already holds what is needed.
      await run(env, "UPDATE wa_webhook_events SET status = 'done', payload = NULL WHERE id = ?", ev.id);
    } catch (err) {
      console.error('Webhook event failed', ev.id, err?.message);
      await run(env, "UPDATE wa_webhook_events SET status = ?, last_error = ?, locked_until = NULL WHERE id = ?",
        ev.attempts + 1 >= 5 ? 'failed' : 'pending', String(err?.message).slice(0, 300), ev.id);
    }
  }
}

export function queueMessage(env, conv, sender, body, kind = 'text') {
  return run(env, "INSERT INTO wa_messages (conversation_id, direction, sender, kind, body, status, epoch) VALUES (?,'out',?,?,?,'queued',?)",
    conv.id, sender, kind, body, conv.epoch);
}

// The one place anything leaves the system. Takeover, opt-out and the 24h window are enforced here.
export async function flushOutbox(env) {
  await run(env, "UPDATE wa_messages SET status = 'failed', error = 'Interrupted while sending (delivery unknown)' WHERE status = 'sending' AND updated_at < datetime('now','-2 minutes')");
  const rows = await all(env, "SELECT id FROM wa_messages WHERE status = 'queued' ORDER BY id LIMIT 20");
  for (const { id } of rows) {
    // Atomic claim: an AI message only goes out if nobody has taken over since it was written.
    const claim = await run(env, `UPDATE wa_messages SET status = 'sending', attempts = attempts + 1, updated_at = datetime('now')
      WHERE id = ? AND status = 'queued' AND (sender != 'ai' OR EXISTS (SELECT 1 FROM wa_conversations c
        WHERE c.id = wa_messages.conversation_id AND c.mode = 'ai' AND c.epoch = wa_messages.epoch))`, id);
    if (!claim.changes) {
      await run(env, "UPDATE wa_messages SET status = 'cancelled' WHERE id = ? AND status = 'queued'", id);
      continue;
    }
    const m = await one(env, `SELECT m.*, c.phone_number_id, c.last_inbound_at, u.phone, u.bsuid, u.opted_out_at
      FROM wa_messages m JOIN wa_conversations c ON c.id = m.conversation_id JOIN wa_customers u ON u.id = c.customer_id WHERE m.id = ?`, id);
    let blocked = null;
    if (m.opted_out_at && m.sender !== 'system') blocked = 'Customer opted out';
    else if (m.kind === 'text' && !windowOpen(m.last_inbound_at)) blocked = 'Outside the 24-hour window: use an approved template';
    const r = blocked ? { ok: false, error: blocked, retry: false }
      : await sendMessage(env, m.phone_number_id, m, m.kind === 'template' ? { template: m.body } : { text: m.body });
    if (r.ok) await run(env, "UPDATE wa_messages SET status = 'sent', wamid = ?, error = NULL WHERE id = ?", r.wamid, id);
    else await run(env, 'UPDATE wa_messages SET status = ?, error = ? WHERE id = ?', r.retry && m.attempts < 3 ? 'queued' : 'failed', r.error, id);
  }
}

export async function journey(env, conversationId) {
  const s = await one(env, 'SELECT * FROM wa_quiz_sessions WHERE conversation_id = ? AND id NOT IN (SELECT session_id FROM wa_book_links) ORDER BY id DESC LIMIT 1', conversationId);
  const sale = await one(env, 'SELECT MAX(offer_seen_at) seen, MAX(checkout_clicked_at) clicked FROM wa_quiz_sessions WHERE conversation_id = ?', conversationId);
  const a = s && await one(env, 'SELECT primary_theme, concern, content FROM wa_assessments WHERE session_id = ?', s.id);
  const paid = await one(env, `SELECT 1 FROM purchases p JOIN wa_quiz_sessions q ON q.public_id = p.attempt_id WHERE q.conversation_id = ? AND p.status = 'paid'`, conversationId);
  return {
    quiz_link_sent: !!s, link_opened: !!s?.opened_at, quiz_completed: !!s?.completed_at, book_presented: !!sale.seen,
    checkout_clicked: !!sale.clicked, payment_confirmed: !!paid,
    assessment: a ? { theme: a.primary_theme, reported_concern: !!a.concern, summary: parseJson(a.content, {}).summary?.slice(0, 500) } : null,
  };
}

const transcriptOf = (msgs) => msgs.map(m => `${m.direction === 'in' ? 'Her' : 'Us'}: ${String(m.body).replace(/https:\/\/\S+\/quiz\/session\/\S+/g, '[quiz link]')}`).join('\n').slice(-6000);

// Every sale goes through Paystack, on a private page, so it can be verified.
async function bookLine(env, deps, origin, conversationId) {
  if (!(await deps.paystack_secret(env))) return null;
  const { price } = await deps.offer_settings(env);
  const s = await one(env, `SELECT q.public_id, q.completed_at, b.session_id AS book_only FROM wa_quiz_sessions q
    LEFT JOIN wa_book_links b ON b.session_id = q.id
    WHERE q.conversation_id = ? AND q.expires_at > datetime('now') ORDER BY (q.completed_at IS NOT NULL) DESC, q.id DESC LIMIT 1`, conversationId);
  let token, completed = false;
  if (s) { token = await tokenFor(env, s.public_id); completed = !!s.completed_at; }
  else {
    token = await createSession(env, conversationId);
    await run(env, 'INSERT INTO wa_book_links (session_id) SELECT MAX(id) FROM wa_quiz_sessions WHERE conversation_id = ?', conversationId);
  }
  return `${await setting(env, 'wa_book_title')} by ${await setting(env, 'wa_book_author')} — ₦${price.toLocaleString('en-NG')}\n${origin}/quiz/session/${token}${completed ? '' : '/book'}`;
}

async function replyTo(env, deps, conv, origin) {
  const msgs = (await all(env, "SELECT * FROM wa_messages WHERE conversation_id = ? AND status NOT IN ('failed','cancelled') ORDER BY id DESC LIMIT 20", conv.id)).reverse();
  const pending = msgs.filter(m => m.needs_reply);
  if (!pending.length) return;
  const done = () => run(env, 'UPDATE wa_messages SET needs_reply = 0 WHERE conversation_id = ? AND needs_reply = 1 AND id <= ?', conv.id, pending.at(-1).id);
  const attention = (why) => run(env, 'UPDATE wa_conversations SET attention = ? WHERE id = ?', why, conv.id);
  const customer = await one(env, 'SELECT * FROM wa_customers WHERE id = ?', conv.customer_id);
  const latest = pending.map(m => m.body).join('\n');

  if (pending.some(m => OPT_OUT.test(m.body))) {
    await run(env, "UPDATE wa_customers SET opted_out_at = datetime('now') WHERE id = ?", customer.id);
    await run(env, "UPDATE wa_messages SET status = 'cancelled' WHERE conversation_id = ? AND status = 'queued'", conv.id);
    await queueMessage(env, conv, 'system', 'Okay, we will not send you any more messages. Reply START if you change your mind.');
    return done();
  }
  if (customer.opted_out_at) {
    if (!pending.some(m => OPT_IN.test(m.body))) return done();
    await run(env, 'UPDATE wa_customers SET opted_out_at = NULL WHERE id = ?', customer.id);
  }
  // Danger or self-harm: no sale, no quiz, hand to a person. Runs even if automation is off for this chat.
  if (deps.AI_SAFETY_RE.test(latest)) {
    await run(env, "UPDATE wa_conversations SET mode = 'human', epoch = epoch + 1, attention = 'SAFETY: read now' WHERE id = ?", conv.id);
    await queueMessage(env, conv, 'system', SAFETY_REPLY);
    return done();
  }
  if (conv.mode !== 'ai' || await setting(env, 'wa_automation') !== '1') return done();
  if (await rateLimited(env, 'ai-reply:' + conv.id, 15, 600)) { await attention('Too many messages in 10 minutes'); return done(); }

  const transcript = transcriptOf(msgs);
  const state = await journey(env, conv.id);
  const summary = await ai.summarize(env, transcript);
  if (summary) await run(env, 'UPDATE wa_conversations SET summary = ?, facts = ? WHERE id = ?',
    [summary.summary, ...summary.reported_facts.map(f => 'Reported: ' + f), ...summary.fears.map(f => 'Fear: ' + f), summary.past_experience && 'Past: ' + summary.past_experience].filter(Boolean).join('\n').slice(0, 3000),
    JSON.stringify({ covered_topics: summary.covered_topics, signals: summary.signals }), conv.id);
  const maxChars = Math.min(900, Math.max(120, parseInt(await setting(env, 'wa_max_reply_chars'), 10) || 450));
  const out = await ai.assistantReply(env, { transcript, state, maxChars });
  if (!out || !out.reply?.trim() || ai.BANNED.test(out.reply)) {
    await attention('AI could not write a safe reply');
    return done();
  }
  let reply = out.reply.replace(/https?:\/\/\S+|www\.\S+|₦\s?[\d,]+/g, '').trim().slice(0, maxChars);
  if (out.action === 'handoff') await attention('Customer needs a person');
  if (out.action === 'offer_quiz' && !state.quiz_completed && !state.payment_confirmed) {
    // At most 3 links per chat per day.
    if (!(await rateLimited(env, 'quiz-link:' + conv.id, 3, 86400))) reply += `\n\n${LINK_TEXT}\n${origin}/quiz/session/${await createSession(env, conv.id)}`;
  }
  if (out.action === 'present_book' && !state.payment_confirmed) {
    const line = await bookLine(env, deps, origin, conv.id);
    if (line) reply += '\n\n' + line;
    else await attention('Paystack key is missing: book link not sent');
    await run(env, "UPDATE wa_quiz_sessions SET offer_seen_at = COALESCE(offer_seen_at, datetime('now')) WHERE conversation_id = ?", conv.id);
  }
  await queueMessage(env, conv, 'ai', reply);
  return done();
}

export async function processReplies(env, deps, origin) {
  const rows = await all(env, `SELECT DISTINCT c.id FROM wa_conversations c JOIN wa_messages m ON m.conversation_id = c.id
    LEFT JOIN wa_reply_due d ON d.conversation_id = c.id
    WHERE m.needs_reply = 1 AND (d.due_at IS NULL OR d.due_at <= datetime('now')) AND (c.locked_until IS NULL OR c.locked_until < datetime('now')) LIMIT 10`);
  for (const { id } of rows) {
    const claim = await run(env, "UPDATE wa_conversations SET locked_until = datetime('now','+90 seconds') WHERE id = ? AND (locked_until IS NULL OR locked_until < datetime('now'))", id);
    if (!claim.changes) continue;
    try { await replyTo(env, deps, await one(env, 'SELECT * FROM wa_conversations WHERE id = ?', id), origin); }
    catch (err) { console.error('Reply failed for conversation', id, err?.message); }
    finally { await run(env, 'UPDATE wa_conversations SET locked_until = NULL WHERE id = ?', id); }
  }
}

export async function takeOver(env, conversationId, mode, actor) {
  await run(env, "UPDATE wa_conversations SET mode = ?, epoch = epoch + 1, attention = NULL, updated_at = datetime('now') WHERE id = ?", mode, conversationId);
  if (mode !== 'ai') await run(env, "UPDATE wa_messages SET status = 'cancelled' WHERE conversation_id = ? AND status = 'queued' AND sender = 'ai'", conversationId);
  // Old messages are not answered again when AI resumes.
  await run(env, 'UPDATE wa_messages SET needs_reply = 0 WHERE conversation_id = ?', conversationId);
  await audit(env, actor, 'mode_' + mode, conversationId);
}

// At most one reminder and one after-result note per session, only inside the free-reply window.
export async function followUps(env, deps) {
  if (await setting(env, 'wa_followups') !== '1' || await setting(env, 'wa_automation') !== '1') return;
  const hours = Math.min(20, Math.max(1, parseInt(await setting(env, 'wa_followup_after_hours'), 10) || 3));
  const cutoff = sqlTime(Date.now() - hours * 36e5);
  const rows = await all(env, `SELECT s.*, c.epoch, c.last_inbound_at FROM wa_quiz_sessions s JOIN wa_conversations c ON c.id = s.conversation_id
    JOIN wa_customers u ON u.id = c.customer_id
    WHERE c.mode = 'ai' AND u.opted_out_at IS NULL AND s.expires_at > datetime('now')
      AND s.id = (SELECT MAX(id) FROM wa_quiz_sessions x WHERE x.conversation_id = s.conversation_id AND x.id NOT IN (SELECT session_id FROM wa_book_links))
      AND COALESCE(s.completed_at, s.created_at) < ? AND c.last_inbound_at < ?`, cutoff, cutoff);
  for (const s of rows) {
    if (!windowOpen(s.last_inbound_at)) continue;
    const state = await journey(env, s.conversation_id);
    if (state.payment_confirmed) continue;
    const kind = s.completed_at ? 'after_result' : 'quiz_reminder';
    const added = await run(env, "INSERT OR IGNORE INTO wa_followups (session_id, kind, status) VALUES (?,?,'queued')", s.id, kind);
    if (!added.changes) continue;
    const text = kind === 'quiz_reminder'
      ? 'Just checking in. Your private assessment is still waiting in the link above, whenever you are ready. Reply STOP if you would rather not hear from me.'
      : 'I hope your result gave you something useful. If a part of it is on your mind, you can tell me here. Reply STOP to stop messages.';
    await queueMessage(env, { id: s.conversation_id, epoch: s.epoch }, 'ai', text);
  }
}

export async function retention(env) {
  const days = Math.max(30, parseInt(await setting(env, 'wa_retention_days'), 10) || 180);
  const old = `datetime('now','-${days} days')`;
  await run(env, `UPDATE wa_messages SET body = '[deleted by retention]' WHERE created_at < ${old} AND body != '[deleted by retention]'`);
  await run(env, `UPDATE wa_conversations SET summary = NULL, facts = NULL WHERE updated_at < ${old}`);
  await run(env, `DELETE FROM wa_webhook_events WHERE created_at < ${old}`);
  await run(env, `DELETE FROM wa_quiz_answers WHERE created_at < ${old}`);
  await run(env, 'DELETE FROM wa_rate_limits WHERE expires_at < ?', Math.floor(Date.now() / 1000));
}

export async function deleteCustomer(env, customerId, actor) {
  const convs = await all(env, 'SELECT id FROM wa_conversations WHERE customer_id = ?', customerId);
  for (const { id } of convs) {
    await run(env, 'DELETE FROM wa_delivery_statuses WHERE wamid IN (SELECT wamid FROM wa_messages WHERE conversation_id = ?)', id);
    await run(env, 'DELETE FROM wa_messages WHERE conversation_id = ?', id);
    const sessions = await all(env, 'SELECT id FROM wa_quiz_sessions WHERE conversation_id = ?', id);
    for (const s of sessions) {
      await run(env, 'DELETE FROM wa_quiz_answers WHERE question_id IN (SELECT id FROM wa_quiz_questions WHERE session_id = ?)', s.id);
      for (const t of ['wa_quiz_questions', 'wa_assessments', 'wa_followups']) await run(env, `DELETE FROM ${t} WHERE session_id = ?`, s.id);
    }
    await run(env, 'DELETE FROM wa_quiz_sessions WHERE conversation_id = ?', id);
    await run(env, 'DELETE FROM wa_conversations WHERE id = ?', id);
  }
  await run(env, 'DELETE FROM wa_customers WHERE id = ?', customerId);
  await audit(env, actor, 'delete_customer', customerId);
}
