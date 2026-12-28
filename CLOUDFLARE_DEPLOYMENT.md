# Deploy
Run in the project folder. **Never run `schema.sql` on the live database.**

    npx wrangler login
    npx wrangler d1 export quiz-funnel --remote --output=backup.sql      # backup first; keep it private
    npx wrangler d1 execute quiz-funnel --remote --file=migrations/0001_platform.sql
    npx wrangler d1 execute quiz-funnel --remote --file=migrations/0002_delay_and_book_links.sql

The deploy also creates the `ReplyTimer` Durable Object (already in `wrangler.jsonc`), which times delayed replies.

| Secret | Needed | Command |
|---|---|---|
| APP_SECRET | already set; do not change | `npx wrangler secret put APP_SECRET` |
| APP_URL | yes: your exact https address | `npx wrangler secret put APP_URL` |
| WHATSAPP_VERIFY_TOKEN | yes | `npx wrangler secret put WHATSAPP_VERIFY_TOKEN` |
| WHATSAPP_APP_SECRET | yes | `npx wrangler secret put WHATSAPP_APP_SECRET` |
| WHATSAPP_ACCESS_TOKEN | yes | `npx wrangler secret put WHATSAPP_ACCESS_TOKEN` |
| OPENAI_API_KEY | yes | `npx wrangler secret put OPENAI_API_KEY` |
| PAYSTACK_SECRET_KEY | yes, for every sale, unless saved in admin | `npx wrangler secret put PAYSTACK_SECRET_KEY` |
| WHATSAPP_PHONE_NUMBER_ID | optional (also a setting) | `npx wrangler secret put WHATSAPP_PHONE_NUMBER_ID` |
| WHATSAPP_GRAPH_VERSION | optional, default v27.0 | `npx wrangler secret put WHATSAPP_GRAPH_VERSION` |
| META_CAPI_TOKEN, META_TEST_EVENT_CODE, GEMINI_API_KEY | optional, existing features | same pattern |

    npx wrangler deploy

Paystack webhook stays `https://YOUR-WORKER-ADDRESS/api/paystack/webhook`. Set the book download link in the existing
admin settings. Automation is **off** until you switch it on at `/admin/wa/settings`.
Rollback: `npx wrangler rollback` (the new tables can stay).
