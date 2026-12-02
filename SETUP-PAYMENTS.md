# Setup: Meta Pixel + Paystack

Do NOT run schema.sql on your live database. It deletes all your tables.
The new `purchases` table is created automatically on first use.

## 1. Upload
Replace `src/index.js` with the new one and deploy as usual.

## 2. Paystack key (easiest): /admin/settings > Paystack secret key
Paste your SECRET key (sk_test_... or sk_live_...). No public key is needed. It is stored encrypted and never shown again.
The Cloudflare secret below still works as a fallback.

## 2b. Secrets (Cloudflare > Workers > assuredbook > Settings > Variables and Secrets, type "Secret")
Or: `npx wrangler secret put NAME`

| Name | Needed | Value |
|---|---|---|
| PAYSTACK_SECRET_KEY | Yes | sk_test_... first, then sk_live_... |
| META_CAPI_TOKEN | Recommended | Events Manager > your pixel > Settings > Conversions API > Generate access token |
| META_TEST_EVENT_CODE | Testing only | From Events Manager > Test events. Delete after testing. |

APP_SECRET should already be set. If you set APP_URL, it must be your exact live https address.

## 3. Admin (/admin/settings)
Meta Pixel ID, price (digits only, e.g. 2000), product name, book download link (https).

## 4. Paystack dashboard > Settings > API Keys & Webhooks
Webhook URL: https://YOUR-DOMAIN/api/paystack/webhook
Set it for Test mode and again for Live mode.
Paystack keeps one webhook URL per mode. If another site of yours already uses it, don't overwrite it
without a plan: that site would stop receiving its notifications.

## 5. Test with test keys
- Complete the quiz, check that the offer page shows your name and price, and pay with a Paystack test card.
- Confirm "Payment confirmed" and the download button.
- Events Manager > Test events: PageView, Lead, CompleteRegistration, ViewContent, InitiateCheckout, Purchase.
  The browser and server Purchase share an event ID, so Meta should deduplicate them.
- The server event is only sent once per sale. To see it in Test events, set the test code before paying.
- Remove META_TEST_EVENT_CODE, switch to the live key, make one real purchase.
  (Test purchases can also fire the browser pixel, so ignore them in your reporting.)

## 6. Ads Manager
- Campaign: Sales objective, conversion event Purchase.
- Columns > Customise: "Cost per purchase", "CPC (cost per link click)", "Cost per landing page view",
  "Cost per lead", "Cost per initiate checkout".
- Link clicks and CPC are measured by Meta from the ad itself; the pixel adds landing page views and conversions.
- With few purchases per week, delivery on Purchase may struggle to learn. Watch Lead and InitiateCheckout too.

## Privacy
The pixel sends no quiz answers or result category, and automatic event collection is turned off.
With META_CAPI_TOKEN set, a Purchase also sends Meta the buyer's hashed email and phone, IP address,
browser details and Meta cookies. Say so in a privacy policy.

## Editing the offer pages
/admin/offer: pick a pattern, edit with shortcodes, upload pictures/audio (5 MB max), Save, Preview.
Always keep a test purchase in mind after big edits.
