// Public privacy notice at /privacy. Keep it true: update it when what the system stores changes.
import { setting, esc } from './core.js';
import { page } from './quiz-pages.js';

export async function privacyPage(env) {
  const contact = esc(await setting(env, 'wa_privacy_contact') || 'send us a message on the WhatsApp number you chatted with');
  const days = Math.max(30, parseInt(await setting(env, 'wa_retention_days'), 10) || 180);
  return page('Privacy policy', `<h1>Privacy policy</h1><p class="s">Rest &amp; Assured · Last updated 28 December 2026</p>
<p>This explains what we collect when you use our website, quizzes and WhatsApp chat, why, and your choices.</p>
<h2>What we collect</h2><ul>
<li><b>WhatsApp chat:</b> your phone number or WhatsApp user ID, profile name, the messages you send and our replies.</li>
<li><b>Quizzes:</b> your answers, anything you type, a summary of your situation and your result.</li>
<li><b>Website forms:</b> the name, phone number or email you enter.</li>
<li><b>Payments:</b> your email, amount and payment reference. Paystack handles your card or bank details; we do not receive them.</li>
<li><b>Technical data:</b> IP address, browser details, and on public website pages, advertising cookies (Meta Pixel).</li></ul>
<p>What you share about your relationship is personal. Please share only what you are comfortable with.</p>
<h2>Why we use it</h2><p>To reply to you, prepare your quiz and result, sell and deliver the book, confirm payments, keep the service safe and measure our adverts. We rely on your consent when you choose to message us or take a quiz; you can withdraw it at any time.</p>
<h2>Automated replies</h2><p>Our WhatsApp assistant uses artificial intelligence. A person can read chats and take over. You can ask for a person at any time. It gives general guidance, not medical, psychological or legal advice.</p>
<h2>Who processes your data</h2><p>We do not sell your data. These providers process it for us under their own terms, some outside Nigeria: Meta (WhatsApp and advertising), Cloudflare (hosting and database), OpenAI and Google (writing replies and results), and Paystack (payments). If you buy, Meta may receive a scrambled (hashed) copy of your email or phone number to measure adverts. We may also disclose data where the law requires it.</p>
<h2>How long we keep it</h2><p>WhatsApp message text, chat summaries and WhatsApp quiz answers are removed after about ${days} days. Your result, contact details and website quiz records are kept until you ask us to delete them. Payment records are kept as long as accounting and legal duties require.</p>
<h2 id="delete">Your choices and deleting your data</h2><ul>
<li>Reply <b>STOP</b> on WhatsApp to stop our messages.</li>
<li>To see, correct or delete your data, or to object to its use, ${contact}. We may ask you to confirm it is you.</li>
<li>You may also complain to the Nigeria Data Protection Commission.</li></ul>
<h2>Age</h2><p>This service is for adults aged 18 and over.</p>
<h2>Contact</h2><p>For privacy questions, ${contact}.</p>`);
}
