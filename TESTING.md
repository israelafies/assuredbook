# Testing
`npm test` (Node 22.5 or later, nothing to install). Uses synthetic customers and fake Meta, OpenAI and Paystack.
It does not prove behaviour on Cloudflare's runtime or against the real services.

## Live checklist (Meta test number, Paystack test key)
1. Webhook verifies; a message appears in `/admin/wa/inbox`.
2. Reply is short and relevant; try 10 different situations and read every reply.
3. Link opens in the WhatsApp browser; questions fit what was said.
4. Result reads well; nothing claims he is or is not cheating.
5. Pay with a test card; dashboard shows paid once.
6. Send a 1-line and a 5-line message and time the replies.
7. Take over while a reply is pending; STOP; START.
8. Health page shows no errors.
