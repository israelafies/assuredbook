# Status

| Milestone | Built | Proven by | Not proven |
|---|---|---|---|
| 0 Audit | Yes | this repo | |
| 1 Database, core | Yes | local tests | real D1 |
| 2 Meta webhook and sending | Yes | local tests with fake Meta | Meta test number |
| 3 AI assistant, takeover | Yes | local tests with fake model | real OpenAI replies and their quality |
| 4 Secure quiz link | Yes | local tests | |
| 5 Adaptive quiz, assessment | Yes | local tests, phone-sized Chromium | real model questions |
| 6 Sales and payment | Yes | local tests with fake Paystack | Paystack test mode |
| 7 Dashboard | Yes | local tests | used by hand on a phone |
| 8 Deployment | Instructions only | | deploy, `wrangler dev` |

## Outstanding
- Deploy to Cloudflare and run the checklist in TESTING.md.
- All WhatsApp sales use Paystack; the Selar link was removed.
- Reply delay (Durable Object alarm) is tested with a stand-in timer only, not on Cloudflare.
- The WhatsApp result page does not carry over the voice notes and screenshots from the website offer page.
- Images and voice notes from customers are logged as placeholders, not read.
- Outside the 24-hour window only a template you send by hand goes out. Templates with variables are not supported.
- Inbox and lead lists show the latest 100-200 items (no paging).
- Danger detection is an English keyword list; it will miss Pidgin and indirect wording. Read flagged and ordinary chats.
