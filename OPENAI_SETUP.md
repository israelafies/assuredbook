# OpenAI
`npx wrangler secret put OPENAI_API_KEY`

Uses the Responses API with strict JSON schema output. Default models (change in AI settings):
`gpt-6-luna` for chat, summaries and questions; `gpt-6.1-terra` for the assessment, guidance and book bridge.
Costs shown are estimates from the price list in settings (Luna $0.10/$0.50, Terra $1/$5 per 1M tokens, taken from
third-party and OpenAI pages in December 2026). Check OpenAI's pricing page and your usage page. Set a monthly budget there.
One customer message makes two calls (summary, reply).
