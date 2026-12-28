-- Additive only. No existing table is dropped or altered.
-- WhatsApp orders reuse the existing `purchases` table (attempt_id = 'WA-...').
CREATE TABLE IF NOT EXISTS purchases (
  reference TEXT PRIMARY KEY, attempt_id TEXT NOT NULL, quiz_id INTEGER, email TEXT NOT NULL, phone TEXT,
  amount_kobo INTEGER NOT NULL, product_name TEXT, status TEXT NOT NULL DEFAULT 'pending', origin TEXT,
  fbp TEXT, fbc TEXT, ip_address TEXT, user_agent TEXT, capi_sent_at TEXT, paid_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')));

CREATE TABLE IF NOT EXISTS wa_channels (
  phone_number_id TEXT PRIMARY KEY, display_number TEXT, waba_id TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')));

CREATE TABLE IF NOT EXISTS wa_customers (
  id INTEGER PRIMARY KEY AUTOINCREMENT, bsuid TEXT UNIQUE, phone TEXT UNIQUE, name TEXT,
  opted_out_at TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')));

CREATE TABLE IF NOT EXISTS wa_conversations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_id INTEGER NOT NULL REFERENCES wa_customers(id) ON DELETE CASCADE,
  phone_number_id TEXT NOT NULL REFERENCES wa_channels(phone_number_id),
  mode TEXT NOT NULL DEFAULT 'ai' CHECK (mode IN ('ai','human','paused')),
  epoch INTEGER NOT NULL DEFAULT 0,          -- bumped on takeover; stale AI replies are cancelled
  attention TEXT,                            -- why the owner should look
  summary TEXT, facts TEXT,                  -- AI context summary (JSON)
  last_inbound_at TEXT, locked_until TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(customer_id, phone_number_id));

CREATE TABLE IF NOT EXISTS wa_webhook_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT, body_hash TEXT NOT NULL UNIQUE, payload TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','done','failed')),
  attempts INTEGER NOT NULL DEFAULT 0, last_error TEXT, locked_until TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE INDEX IF NOT EXISTS idx_wa_events_status ON wa_webhook_events(status, id);

CREATE TABLE IF NOT EXISTS wa_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  conversation_id INTEGER NOT NULL REFERENCES wa_conversations(id) ON DELETE CASCADE,
  wamid TEXT UNIQUE,
  direction TEXT NOT NULL CHECK (direction IN ('in','out')),
  sender TEXT NOT NULL CHECK (sender IN ('customer','ai','human','system')),
  kind TEXT NOT NULL DEFAULT 'text', body TEXT,
  status TEXT NOT NULL, error TEXT, attempts INTEGER NOT NULL DEFAULT 0, epoch INTEGER NOT NULL DEFAULT 0,
  needs_reply INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE INDEX IF NOT EXISTS idx_wa_msg_conv ON wa_messages(conversation_id, id);
CREATE INDEX IF NOT EXISTS idx_wa_msg_queue ON wa_messages(status, needs_reply);

CREATE TABLE IF NOT EXISTS wa_delivery_statuses (
  id INTEGER PRIMARY KEY AUTOINCREMENT, wamid TEXT NOT NULL, status TEXT NOT NULL, error TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')), UNIQUE(wamid, status));

CREATE TABLE IF NOT EXISTS wa_quiz_sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT, public_id TEXT NOT NULL UNIQUE,
  token_hash TEXT NOT NULL UNIQUE,
  conversation_id INTEGER NOT NULL REFERENCES wa_conversations(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL, opened_at TEXT, started_at TEXT, completed_at TEXT, offer_seen_at TEXT, checkout_clicked_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE INDEX IF NOT EXISTS idx_wa_sessions_conv ON wa_quiz_sessions(conversation_id, id);

CREATE TABLE IF NOT EXISTS wa_quiz_questions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id INTEGER NOT NULL REFERENCES wa_quiz_sessions(id) ON DELETE CASCADE,
  position INTEGER NOT NULL, topic TEXT NOT NULL, type TEXT NOT NULL, text TEXT NOT NULL,
  options TEXT NOT NULL, source TEXT NOT NULL, UNIQUE(session_id, position), UNIQUE(session_id, topic));

CREATE TABLE IF NOT EXISTS wa_quiz_answers (
  question_id INTEGER PRIMARY KEY REFERENCES wa_quiz_questions(id) ON DELETE CASCADE,
  answer TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')));

CREATE TABLE IF NOT EXISTS wa_assessments (
  session_id INTEGER PRIMARY KEY REFERENCES wa_quiz_sessions(id) ON DELETE CASCADE,
  primary_theme TEXT, secondary_theme TEXT, scores TEXT, concern INTEGER NOT NULL DEFAULT 0,
  content TEXT NOT NULL, source TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')));

CREATE TABLE IF NOT EXISTS wa_followups (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id INTEGER NOT NULL REFERENCES wa_quiz_sessions(id) ON DELETE CASCADE,
  kind TEXT NOT NULL, status TEXT NOT NULL, note TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')), UNIQUE(session_id, kind));

CREATE TABLE IF NOT EXISTS wa_ai_usage (
  id INTEGER PRIMARY KEY AUTOINCREMENT, task TEXT NOT NULL, model TEXT NOT NULL,
  input_tokens INTEGER NOT NULL DEFAULT 0, output_tokens INTEGER NOT NULL DEFAULT 0,
  cost_usd REAL NOT NULL DEFAULT 0, ok INTEGER NOT NULL DEFAULT 1, error TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')));

CREATE TABLE IF NOT EXISTS wa_audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT, actor TEXT NOT NULL, action TEXT NOT NULL, target TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')));

CREATE TABLE IF NOT EXISTS wa_rate_limits (
  bucket TEXT PRIMARY KEY, hits INTEGER NOT NULL DEFAULT 0, expires_at INTEGER NOT NULL);
