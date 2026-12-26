-- Tables that production has but the repository never created.
--
-- These four were added to the live database by scripts/ensure-theme-schema.mjs,
-- which deploy-production.yml runs on every production deploy, so a database
-- built only from schema.sql and migrations 0002-0038 comes up without them and
-- /api/admin/finance fails with a 500. The statements below are the same ones
-- that script runs, so a fresh database ends up with exactly the production
-- shape. Everything is IF NOT EXISTS: running this on production is a no-op.

CREATE TABLE IF NOT EXISTS platform_expenses (
 id TEXT PRIMARY KEY,
 amount_egp REAL NOT NULL CHECK(amount_egp>0),
 category TEXT NOT NULL,
 description TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_platform_expenses_created ON platform_expenses(created_at DESC);

CREATE TABLE IF NOT EXISTS guest_chats (
 id TEXT PRIMARY KEY,
 guest_token_hash TEXT NOT NULL,
 guest_name TEXT NOT NULL,
 guest_email TEXT NOT NULL DEFAULT '',
 status TEXT NOT NULL DEFAULT 'open',
 needs_human INTEGER NOT NULL DEFAULT 0,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_guest_chats_updated ON guest_chats(needs_human DESC,updated_at DESC);

CREATE TABLE IF NOT EXISTS guest_chat_messages (
 id TEXT PRIMARY KEY,
 chat_id TEXT NOT NULL REFERENCES guest_chats(id) ON DELETE CASCADE,
 sender_type TEXT NOT NULL,
 message TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_guest_chat_messages_chat ON guest_chat_messages(chat_id,created_at);

CREATE TABLE IF NOT EXISTS telegram_plan_notifications (
 intent_id TEXT PRIMARY KEY REFERENCES plan_payment_intents(id) ON DELETE CASCADE,
 telegram_chat_id TEXT NOT NULL,
 telegram_message_id INTEGER NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
