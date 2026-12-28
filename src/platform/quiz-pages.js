// Mobile-first pages for /quiz/session/{token}. Plain HTML forms: works in the WhatsApp in-app browser with no JavaScript.
// No Meta Pixel here: the address contains a private token.
import { one, run, setting, esc, parseJson, rateLimited, randomToken } from './core.js';
import * as quiz from './quiz.js';

const HEADERS = {
  'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer',
  'X-Robots-Tag': 'noindex', 'X-Frame-Options': 'DENY', 'X-Content-Type-Options': 'nosniff',
  'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self' https://checkout.paystack.com; base-uri 'none'",
};
export function page(title, body, status = 200) {
  return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><style>
*{box-sizing:border-box}body{margin:0;background:#fff;color:#1C2733;font:17px/1.6 system-ui,-apple-system,Roboto,sans-serif}
main{max-width:520px;margin:0 auto;padding:24px 18px 48px}h1{font:700 26px/1.25 Georgia,serif}h2{font:700 19px/1.3 Georgia,serif;margin:28px 0 6px}
label.o{display:flex;gap:12px;border:1.5px solid #CFE0F2;border-radius:14px;padding:14px;margin:10px 0;cursor:pointer}input[type=radio],input[type=checkbox]{width:20px;height:20px;margin-top:3px;flex:none}
button,.b{display:block;width:100%;border:0;border-radius:14px;background:#1F6FC9;color:#fff;font:700 17px system-ui;padding:16px;text-align:center;text-decoration:none;margin-top:16px}
textarea,input[type=email]{width:100%;font:inherit;padding:12px;border:1.5px solid #CFE0F2;border-radius:12px}
.bar{height:8px;background:#E6F0FA;border-radius:8px;overflow:hidden}.bar i{display:block;height:100%;background:#1F6FC9}
.p{background:#EEF6FF;border-radius:14px;padding:4px 16px}.s{font-size:14px;color:#5A6675}</style></head><body><main>${body}</main></body></html>`, { status, headers: HEADERS });
}
const expired = () => page('Link not available', '<h1>This link is not available</h1><p>It may have expired. Send us a message on WhatsApp and ask for a new one.</p>', 404);
const list = (items) => items?.length ? `<ul>${items.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : '';
const section = (h, v) => v && v.length ? `<h2>${h}</h2>${Array.isArray(v) ? list(v) : `<p>${esc(v)}</p>`}` : '';

// The only way to buy: an email, then Paystack.
async function buyBlock(env, deps, session, token) {
  const offer = await deps.offer_settings(env);
  const paid = await one(env, "SELECT reference FROM purchases WHERE attempt_id = ? AND status = 'paid'", session.public_id);
  await run(env, "UPDATE wa_quiz_sessions SET offer_seen_at = COALESCE(offer_seen_at, datetime('now')) WHERE id = ?", session.id);
  return paid ? `<p><b>Your payment is confirmed.</b></p><a class="b" href="/payment/callback?reference=${esc(paid.reference)}">Get your book</a>`
    : `<form method="post" action="/quiz/session/${token}/checkout"><label for="em">Your email (for your receipt)</label><input id="em" type="email" name="email" required autocomplete="email"><button>Pay ${deps.formatNaira(offer.price)} with Paystack</button></form>`;
}

async function bookPage(env, deps, session, token) {
  return page('Get the book', `<h1>${esc(await setting(env, 'wa_book_title'))}</h1><p class="s">by ${esc(await setting(env, 'wa_book_author'))}</p>${await buyBlock(env, deps, session, token)}`);
}

async function resultPage(env, deps, session, token) {
  const a = await one(env, 'SELECT * FROM wa_assessments WHERE session_id = ?', session.id);
  const c = parseJson(a.content, {});
  const buy = await buyBlock(env, deps, session, token);
  return page('Your result', `<p class="s">Your private result</p><h1>${esc(c.heading)}</h1><p>${esc(c.summary)}</p>
${section('What you reported', c.reported_facts)}${section('What it may mean', c.interpretations)}${section('What is happening now', c.present_day)}
${section('What the past may be adding', c.past_influence)}${section('Watching and reassurance', c.watchfulness)}${section('What is still unclear', c.uncertain)}
${section('Steps you can take', c.steps)}${c.exercise ? `<div class="p"><h2>Try this</h2><p>${esc(c.exercise)}</p></div>` : ''}${section('How to talk to him', c.how_to_talk)}
<p class="s">This is guidance, not a diagnosis, and it cannot tell you what your partner is doing. If you feel unsafe, call 112.</p>
<h2>${esc(await setting(env, 'wa_book_title'))}</h2><p class="s">by ${esc(await setting(env, 'wa_book_author'))}</p>
${c.book?.bridge ? `<p>${esc(c.book.bridge)}</p>` : '<p>Going by your answers, these parts of the book are the ones that fit you:</p>'}${list(c.book?.topics)}${buy}`);
}

async function questionPage(env, session, token) {
  const { question: q, asked } = await quiz.nextQuestion(env, session);
  if (!q) return null;
  const max = await quiz.maxQuestions(env);
  const inputs = q.type === 'text' ? '<textarea name="text" rows="4" maxlength="600" placeholder="Optional"></textarea>'
    : q.options.map((o, i) => `<label class="o"><input type="${q.type === 'single' ? 'radio' : 'checkbox'}" name="a" value="${i}" ${q.type === 'single' ? 'required' : ''}><span>${esc(o.text)}</span></label>`).join('');
  return page('Trust check', `<p class="s">Question ${asked.length} of up to ${max}</p><div class="bar"><i style="width:${Math.round((asked.length - 1) / max * 100)}%"></i></div>
<h1>${esc(q.text)}</h1><form method="post" action="/quiz/session/${token}/answer"><input type="hidden" name="q" value="${q.id}">${inputs}<button>Next</button></form>`);
}

export async function handleQuizRoute(request, env, deps, url) {
  const m = url.pathname.match(/^\/quiz\/session\/([A-Za-z0-9_-]{43})(\/answer|\/checkout|\/book)?\/?$/);
  if (!m) return expired();
  const [, token, action] = m;
  if (await rateLimited(env, 'quiz:' + (request.headers.get('CF-Connecting-IP') || 'local'), 80, 60)) return page('Slow down', '<p>Please wait a minute and try again.</p>', 429);
  const session = await quiz.findSession(env, token);
  if (!session) return expired();
  const here = `/quiz/session/${token}`;
  const back = () => new Response(null, { status: 303, headers: { Location: here, 'Cache-Control': 'no-store' } });

  if (request.method === 'POST') {
    // The secret token is in the URL, so another site cannot forge this post without already having it.
    const form = await request.formData();
    if (action === '/answer') {
      const saved = await quiz.saveAnswer(env, session, Number(form.get('q')), form.getAll('a'), form.get('text'));
      if (saved && deps.AI_SAFETY_RE.test(String(form.get('text') || ''))) {
        await run(env, "UPDATE wa_conversations SET mode = 'human', epoch = epoch + 1, attention = 'SAFETY: read now' WHERE id = ?", session.conversation_id);
      }
      return back();
    }
    if (action === '/checkout') return checkout(request, env, deps, session, form, url);
    return expired();
  }
  await run(env, "UPDATE wa_quiz_sessions SET opened_at = COALESCE(opened_at, datetime('now')) WHERE id = ?", session.id);
  // Words about danger or self-harm: a support page, and nothing is sold.
  const written = await quiz.loadQuestions(env, session.id);
  if (written.some(q => q.type === 'text' && deps.AI_SAFETY_RE.test(q.answer || ''))) {
    return page('You matter', '<h1>Your safety comes first</h1><p>Thank you for telling us. If you are in danger or might hurt yourself, call <b>112</b> now or go to the nearest hospital, and tell someone you trust where you are.</p><p>A person has been asked to look at your chat.</p>');
  }
  if (action === '/book') return bookPage(env, deps, session, token);
  if (!session.completed_at) {
    const started = await one(env, 'SELECT 1 FROM wa_quiz_questions WHERE session_id = ?', session.id);
    if (!started && !url.searchParams.has('go')) {
      return page('Trust check', `<h1>A short trust check, made for you</h1><p>A few questions that follow on from what you told us. It takes about 2 minutes. You will not need to tell your story again.</p>
<p class="s">Your answers are stored to prepare your result and are processed by our AI provider. This link is private: do not forward it.</p><a class="b" href="${here}?go=1">Start</a>`);
    }
    const q = await questionPage(env, session, token);
    if (q) return q;
    await quiz.complete(env, session, deps.PATTERN_COPY);
    return back();
  }
  return resultPage(env, deps, session, token);
}

async function checkout(request, env, deps, session, form, url) {
  const offer = await deps.offer_settings(env);
  const click = () => run(env, "UPDATE wa_quiz_sessions SET checkout_clicked_at = COALESCE(checkout_clicked_at, datetime('now')) WHERE id = ?", session.id);
  const email = String(form.get('email') || '').trim().toLowerCase();
  const fail = (msg, status) => page('Payment', `<h1>${esc(msg)}</h1><a class="b" href="${url.pathname.replace('/checkout', session.completed_at ? '' : '/book')}">Go back</a>`, status);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 255) return fail('Please enter a valid email address', 422);
  if (!(await deps.paystack_secret(env))) return fail('Payment is not set up yet', 503);
  if (await rateLimited(env, 'checkout:' + session.id, 8, 600)) return fail('Too many attempts. Wait a few minutes', 429);
  const reference = 'RA-' + randomToken(18).replace(/[^A-Za-z0-9]/g, 'x');
  const origin = String(env.APP_URL || url.origin).replace(/\/+$/, '');
  await click();
  await run(env, 'INSERT INTO purchases (reference, attempt_id, quiz_id, email, amount_kobo, product_name, origin) VALUES (?,?,NULL,?,?,?,?)',
    reference, session.public_id, email, offer.price * 100, offer.productName, origin);
  try {
    const tx = await deps.paystack_request(env, '/transaction/initialize', { method: 'POST', body: { email, amount: offer.price * 100, currency: 'NGN', reference, callback_url: origin + '/payment/callback' } });
    return new Response(null, { status: 303, headers: { Location: tx.authorization_url } });
  } catch (err) {
    console.error('Paystack initialise failed', err?.message);
    await run(env, "UPDATE purchases SET status = 'failed' WHERE reference = ?", reference);
    return fail('Payment could not be started. Please try again', 502);
  }
}
