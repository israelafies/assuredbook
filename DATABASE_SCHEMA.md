# Database

Existing tables are unchanged. New tables (from migrations/0001_platform.sql):

- `wa_channels`
- `wa_customers`
- `wa_conversations`
- `wa_webhook_events`
- `wa_messages`
- `wa_delivery_statuses`
- `wa_quiz_sessions`
- `wa_quiz_questions`
- `wa_quiz_answers`
- `wa_assessments`
- `wa_followups`
- `wa_ai_usage`
- `wa_audit_log`
- `wa_rate_limits`
- `wa_reply_due` (migration 0002)
- `wa_book_links` (migration 0002)

Customer -> conversation (per WhatsApp number) -> messages and quiz sessions -> questions -> answers, assessment.
Orders and payment state live in the existing `purchases` table; WhatsApp orders have `attempt_id` = the session's `WA-...` ID.
"Offer presented" and "checkout clicked" are timestamps on the session. Admin users and sessions are the existing ones.
