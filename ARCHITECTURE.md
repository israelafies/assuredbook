# Architecture
Meta -> `POST /webhooks/whatsapp` (signature check, store, 200) -> process events -> AI reply -> outbox -> Cloud API.
The cron repeats any step that did not finish.

Replies wait in proportion to her message length (`timer.js`): about 6 seconds a line, 10 to 90 seconds, ±15%.
STOP and danger messages are answered at once. A new message restarts the wait.

| File | Job |
|---|---|
| `src/platform/index.js` | webhook and cron entry |
| `whatsapp.js` | signature, handshake, sending, 24h window |
| `conversation.js` | messages, replies, takeover, opt-out, safety, follow-ups, retention |
| `openai.js`, `ai.js` | provider adapter; assistant, summary, question, assessment, guidance, sales prompts |
| `quiz.js`, `quiz-pages.js` | tokens, adaptive engine, scoring, result and checkout |
| `dashboard.js` | `/admin/wa` |

Rules held in code, never by the model: price, links, payment status, opt-out, message window, takeover.
If OpenAI fails, the quiz uses the built-in question bank and your written result copy. The chat does not
improvise: it flags the conversation for you.
