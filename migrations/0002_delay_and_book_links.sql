-- Additive only. Run after 0001.
CREATE TABLE IF NOT EXISTS wa_reply_due (
  conversation_id INTEGER PRIMARY KEY REFERENCES wa_conversations(id) ON DELETE CASCADE,
  due_at TEXT NOT NULL);
-- Sessions made only to sell the book (she has not been offered the quiz through them).
CREATE TABLE IF NOT EXISTS wa_book_links (
  session_id INTEGER PRIMARY KEY REFERENCES wa_quiz_sessions(id) ON DELETE CASCADE);
