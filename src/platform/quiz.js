// Adaptive assessment. Keeps the five existing themes, percent-of-maximum scoring and tie order.
import { all, one, run, setting, sha256, randomToken, sqlTime, parseJson, enc } from './core.js';
import * as ai from './ai.js';
const { THEMES, TOPICS, BANNED } = ai;

export const TIE_PRIORITY = ['present_concern', 'unhealed_betrayal', 'fear_repeating', 'constant_watchfulness', 'reassurance_struggle'];
const o = (text, weights = {}) => ({ text, weights });

// Your six questions and weights (betrayal-quiz-questions.json), plus two for topics it did not cover.
export const BANK = [
  { topic: 'current_change', type: 'single', text: "Has anything changed in your relationship that's making you overthink?", options: [
    o('Yes', { present_concern: 2 }), o("I don't even know", { constant_watchfulness: 1 }), o('No')] },
  { topic: 'trigger', type: 'single', text: "What is it that's keeping you anxious and overthinking?", options: [
    o("He's been distant", { present_concern: 1, constant_watchfulness: 1 }), o("He's been behaving different", { present_concern: 2, constant_watchfulness: 1 }),
    o("I don't quite know", { fear_repeating: 2 }), o("He's been lying / hiding things", { present_concern: 4, concern_flag: 1 })] },
  { topic: 'response_behaviour', type: 'single', text: 'What do you usually do in response to this anxiety?', options: [
    o('I try to talk to him calmly, but it comes out as overthinking', { constant_watchfulness: 2, reassurance_struggle: 1 }),
    o('I start accusing him', { unhealed_betrayal: 2, fear_repeating: 1 }),
    o("I keep asking questions, trying to confirm if what I'm feeling is true", { reassurance_struggle: 3 }),
    o('I start avoiding him, until he responds', { fear_repeating: 2, constant_watchfulness: 1 })] },
  { topic: 'past_history', type: 'single', text: 'Have you been betrayed or lied to before — by him, or by someone before him?', options: [
    o('Yes, by him before', { unhealed_betrayal: 3, present_concern: 1 }), o('Yes, by someone before him', { unhealed_betrayal: 3 }),
    o('Yes, by both', { unhealed_betrayal: 3, fear_repeating: 1 }), o("No, but I'm still scared it will happen", { fear_repeating: 3 })] },
  { topic: 'reassurance', type: 'single', text: 'When he reassures you or explains himself, what happens?', options: [
    o("I feel better, but it doesn't last", { reassurance_struggle: 3 }), o('I feel better for a while, then I start overthinking again', { reassurance_struggle: 3 }),
    o("I don't believe him, even when I want to", { reassurance_struggle: 2, present_concern: 1 }),
    o("I feel worse, because I feel like I'm being too much", { reassurance_struggle: 2, unhealed_betrayal: 1 })] },
  { topic: 'desired_outcome', type: 'single', text: "What's the biggest thing you wish you could change about how you experience relationships?", options: [
    o('I want to stop expecting betrayal', { fear_repeating: 3 }), o('I want to trust without constantly needing reassurance', { reassurance_struggle: 3 }),
    o('I want to stop letting past experiences affect my present relationship', { unhealed_betrayal: 3 }),
    o('I want to recognise genuine red flags without second-guessing myself', { present_concern: 3, constant_watchfulness: 1 })] },
  { topic: 'evidence', type: 'multiple', text: 'Which of these have you actually seen or heard yourself? Choose all that are true.', options: [
    o('He calls or texts much less than before', { present_concern: 2 }), o('His story about where he was did not match', { present_concern: 3, concern_flag: 1 }),
    o('He hides his phone or messages in a new way', { present_concern: 2, constant_watchfulness: 1 }), o('None of these — it is more a feeling', { fear_repeating: 2 })] },
  { topic: 'communication', type: 'single', text: 'When something bothers you, what happens between you two?', options: [
    o('We talk and it usually gets clearer'), o('He avoids it or gets angry', { present_concern: 2 }),
    o('I keep it in and watch quietly', { constant_watchfulness: 3 }), o('We talk, but I ask again later', { reassurance_struggle: 2 })] },
];

// The token is derived from a random session ID with the server secret, so the same link can be
// sent again without ever storing it. The database holds only its hash.
export async function tokenFor(env, publicId) {
  const key = await crypto.subtle.importKey('raw', enc.encode(env.APP_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode('quiz-link:' + publicId)));
  return btoa(String.fromCharCode(...mac)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function createSession(env, conversationId) {
  const publicId = 'WA-' + randomToken(24);
  const token = await tokenFor(env, publicId);
  const days = Math.min(30, Math.max(1, parseInt(await setting(env, 'wa_link_days'), 10) || 7));
  await run(env, 'INSERT INTO wa_quiz_sessions (public_id, token_hash, conversation_id, expires_at) VALUES (?,?,?,?)',
    publicId, await sha256(token), conversationId, sqlTime(Date.now() + days * 864e5));
  return token;
}

export async function findSession(env, token) {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  return one(env, "SELECT * FROM wa_quiz_sessions WHERE token_hash = ? AND expires_at > datetime('now')", await sha256(token));
}

export function validateQuestion(raw, asked, remaining) {
  if (!raw || !['single', 'multiple', 'text'].includes(raw.type) || !remaining.includes(raw.topic)) return null;
  const text = String(raw.question || '').trim();
  if (text.length < 8 || text.length > 220 || BANNED.test(text) || /https?:|www\./i.test(text)) return null;
  const words = (s) => new Set(s.toLowerCase().match(/[a-z']{4,}/g) || []);
  const mine = words(text);
  for (const q of asked) {
    const theirs = words(q.text);
    const same = [...mine].filter(w => theirs.has(w)).length;
    if (same / Math.max(1, Math.min(mine.size, theirs.size)) > 0.7) return null;
  }
  if (raw.type === 'text') return { topic: raw.topic, type: 'text', text, options: [] };
  if (!Array.isArray(raw.options) || raw.options.length < 2 || raw.options.length > 5) return null;
  const options = [];
  for (const opt of raw.options) {
    const label = String(opt?.text || '').trim();
    if (!label || label.length > 140 || BANNED.test(label) || options.some(x => x.text.toLowerCase() === label.toLowerCase())) return null;
    const weights = {};
    for (const w of opt.weights || []) {
      if ((THEMES.includes(w.theme) || w.theme === 'concern_flag') && Number.isInteger(w.weight) && w.weight > 0) weights[w.theme] = Math.min(3, w.weight);
    }
    options.push({ text: label, weights });
  }
  return { topic: raw.topic, type: raw.type, text, options };
}

export async function loadQuestions(env, sessionId) {
  const rows = await all(env, `SELECT q.*, a.answer FROM wa_quiz_questions q LEFT JOIN wa_quiz_answers a ON a.question_id = q.id
    WHERE q.session_id = ? ORDER BY q.position`, sessionId);
  return rows.map(r => ({ ...r, options: parseJson(r.options, []), answer: parseJson(r.answer, null) }));
}

export const historyText = (qs) => qs.filter(q => q.answer !== null).map(q =>
  `Q: ${q.text}\nA: ${q.type === 'text' ? q.answer : q.answer.map(i => q.options[i]?.text).join('; ')}`).join('\n') || '(none yet)';

async function conversationContext(env, session) {
  const c = await one(env, 'SELECT summary, facts FROM wa_conversations WHERE id = ?', session.conversation_id);
  return { text: c?.summary || '(nothing recorded)', facts: parseJson(c?.facts, {}) };
}

export async function maxQuestions(env) {
  return Math.min(8, Math.max(3, parseInt(await setting(env, 'wa_max_questions'), 10) || 6));
}

// The current unanswered question, creating one if needed. null means the quiz is finished.
export async function nextQuestion(env, session) {
  const asked = await loadQuestions(env, session.id);
  const open = asked.find(q => q.answer === null);
  if (open) return { question: open, asked };
  const max = await maxQuestions(env);
  const ctx = await conversationContext(env, session);
  const covered = new Set(ctx.facts.covered_topics || []);
  const used = new Set(asked.map(q => q.topic));
  let remaining = TOPICS.filter(t => !used.has(t) && !covered.has(t));
  // If the chat covered nearly everything, still ask at least three so there is something to score.
  if (!remaining.length && asked.length < 3) remaining = TOPICS.filter(t => !used.has(t));
  if (asked.length >= max || !remaining.length) return { question: null, asked };

  let q = null, source = 'ai';
  const raw = await ai.nextQuestion(env, { context: ctx.text, history: historyText(asked), remainingTopics: remaining, bank: BANK.filter(b => remaining.includes(b.topic)) });
  q = validateQuestion(raw, asked, remaining);
  if (!q) {
    source = 'bank';
    const signals = ctx.facts.signals || [];
    const priority = signals.includes('present_concern') || signals.includes('concern_flag')
      ? ['trigger', 'evidence', 'communication', 'response_behaviour', 'past_history', 'reassurance', 'current_change', 'desired_outcome']
      : signals.includes('unhealed_betrayal')
        ? ['past_history', 'current_change', 'reassurance', 'response_behaviour', 'trigger', 'desired_outcome', 'evidence', 'communication']
        : BANK.map(b => b.topic);
    q = BANK.find(b => b.topic === priority.find(t => remaining.includes(t)));
  }
  if (!q) return { question: null, asked };
  // Two tabs can race here; the unique constraints keep one question.
  await run(env, 'INSERT OR IGNORE INTO wa_quiz_questions (session_id, position, topic, type, text, options, source) VALUES (?,?,?,?,?,?,?)',
    session.id, asked.length + 1, q.topic, q.type, q.text, JSON.stringify(q.options), source);
  const after = await loadQuestions(env, session.id);
  return { question: after.find(x => x.answer === null) || null, asked: after };
}

export async function saveAnswer(env, session, questionId, values, text) {
  const q = (await loadQuestions(env, session.id)).find(x => x.id === questionId);
  if (!q || session.completed_at) return false;
  let answer;
  if (q.type === 'text') answer = String(text || '').trim().slice(0, 600);
  else {
    answer = [...new Set(values.map(Number))];
    if (!answer.length || answer.some(i => !Number.isInteger(i) || i < 0 || i >= q.options.length)) return false;
    if (q.type === 'single' && answer.length !== 1) return false;
  }
  await run(env, 'INSERT INTO wa_quiz_answers (question_id, answer) VALUES (?,?) ON CONFLICT(question_id) DO UPDATE SET answer = excluded.answer',
    q.id, JSON.stringify(answer));
  await run(env, "UPDATE wa_quiz_sessions SET started_at = COALESCE(started_at, datetime('now')) WHERE id = ?", session.id);
  return true;
}

// Same method as the existing quiz: each theme as a % of what it could have scored.
export function score(questions, signals = []) {
  const raw = {}, most = {};
  for (const q of questions) {
    for (const k of [...THEMES, 'concern_flag']) {
      const list = q.options.map(x => x.weights?.[k] || 0);
      const best = q.type === 'multiple' ? list.reduce((a, b) => a + b, 0) : Math.max(0, ...list);
      if (best) most[k] = (most[k] || 0) + best;
    }
    if (q.type !== 'text' && q.answer) for (const i of q.answer) for (const [k, w] of Object.entries(q.options[i]?.weights || {})) raw[k] = (raw[k] || 0) + w;
  }
  // What she already told the chat counts like one modest answer, so skipped topics are not lost.
  for (const s of new Set(signals)) { raw[s] = (raw[s] || 0) + 2; most[s] = (most[s] || 0) + 3; }
  const pct = {};
  for (const k of THEMES) if (raw[k] && most[k]) pct[k] = Math.min(100, Math.round(raw[k] / most[k] * 100));
  const ranked = Object.keys(pct).sort((a, b) => pct[b] - pct[a] || TIE_PRIORITY.indexOf(a) - TIE_PRIORITY.indexOf(b));
  const primary = ranked[0] || null, next = ranked[1];
  return { pct, primary, secondary: next && pct[next] >= 40 && pct[next] >= pct[primary] * 0.6 ? next : null, concern: !!raw.concern_flag };
}

const clean = (v) => {
  const s = JSON.stringify(v);
  return !BANNED.test(s) && s.length < 8000;
};

// copy = the existing hand-written PATTERN_COPY from the Worker.
export function writtenAssessment(copy, scoring, questions) {
  const c = copy[scoring.primary] || copy.present_concern;
  const reported = questions.filter(q => q.answer !== null && q.type !== 'text').map(q => `${q.text} — ${q.answer.map(i => q.options[i]?.text).join('; ')}`);
  return {
    heading: c.heading, summary: c.intro.join(' '), reported_facts: reported, interpretations: [c.worth],
    present_day: scoring.concern ? 'You reported dishonesty or things that do not add up. That deserves to be addressed directly. Healing from the past does not mean accepting present dishonesty.'
      : 'Look at what he has actually done recently, separately from what you fear it could mean.',
    past_influence: scoring.pct.unhealed_betrayal || scoring.pct.fear_repeating ? 'Earlier hurt may be shaping how quickly worry rises now.' : '',
    watchfulness: scoring.pct.constant_watchfulness || scoring.pct.reassurance_struggle ? 'Your answers show some checking, watching or needing to hear it again.' : '',
    uncertain: ['A short quiz cannot tell what your partner is thinking or doing.'],
    steps: ['Write down what you saw or heard, and keep it apart from what you imagine it means.',
      'Choose one specific concern and raise it at a calm moment, not in the middle of the worry.',
      scoring.concern ? 'Notice whether his answer is backed by what he does over the next weeks.' : 'Give his answer some time before you look for more proof.'], exercise: [c.exerciseIntro, ...c.exercise].join(' '),
    how_to_talk: 'Name one thing you noticed, say how it affected you, and ask. For example: "I noticed we have been talking less this week and I felt worried. Can you tell me what has been happening?"',
  };
}

const BOOK_TOPICS = {
  present_concern: ['Understanding the difference between intuition, fear and evidence', 'Building trust without ignoring genuine red flags'],
  unhealed_betrayal: ['Recognizing when previous betrayal influences present relationships', 'Understanding the difference between intuition, fear and evidence'],
  fear_repeating: ['Recognizing when previous betrayal influences present relationships', 'Managing triggers'],
  constant_watchfulness: ['Managing triggers and reassurance-seeking', 'Understanding the difference between intuition, fear and evidence'],
  reassurance_struggle: ['Managing triggers and reassurance-seeking', 'Communicating concerns without unnecessary accusations'],
};
export function bookTopics(scoring) {
  const list = [...(BOOK_TOPICS[scoring.primary] || BOOK_TOPICS.present_concern), ...(BOOK_TOPICS[scoring.secondary] || []), 'Communicating concerns without unnecessary accusations'];
  return [...new Set(list)].slice(0, 4);
}

export async function complete(env, session, copy) {
  const existing = await one(env, 'SELECT * FROM wa_assessments WHERE session_id = ?', session.id);
  if (existing) return existing;
  const qs = await loadQuestions(env, session.id);
  const ctx = await conversationContext(env, session);
  const scoring = score(qs, ctx.facts.signals || []);
  const fallback = writtenAssessment(copy, scoring, qs);
  let content = fallback, source = 'written';
  const a = await ai.assess(env, { context: ctx.text, history: historyText(qs), scoring });
  if (a && clean(a)) {
    const g = await ai.guidance(env, { assessment: a });
    content = { ...a, ...(g && clean(g) ? g : { steps: fallback.steps, exercise: fallback.exercise, how_to_talk: fallback.how_to_talk }) };
    source = 'ai';
  }
  const topics = bookTopics(scoring);
  const bridge = source === 'ai' ? await ai.salesBridge(env, { assessment: content, topics }) : null;
  content.book = { topics, bridge: bridge && clean(bridge) && !/₦|https?:/.test(bridge.text) ? bridge.text : '' };
  await run(env, 'INSERT OR IGNORE INTO wa_assessments (session_id, primary_theme, secondary_theme, scores, concern, content, source) VALUES (?,?,?,?,?,?,?)',
    session.id, scoring.primary, scoring.secondary, JSON.stringify(scoring.pct), scoring.concern ? 1 : 0, JSON.stringify(content), source);
  await run(env, "UPDATE wa_quiz_sessions SET completed_at = COALESCE(completed_at, datetime('now')) WHERE id = ?", session.id);
  return one(env, 'SELECT * FROM wa_assessments WHERE session_id = ?', session.id);
}
