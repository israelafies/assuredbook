# Implementation plan

## Audit (Milestone 0)
Source: the uploaded v9 archive. It has no Git history, so there was no status or commit log to read.

| Found | State |
|---|---|
| `src/index.js`: one plain-JavaScript Worker with website quiz, admin, offer pages | Loads and serves the quiz in local tests |
| Five themes, weights, percent-of-maximum scoring, tie order | Reused |
| Paystack checkout, signed webhook, server-side verify, Meta pixel and CAPI | Reused |
| AI pages use Gemini (and a built-in template writer) | Left as is for the website quiz |
| D1 tables; `purchases`, `ai_pages` created on demand | Kept |
| `schema.sql` | **Dangerous on a live database: it drops every table** |
| `index.js` at the root, `site.zip` | Older copies, not deployed (`wrangler.jsonc` uses `src/index.js`) |
| WhatsApp API, adaptive quiz, inbox, OpenAI | Missing |

## Approach
A modular monolith inside the same Worker: new code in `src/platform/`, additive migration, the
existing login, CSRF, price setting, Paystack functions and written result copy are reused.

Departures from the brief, on purpose:
- JavaScript, not TypeScript/Hono; server-rendered pages, not React/Vite/Tailwind (keeps the working stack).
- The D1 message table is the queue, drained by a Durable Object alarm per chat, with the cron as backup (no Cloudflare Queues).
- `node:test` with a SQLite D1 stand-in, not Vitest (package installs were off).
