# Meta setup (test number only)
Do **not** add, register or migrate your real number. Menu names in Meta's dashboard change; follow the closest match.

1. developers.facebook.com > My Apps > **Assured dev** > WhatsApp > API Setup. Note the test **Phone number ID** and
   **WhatsApp Business Account ID**. Add your own phone as a test recipient.
2. App settings > Basic > **App secret**.
3. Invent a long random verify token. Set the secrets (CLOUDFLARE_DEPLOYMENT.md) and deploy.
4. WhatsApp > Configuration > Webhook:
   - Callback URL: `https://YOUR-WORKER-ADDRESS/webhooks/whatsapp`
   - Verify token: the same string as `WHATSAPP_VERIFY_TOKEN`
   - Verify and save, then subscribe to the **messages** field.
5. Subscribe the app to the account (run on your own machine, never paste the token into a file):
   `curl -X POST "https://graph.facebook.com/v27.0/WABA_ID/subscribed_apps" -H "Authorization: Bearer $TOKEN"`
6. Dashboard > AI settings: put the test Phone number ID in "Only accept this phone number ID", set automation to 1.
7. From your phone, message the test number.

The temporary token expires quickly. For lasting use, create a System User in Business settings with
`whatsapp_business_messaging` and `whatsapp_business_management`, then update the secret.

## Your existing number (Coexistence)
Not checked against your account. Meta's onboarding page (developers.facebook.com, "Onboard WhatsApp Business app users")
says it is done through Embedded Signup by a Solution Partner or Tech Provider, and needs app version 2.24.17 or later.
That page lists no countries; third-party sources disagree about whether +234 is supported. Ask an official Solution Partner
to confirm eligibility for your number before doing anything. Do not delete your WhatsApp Business account.

## Ads
Your Facebook ad is not touched. It keeps sending people to whatever number it points at now; the assistant only sees
messages to a number connected to the Cloud API.
