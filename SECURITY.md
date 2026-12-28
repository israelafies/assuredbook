# Security and privacy
- Meta: HMAC-SHA256 over the raw body. Paystack: HMAC-SHA512, then verify with Paystack's API.
- Quiz link: 256-bit token derived from a random ID with `APP_SECRET`; only its SHA-256 is stored; expires (default 7 days).
  Anyone holding the link can see that result until it expires. Changing `APP_SECRET` breaks re-sent links.
- Quiz pages load no pixel or third-party script, send no referrer, and never show the chat.
- Dashboard: existing admin login, signed Secure HttpOnly cookie, CSRF token, output escaping, login rate limit.
- Keys are Worker secrets. They are never logged or shown.
- AI requests are sent with `store: false`.
- Retention: message text and summaries are removed after 180 days (setting). "Delete data" removes a customer's chat
  and quiz; payment records stay for your accounts.
- If `META_CAPI_TOKEN` is set, a paid WhatsApp order also sends Meta the hashed email, as website orders do.

## Before real customers (your action; not legal advice)
Relationship details are sensitive. Under the Nigeria Data Protection Act 2023, publish a privacy notice that says what you
collect, that Cloudflare, Meta, OpenAI and Paystack process it (partly outside Nigeria), how long you keep it and how to get
it deleted. Ask a lawyer whether you must register with the NDPC. Check Meta's WhatsApp Business messaging policy and
OpenAI's usage policies.
