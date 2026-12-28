import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { makeEnv, fake, call, cron, form, inbound, deliver, scriptedAI, linkFrom, finishQuiz } from './harness.js';
import { validateQuestion, score, BANK } from '../src/platform/quiz.js';
import { replyDelaySeconds } from '../src/platform/timer.js';

test('webhook verification handshake', async () => {
  const { env } = makeEnv();
  const ok = await call(env, '/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=verify-me&hub.challenge=12345');
  assert.equal(await ok.text(), '12345');
  assert.equal((await call(env, '/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=1')).status, 403);
});

test('bad signature is rejected and nothing is stored', async () => {
  const { env, q } = makeEnv();
  assert.equal((await deliver(env, inbound('hello'), 'wrong-secret')).status, 401);
  assert.equal(q('SELECT * FROM wa_webhook_events').length, 0);
});

test('full journey: message, link, adaptive quiz, result, verified payment, status known to assistant', async () => {
  const { env, q } = makeEnv();
  fake.openai = scriptedAI();
  assert.equal((await deliver(env, inbound('My boyfriend has become distant and ignores my calls'))).status, 200);
  assert.equal(fake.sent.length, 1);
  assert.equal(fake.sent[0].body.to, '2348000000001');
  assert.match(fake.sent[0].url, /\/v27\.0\/PNID_TEST\/messages$/);
  const path = linkFrom(fake.sent[0]);
  assert.ok(path, 'link sent');
  assert.equal(q('SELECT * FROM wa_quiz_sessions WHERE token_hash = ?', path.split('/').pop()).length, 0, 'raw token not stored');

  const intro = await (await call(env, path)).text();
  assert.match(intro, /Start/);
  assert.doesNotMatch(intro, /distant|2348000000001/, 'no private context on the page');

  const { html, seen } = await finishQuiz(env, path);
  assert.ok(seen.length >= 3 && seen.length <= 6, 'asked ' + seen.length);
  assert.ok(!seen.some(t => /anything changed|keeping you anxious/i.test(t)), 'does not ask what the chat covered');
  assert.equal(new Set(seen).size, seen.length);
  assert.match(html, /Your private result/);
  assert.match(html, /₦2,000/);

  // Reopening is safe and does not regenerate.
  assert.match(await (await call(env, path)).text(), /Your private result/);
  assert.equal(q('SELECT * FROM wa_assessments').length, 1);

  const pay = await call(env, path + '/checkout', form({ email: 'test@example.com' }));
  assert.equal(pay.status, 303);
  const [order] = q('SELECT * FROM purchases');
  assert.equal(order.amount_kobo, 200000);
  assert.equal(order.status, 'pending');

  // Browser return alone must not mark it paid.
  await call(env, '/payment/callback?reference=' + order.reference);
  assert.equal(q('SELECT status FROM purchases')[0].status, 'pending');

  const event = JSON.stringify({ event: 'charge.success', data: { reference: order.reference } });
  const sig = createHmac('sha512', env.PAYSTACK_SECRET_KEY).update(event).digest('hex');
  assert.equal((await call(env, '/api/paystack/webhook', { method: 'POST', headers: { 'x-paystack-signature': 'bad' }, body: event })).status, 401);
  fake.paystack.get(order.reference).status = 'success';
  for (let i = 0; i < 2; i++) await call(env, '/api/paystack/webhook', { method: 'POST', headers: { 'x-paystack-signature': sig }, body: event });
  assert.equal(q("SELECT * FROM purchases WHERE status = 'paid'").length, 1);
  assert.equal(q("SELECT * FROM events WHERE event_type = 'purchase'").length, 1, 'counted once');

  let state;
  fake.openai = (task, body) => { if (task === 'assistant_reply') state = body.input; return scriptedAI({ assistant_reply: { reply: 'Glad you have it.', action: 'present_book' } })(task); };
  await deliver(env, inbound('I have paid'));
  assert.match(state, /"payment_confirmed":true/);
  assert.match(state, /"quiz_completed":true/);
  assert.doesNotMatch(fake.sent.at(-1).body.text.body, /selar|₦/, 'no re-selling to a buyer');
});

test('AI-generated question and assessment are used when valid', async () => {
  const { env, q } = makeEnv();
  let asked = 0;
  fake.openai = scriptedAI({
    assessment: { heading: 'What stands out', summary: 'You reported he is distant.', reported_facts: ['Distant'], interpretations: ['It may be stress or something else'], present_day: 'Talk to him.', past_influence: '', watchfulness: '', uncertain: ['Why'] },
    guidance: { steps: ['Note facts'], exercise: 'Write it down', how_to_talk: 'Say what you noticed.' },
    sales_bridge: { text: 'The book covers this.' },
  });
  const base = fake.openai;
  fake.openai = (task, body) => task === 'adaptive_question' && asked++ === 0
    ? { topic: 'evidence', type: 'single', question: 'When did you first notice the calls going unanswered?', options: [{ text: 'This week', weights: [{ theme: 'present_concern', weight: 9 }] }, { text: 'Months ago', weights: [] }] }
    : base(task, body);
  await deliver(env, inbound('He is distant'));
  const { html } = await finishQuiz(env, linkFrom(fake.sent[0]));
  assert.match(html, /What stands out/);
  assert.equal(q("SELECT * FROM wa_quiz_questions WHERE source = 'ai'").length, 1);
  assert.ok(q('SELECT SUM(cost_usd) c FROM wa_ai_usage')[0].c > 0);
});

test('unsafe AI output is replaced by the written assessment', async () => {
  const { env, q } = makeEnv();
  fake.openai = scriptedAI({ assessment: { heading: 'x', summary: 'He is definitely cheating. You have PTSD.', reported_facts: [], interpretations: [], present_day: '', past_influence: '', watchfulness: '', uncertain: [] } });
  await deliver(env, inbound('He is distant'));
  const { html } = await finishQuiz(env, linkFrom(fake.sent[0]));
  assert.match(html, /Your private result/);
  assert.doesNotMatch(html, /PTSD|definitely cheating/);
  assert.equal(q('SELECT source FROM wa_assessments')[0].source, 'written');
});

test('duplicate webhooks produce one message and one reply', async () => {
  const { env, q } = makeEnv();
  fake.openai = scriptedAI();
  const payload = inbound('hi', { id: 'wamid.same' });
  await deliver(env, payload); await deliver(env, payload);
  assert.equal(q("SELECT * FROM wa_messages WHERE direction = 'in'").length, 1);
  assert.equal(fake.sent.length, 1);
});

test('customer without a shared phone number is answered by business-scoped ID', async () => {
  const { env } = makeEnv();
  fake.openai = scriptedAI();
  await deliver(env, inbound('hi', { phone: false, bsuid: 'NG.OnlyBsuid' }));
  assert.equal(fake.sent[0].body.recipient, 'NG.OnlyBsuid');
  assert.equal(fake.sent[0].body.to, undefined);
});

test('takeover while the AI is thinking cancels its reply', async () => {
  const { env, db, q } = makeEnv();
  fake.openai = (task, body) => {
    if (task === 'assistant_reply') db.exec("UPDATE wa_conversations SET mode = 'human', epoch = epoch + 1");
    return scriptedAI()(task, body);
  };
  await deliver(env, inbound('hello'));
  assert.equal(fake.sent.length, 0);
  assert.equal(q("SELECT status FROM wa_messages WHERE sender = 'ai'")[0].status, 'cancelled');
});

test('STOP opts out, START opts back in', async () => {
  const { env } = makeEnv();
  fake.openai = scriptedAI();
  await deliver(env, inbound('STOP'));
  assert.equal(fake.sent.length, 1);
  await deliver(env, inbound('are you there'));
  assert.equal(fake.sent.length, 1);
  await deliver(env, inbound('start'));
  assert.equal(fake.sent.length, 2);
});

test('danger message: no AI, no sale, handed to a person', async () => {
  const { env, q } = makeEnv();
  fake.openai = scriptedAI();
  await deliver(env, inbound('he threatened me last night'));
  assert.match(fake.sent[0].body.text.body, /112/);
  assert.ok(!fake.calls.some(u => u.includes('openai')));
  assert.equal(q('SELECT mode FROM wa_conversations')[0].mode, 'human');
});

test('automation off, and AI outage: message is kept, nothing sent', async () => {
  const { env, setting, q } = makeEnv();
  setting('wa_automation', '0');
  await deliver(env, inbound('hello'));
  setting('wa_automation', '1');
  await deliver(env, inbound('hello again'));   // fake OpenAI returns errors
  assert.equal(fake.sent.length, 0);
  assert.equal(q('SELECT attention FROM wa_conversations')[0].attention, 'AI could not write a safe reply');
  assert.equal(q("SELECT * FROM wa_messages WHERE direction = 'in'").length, 2);
});

test('rate-limited send is retried by cron; status updates never go backwards', async () => {
  const { env, q } = makeEnv();
  fake.openai = scriptedAI();
  fake.graphStatus = 429;
  await deliver(env, inbound('hello'));
  assert.equal(q("SELECT status FROM wa_messages WHERE sender = 'ai'")[0].status, 'queued');
  fake.graphStatus = 200;
  await cron(env);
  assert.equal(q("SELECT status FROM wa_messages WHERE sender = 'ai'")[0].status, 'sent');
  const status = (s) => ({ object: 'whatsapp_business_account', entry: [{ id: 'WABA_TEST', changes: [{ field: 'messages', value: { metadata: { phone_number_id: 'PNID_TEST' }, statuses: [{ id: 'wamid.out1', status: s }] } }] }] });
  await deliver(env, status('read')); await deliver(env, status('delivered'));
  assert.equal(q("SELECT status FROM wa_messages WHERE sender = 'ai'")[0].status, 'read');
});

test('no free-form message outside the 24-hour window', async () => {
  const { env, db, q } = makeEnv();
  fake.openai = scriptedAI();
  await deliver(env, inbound('hello'));
  db.exec("UPDATE wa_conversations SET last_inbound_at = datetime('now','-30 hours'); UPDATE wa_messages SET status = 'queued', wamid = NULL WHERE sender = 'ai'");
  fake.sent.length = 0;
  await cron(env);
  assert.equal(fake.sent.length, 0);
  assert.match(q("SELECT error FROM wa_messages WHERE sender = 'ai'")[0].error, /24-hour/);
});

test('one reminder only, not repeated', async () => {
  const { env, db } = makeEnv();
  fake.openai = scriptedAI();
  await deliver(env, inbound('hello'));
  db.exec("UPDATE wa_conversations SET last_inbound_at = datetime('now','-5 hours'); UPDATE wa_quiz_sessions SET created_at = datetime('now','-5 hours')");
  await cron(env); await cron(env);
  assert.equal(fake.sent.length, 2);
  assert.match(fake.sent[1].body.text.body, /STOP/);
});

test('expired and guessed links give nothing', async () => {
  const { env, db } = makeEnv();
  fake.openai = scriptedAI();
  await deliver(env, inbound('hello'));
  const path = linkFrom(fake.sent[0]);
  assert.equal((await call(env, '/quiz/session/' + 'A'.repeat(43))).status, 404);
  db.exec("UPDATE wa_quiz_sessions SET expires_at = datetime('now','-1 minute')");
  assert.equal((await call(env, path)).status, 404);
});

test('dashboard: login required, CSRF enforced, takeover and reply work', async () => {
  const { env, q } = makeEnv();
  fake.openai = scriptedAI();
  await deliver(env, inbound('<script>alert(1)</script> hello'));
  const anon = await call(env, '/admin/wa');
  assert.equal(anon.headers.get('Location'), '/admin/login');

  const jar = {};
  const req = async (path, init = {}) => {
    const res = await call(env, path, { ...init, headers: { ...(init.headers || {}), Cookie: jar.c || '' } });
    const c = res.headers.get('Set-Cookie'); if (c) jar.c = c.split(';')[0];
    return res;
  };
  const token = (html) => html.match(/name="_csrf" value="([^"]+)"/)?.[1] || html.match(/name="csrf-token" content="([^"]+)"/)?.[1];
  let csrf = token(await (await req('/setup')).text());
  await req('/setup', form({ _csrf: csrf, name: 'Owner', email: 'owner@example.com', password: 'a-long-test-password', password_confirmation: 'a-long-test-password', confirm_password: 'a-long-test-password' }));
  csrf = token(await (await req('/admin/login')).text());
  await req('/admin/login', form({ _csrf: csrf, email: 'owner@example.com', password: 'a-long-test-password' }));

  for (const p of ['/admin/wa', '/admin/wa/inbox', '/admin/wa/settings', '/admin/wa/health', '/admin/wa/c/1']) assert.equal((await req(p)).status, 200, p);
  const convo = await (await req('/admin/wa/c/1')).text();
  assert.doesNotMatch(convo, /<script>alert/);
  assert.equal((await req('/admin/wa/c/1', form({ do: 'human' }))).status, 419);
  csrf = token(convo);
  await req('/admin/wa/c/1', form({ _csrf: csrf, do: 'send', body: 'Hello, this is the owner.' }));
  assert.equal(fake.sent.at(-1).body.text.body, 'Hello, this is the owner.');
  assert.equal(q('SELECT mode FROM wa_conversations')[0].mode, 'human');
  const health = await (await req('/admin/wa/health')).text();
  assert.doesNotMatch(health, /test-token|sk-test|meta-app-secret/);
  await req('/admin/wa/c/1', form({ _csrf: csrf, do: 'delete', confirm: '1' }));
  assert.equal(q('SELECT * FROM wa_messages').length, 0);
});

test('existing website quiz still loads', async () => {
  const { env } = makeEnv();
  const res = await call(env, '/q/freelancer-client-readiness');
  assert.equal(res.status, 200);
  assert.equal((await call(env, '/api/quiz/freelancer-client-readiness/questions')).status, 200);
});

test('question validation and scoring', () => {
  const asked = [BANK[0]];
  const good = { topic: 'evidence', type: 'single', question: 'What have you noticed yourself lately?', options: [{ text: 'A', weights: [] }, { text: 'B', weights: [] }] };
  assert.ok(validateQuestion(good, asked, ['evidence']));
  assert.equal(validateQuestion({ ...good, topic: 'trigger' }, asked, ['evidence']), null);
  assert.equal(validateQuestion({ ...good, question: asked[0].text }, asked, ['evidence']), null);
  assert.equal(validateQuestion({ ...good, question: 'Is he cheating? He is definitely cheating, right?' }, asked, ['evidence']), null);
  const tie = score([], ['present_concern', 'unhealed_betrayal']);
  assert.equal(tie.primary, 'present_concern');
});

test('reply waits according to message length, then sends once', async () => {
  const { env, db, setting, q } = makeEnv();
  setting('wa_delay_per_line', '6');
  const alarms = [];
  env.REPLY_TIMER = { idFromName: (n) => n, get: () => ({ fetch: async (_u, init) => { alarms.push(JSON.parse(init.body)); return new Response('OK'); } }) };
  fake.openai = scriptedAI();
  const five = Array(5).fill('He has been distant with me lately').join('\n');
  assert.ok(await replyDelaySeconds(env, [five], () => 0.5) === 30);
  assert.ok(await replyDelaySeconds(env, ['hi'], () => 0.5) === 10);
  assert.ok(await replyDelaySeconds(env, [five.repeat(20)], () => 0.5) === 90);
  await deliver(env, inbound(five));
  assert.equal(fake.sent.length, 0, 'nothing yet');
  assert.ok(!fake.calls.some(u => u.includes('openai')));
  const wait = (alarms[0].at - Date.now()) / 1000;
  assert.ok(wait > 24 && wait < 38, 'alarm in ' + wait);
  db.exec("UPDATE wa_reply_due SET due_at = datetime('now','-1 second')");
  await cron(env); await cron(env);
  assert.equal(fake.sent.length, 1);
  assert.equal(q('SELECT * FROM wa_messages WHERE needs_reply = 1').length, 0);
});

test('STOP and danger messages are not delayed', async () => {
  for (const text of ['STOP', 'he threatened me']) {
    const { env, setting } = makeEnv();
    setting('wa_delay_per_line', '6');
    await deliver(env, inbound(text));
    assert.equal(fake.sent.length, 1, text);
  }
});

test('asking for the book early gives a Paystack page, without counting as a quiz link', async () => {
  const { env, q } = makeEnv();
  fake.openai = scriptedAI({ assistant_reply: { reply: 'Here it is.', action: 'present_book' } });
  await deliver(env, inbound('How can I buy the book?'));
  const text = fake.sent[0].body.text.body;
  assert.doesNotMatch(text, /selar/i);
  const path = text.match(/\/quiz\/session\/[\w-]{43}\/book/)[0];
  assert.match(await (await call(env, path)).text(), /with Paystack/);
  const pay = await call(env, path.replace('/book', '/checkout'), form({ email: 'test@example.com' }));
  assert.match(pay.headers.get('Location'), /checkout\.paystack\.com/);
  assert.equal(q('SELECT amount_kobo FROM purchases')[0].amount_kobo, 200000);
  assert.equal(q('SELECT * FROM wa_book_links').length, 1);
});

test('privacy page is public and shows the contact', async () => {
  const { env, setting } = makeEnv();
  setting('wa_privacy_contact', 'email privacy@example.com');
  const res = await call(env, '/privacy');
  assert.equal(res.status, 200);
  assert.match(await res.text(), /privacy@example\.com/);
});
