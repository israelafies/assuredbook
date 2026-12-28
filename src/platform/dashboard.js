// Private dashboard at /admin/wa. Uses the existing admin login and CSRF token.
import { all, one, run, setting, setSetting, audit, esc, parseJson, DEFAULTS } from './core.js';
import { takeOver, queueMessage, flushOutbox, journey, deleteCustomer } from './conversation.js';
import { windowOpen, DEFAULT_GRAPH_VERSION } from './whatsapp.js';

function layout(title, body) {
  return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><style>
*{box-sizing:border-box}body{margin:0;font:15px/1.5 system-ui,sans-serif;background:#F5F7FA;color:#1C2733}nav{display:flex;gap:14px;overflow:auto;background:#1C2733;padding:12px}nav a{color:#fff;text-decoration:none;white-space:nowrap}
main{max-width:900px;margin:auto;padding:14px}.g{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:8px}.c{background:#fff;border:1px solid #DDE3EA;border-radius:10px;padding:12px;margin:8px 0;display:block;color:inherit;text-decoration:none;overflow-wrap:anywhere}
.c b.n{display:block;font-size:22px}input,textarea,select{width:100%;font:inherit;padding:9px;border:1px solid #C5CED8;border-radius:8px}button{font:600 14px system-ui;background:#1F6FC9;color:#fff;border:0;border-radius:8px;padding:10px 14px;margin:6px 6px 0 0}
.m{padding:8px 12px;border-radius:10px;margin:6px 0;max-width:85%;background:#fff;border:1px solid #DDE3EA;white-space:pre-wrap;overflow-wrap:anywhere}.out{margin-left:auto;background:#E3F6E5}.s{font-size:12px;color:#66727F}.w{background:#FFF3D6}pre{white-space:pre-wrap}</style></head>
<body><nav><a href="/admin/wa">Overview</a><a href="/admin/wa/inbox">Inbox</a><a href="/admin/wa/settings">AI settings</a><a href="/admin/wa/health">Health</a><a href="/admin">Quiz admin</a></nav><main><h2>${esc(title)}</h2>${body}</main></body></html>`,
    { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer' } });
}
const go = (to) => new Response(null, { status: 303, headers: { Location: to } });
const count = async (env, sql) => (await one(env, sql)).n || 0;

async function overview(env) {
  const n = (sql) => count(env, sql);
  const leads = await n('SELECT COUNT(*) n FROM wa_customers');
  const done = await n('SELECT COUNT(DISTINCT conversation_id) n FROM wa_quiz_sessions WHERE completed_at IS NOT NULL');
  const buyers = await n("SELECT COUNT(DISTINCT q.conversation_id) n FROM purchases p JOIN wa_quiz_sessions q ON q.public_id = p.attempt_id WHERE p.status = 'paid'");
  const pct = (a, b) => b ? Math.round(a / b * 100) + '%' : '—';
  const cards = {
    'Total leads': leads, 'New leads (7 days)': await n("SELECT COUNT(*) n FROM wa_customers WHERE created_at > datetime('now','-7 days')"),
    'Active chats (24h)': await n("SELECT COUNT(*) n FROM wa_conversations WHERE last_inbound_at > datetime('now','-1 day')"),
    'Quiz links': await n('SELECT COUNT(*) n FROM wa_quiz_sessions WHERE id NOT IN (SELECT session_id FROM wa_book_links)'), 'Quiz starts': await n('SELECT COUNT(*) n FROM wa_quiz_sessions WHERE started_at IS NOT NULL'),
    'Completions': await n('SELECT COUNT(*) n FROM wa_quiz_sessions WHERE completed_at IS NOT NULL'), 'Assessments': await n('SELECT COUNT(*) n FROM wa_assessments'),
    'Offers shown': await n('SELECT COUNT(*) n FROM wa_quiz_sessions WHERE offer_seen_at IS NOT NULL'), 'Checkout clicks': await n('SELECT COUNT(*) n FROM wa_quiz_sessions WHERE checkout_clicked_at IS NOT NULL'),
    'Paid (WhatsApp)': await n("SELECT COUNT(*) n FROM purchases WHERE status = 'paid' AND attempt_id LIKE 'WA-%'"),
    'Revenue (WhatsApp)': '₦' + (await n("SELECT COALESCE(SUM(amount_kobo),0)/100 n FROM purchases WHERE status = 'paid' AND attempt_id LIKE 'WA-%'")).toLocaleString('en-NG'),
    'Revenue (all)': '₦' + (await n("SELECT COALESCE(SUM(amount_kobo),0)/100 n FROM purchases WHERE status = 'paid'")).toLocaleString('en-NG'),
    'AI calls': await n('SELECT COUNT(*) n FROM wa_ai_usage'), 'AI tokens': await n('SELECT COALESCE(SUM(input_tokens+output_tokens),0) n FROM wa_ai_usage'),
    'AI cost (est.)': '$' + (await n('SELECT COALESCE(SUM(cost_usd),0) n FROM wa_ai_usage')).toFixed(4),
    'Lead → completed': pct(done, leads), 'Completed → paid': pct(buyers, done), 'Lead → paid': pct(buyers, leads),
  };
  const flagged = await all(env, `SELECT c.id, c.attention, u.name, u.phone FROM wa_conversations c JOIN wa_customers u ON u.id = c.customer_id WHERE c.attention IS NOT NULL ORDER BY c.updated_at DESC LIMIT 20`);
  return layout('Overview', flagged.map(f => `<a class="c w" href="/admin/wa/c/${f.id}"><b>${esc(f.attention)}</b> — ${esc(f.name || f.phone || 'Customer')}</a>`).join('') +
    `<div class="g">${Object.entries(cards).map(([k, v]) => `<div class="c"><span class="s">${k}</span><b class="n">${esc(v)}</b></div>`).join('')}</div>`);
}

async function inbox(env, q) {
  const like = '%' + q.replace(/[%_]/g, '') + '%';
  const rows = await all(env, `SELECT c.id, c.mode, c.attention, u.name, u.phone, u.opted_out_at, h.display_number, c.phone_number_id,
      (SELECT body FROM wa_messages m WHERE m.conversation_id = c.id ORDER BY id DESC LIMIT 1) last
    FROM wa_conversations c JOIN wa_customers u ON u.id = c.customer_id JOIN wa_channels h ON h.phone_number_id = c.phone_number_id
    WHERE COALESCE(u.name,'') || ' ' || COALESCE(u.phone,'') LIKE ? ORDER BY c.last_inbound_at DESC LIMIT 100`, like);
  const items = [];
  for (const r of rows) {
    const j = await journey(env, r.id);
    const stage = j.payment_confirmed ? 'Paid' : j.checkout_clicked ? 'Clicked checkout' : j.quiz_completed ? 'Quiz done' : j.link_opened ? 'Quiz opened' : j.quiz_link_sent ? 'Link sent' : 'Chatting';
    items.push(`<a class="c ${r.attention ? 'w' : ''}" href="/admin/wa/c/${r.id}"><b>${esc(r.name || r.phone || 'Customer')}</b> <span class="s">${esc(r.phone || 'no number shared')} · via ${esc(r.display_number || r.phone_number_id)} · ${r.mode} · ${stage}${r.opted_out_at ? ' · opted out' : ''}</span><br>${esc(String(r.last || '').slice(0, 120))}</a>`);
  }
  return layout('Inbox', `<form><input name="q" value="${esc(q)}" placeholder="Search name or number"></form>${items.join('') || '<p>No conversations yet.</p>'}`);
}

async function conversation(env, id, csrf) {
  const c = await one(env, 'SELECT c.*, u.name, u.phone, u.opted_out_at, u.id uid FROM wa_conversations c JOIN wa_customers u ON u.id = c.customer_id WHERE c.id = ?', id);
  if (!c) return layout('Not found', '');
  const msgs = (await all(env, 'SELECT * FROM wa_messages WHERE conversation_id = ? ORDER BY id DESC LIMIT 200', id)).reverse();
  const sessions = await all(env, 'SELECT s.*, a.primary_theme, a.secondary_theme, a.content FROM wa_quiz_sessions s LEFT JOIN wa_assessments a ON a.session_id = s.id WHERE s.conversation_id = ? ORDER BY s.id DESC', id);
  const orders = await all(env, 'SELECT p.* FROM purchases p JOIN wa_quiz_sessions q ON q.public_id = p.attempt_id WHERE q.conversation_id = ? ORDER BY p.created_at DESC', id);
  const follow = await all(env, 'SELECT f.* FROM wa_followups f JOIN wa_quiz_sessions q ON q.id = f.session_id WHERE q.conversation_id = ?', id);
  const hidden = `<input type="hidden" name="_csrf" value="${esc(csrf)}">`;
  const action = `/admin/wa/c/${c.id}`;
  const open = windowOpen(c.last_inbound_at);
  return layout(c.name || c.phone || 'Customer', `<p class="s">${esc(c.phone || 'no number shared')} · mode: <b>${c.mode}</b>${c.opted_out_at ? ' · OPTED OUT' : ''} · free replies ${open ? 'open' : 'closed (template only)'}</p>
<form method="post" action="${action}">${hidden}<button name="do" value="human">Take over</button><button name="do" value="paused">Pause AI</button><button name="do" value="ai">Resume AI</button></form>
${msgs.map(m => `<div class="m ${m.direction === 'out' ? 'out' : ''}">${esc(m.body)}<div class="s">${m.sender} · ${m.created_at} · ${m.status}${m.error ? ' · ' + esc(m.error) : ''}</div></div>`).join('')}
<form method="post" action="${action}">${hidden}${open ? '<textarea name="body" rows="3" maxlength="4000" required></textarea><button name="do" value="send">Send (takes over)</button>' : '<input name="body" placeholder="Approved template name" required><button name="do" value="template">Send template</button>'}</form>
<h3>AI context summary</h3><div class="c"><pre>${esc(c.summary || 'None yet')}</pre></div>
<h3>Quiz and assessment</h3>${sessions.map(s => `<div class="c">Link ${s.created_at} · opened ${s.opened_at || 'no'} · completed ${s.completed_at || 'no'} · checkout ${s.checkout_clicked_at || 'no'}${s.primary_theme ? `<br><b>${esc(s.primary_theme)}</b>${s.secondary_theme ? ' + ' + esc(s.secondary_theme) : ''}<br>${esc(parseJson(s.content, {}).summary || '')}` : ''}</div>`).join('') || '<p>No quiz link yet.</p>'}
<h3>Purchases</h3>${orders.map(o => `<div class="c">₦${o.amount_kobo / 100} · <b>${esc(o.status)}</b> · ${esc(o.reference)}</div>`).join('') || '<p>None.</p>'}
<h3>Follow-ups</h3>${follow.map(f => `<div class="c">${esc(f.kind)} · ${f.created_at}</div>`).join('') || '<p>None.</p>'}
<form method="post" action="${action}">${hidden}<label><input type="checkbox" name="confirm" value="1" required style="width:auto"> Permanently delete this customer's chat and quiz data</label><br><button name="do" value="delete" style="background:#A32121">Delete data</button></form>`);
}

const FIELDS = [
  ['wa_automation', 'AI automation (1 = on, 0 = off)'], ['wa_assistant_instructions', 'Assistant instructions', 'area'], ['wa_sales_instructions', 'Sales instructions', 'area'],
  ['wa_tone', 'Tone'], ['wa_max_reply_chars', 'Maximum reply length (characters)'], ['wa_max_questions', 'Maximum quiz questions (3-8)'], ['wa_link_days', 'Quiz link lifetime (days)'],
  ['wa_privacy_contact', 'Privacy contact shown on /privacy, e.g. "email you@example.com"'],
  ['wa_book_title', 'Book title'], ['wa_book_author', 'Author'], ['offer_price_naira', 'Price in naira (also used by the website quiz)'],
  ['wa_delay_per_line', 'Reply delay: seconds per line of her message (0 = reply at once)'], ['wa_delay_min', 'Shortest delay (seconds)'], ['wa_delay_max', 'Longest delay (seconds)'],
  ['wa_followups', 'Follow-ups (1 = on, 0 = off)'], ['wa_followup_after_hours', 'Hours of silence before a follow-up (1-20)'], ['wa_template_language', 'Template language code'],
  ['wa_phone_number_id', 'Only accept this phone number ID (recommended)'], ['wa_business_account_id', 'WhatsApp Business Account ID'],
  ['wa_model_chat', 'Chat model'], ['wa_model_assessment', 'Assessment model'], ['wa_model_prices', 'Model prices model:input:output per 1M'], ['wa_retention_days', 'Delete message text after (days)'],
];

async function settingsPage(env, csrf) {
  const rows = [];
  for (const [k, label, type] of FIELDS) {
    const v = k === 'offer_price_naira' ? (await setting(env, k) || '2000') : await setting(env, k);
    rows.push(`<p><label>${label}${type ? `<textarea name="${k}" rows="4">${esc(v)}</textarea>` : `<input name="${k}" value="${esc(v)}">`}</label></p>`);
  }
  return layout('AI settings', `<form method="post" action="/admin/wa/settings"><input type="hidden" name="_csrf" value="${esc(csrf)}">${rows.join('')}<button>Save</button></form>`);
}

async function health(env, deps) {
  const mark = (ok, label, note = '') => `<div class="c">${ok ? '✅' : '❌'} <b>${label}</b> <span class="s">${esc(note)}</span></div>`;
  const last = await one(env, 'SELECT created_at FROM wa_webhook_events ORDER BY id DESC LIMIT 1');
  const lastOk = await one(env, "SELECT created_at FROM wa_messages WHERE direction = 'out' AND wamid IS NOT NULL ORDER BY id DESC LIMIT 1");
  const lastAi = await one(env, 'SELECT ok, error, created_at FROM wa_ai_usage ORDER BY id DESC LIMIT 1');
  const errors = await all(env, "SELECT created_at, error FROM wa_messages WHERE error IS NOT NULL ORDER BY id DESC LIMIT 10");
  const events = await all(env, "SELECT created_at, last_error FROM wa_webhook_events WHERE last_error IS NOT NULL ORDER BY id DESC LIMIT 5");
  return layout('Health', 
    mark(env.WHATSAPP_ACCESS_TOKEN && env.WHATSAPP_APP_SECRET && env.WHATSAPP_VERIFY_TOKEN, 'WhatsApp Cloud API secrets', `Graph ${env.WHATSAPP_GRAPH_VERSION || DEFAULT_GRAPH_VERSION}; last accepted send: ${lastOk?.created_at || 'never'}`) +
    mark(env.OPENAI_API_KEY && (!lastAi || lastAi.ok), 'OpenAI', lastAi ? `last call ${lastAi.created_at} ${lastAi.error || 'ok'}` : 'no calls yet') +
    mark(true, 'Cloudflare D1', 'this page reads from it') + mark(await deps.paystack_secret(env), 'Paystack key', 'needed for every sale') +
    mark(last, 'Webhook', last ? 'last signed event ' + last.created_at : 'no signed event received yet') +
    `<h3>Recent errors</h3>${[...errors.map(e => [e.created_at, e.error]), ...events.map(e => [e.created_at, e.last_error])].map(([t, m]) => `<div class="c s">${t} — ${esc(m)}</div>`).join('') || '<p>None.</p>'}
<p class="s">A tick means configured, not that the provider accepted the key. Keys are never shown.</p>`);
}

export async function handleDashboard(request, env, deps, url, { user, csrf }) {
  if (!user) return go('/admin/login');
  const actor = user.email;
  const path = url.pathname.replace(/\/+$/, '');
  const conv = path.match(/^\/admin\/wa\/c\/(\d+)$/);
  if (request.method === 'GET') {
    if (path === '/admin/wa') return overview(env);
    if (path === '/admin/wa/inbox') return inbox(env, String(url.searchParams.get('q') || '').slice(0, 60));
    if (conv) { await audit(env, actor, 'view_conversation', conv[1]); return conversation(env, Number(conv[1]), csrf); }
    if (path === '/admin/wa/settings') return settingsPage(env, csrf);
    if (path === '/admin/wa/health') return health(env, deps);
    return new Response('Not found', { status: 404 });
  }
  const form = await request.formData();
  if (path === '/admin/wa/settings') {
    for (const [k] of FIELDS) if (form.has(k)) await setSetting(env, k, String(form.get(k)).trim().slice(0, 4000));
    await audit(env, actor, 'save_settings');
    return go('/admin/wa/settings');
  }
  if (conv) {
    const id = Number(conv[1]), what = String(form.get('do'));
    const body = String(form.get('body') || '').trim().slice(0, 4000);
    if (['human', 'paused', 'ai'].includes(what)) await takeOver(env, id, what, actor);
    else if ((what === 'send' || what === 'template') && body) {
      await takeOver(env, id, 'human', actor);
      const c = await one(env, 'SELECT * FROM wa_conversations WHERE id = ?', id);
      if (c) await queueMessage(env, c, 'human', body, what === 'template' ? 'template' : 'text');
      await flushOutbox(env);
    } else if (what === 'delete' && form.get('confirm') === '1') {
      const c = await one(env, 'SELECT customer_id FROM wa_conversations WHERE id = ?', id);
      if (c) await deleteCustomer(env, c.customer_id, actor);
      return go('/admin/wa/inbox');
    }
    return go(`/admin/wa/c/${id}`);
  }
  return new Response('Not found', { status: 404 });
}
