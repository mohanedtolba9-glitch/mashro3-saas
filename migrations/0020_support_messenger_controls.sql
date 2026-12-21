-- Messenger controls: reactions, per-user pin/mute/archive preferences.
CREATE TABLE IF NOT EXISTS support_message_reactions (
 id TEXT PRIMARY KEY,
 message_id TEXT NOT NULL REFERENCES support_messages(id) ON DELETE CASCADE,
 actor_id TEXT NOT NULL,
 actor_type TEXT NOT NULL CHECK(actor_type IN ('customer','admin')),
 emoji TEXT NOT NULL CHECK(emoji IN ('👍','❤️','😂','👏','🔥')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(message_id,actor_id,actor_type,emoji)
);
CREATE INDEX IF NOT EXISTS idx_support_reactions_message ON support_message_reactions(message_id);
CREATE TABLE IF NOT EXISTS support_ticket_preferences (
 ticket_id TEXT NOT NULL REFERENCES support_tickets(id) ON DELETE CASCADE,
 actor_id TEXT NOT NULL,
 actor_type TEXT NOT NULL CHECK(actor_type IN ('customer','admin')),
 is_pinned INTEGER NOT NULL DEFAULT 0 CHECK(is_pinned IN (0,1)),
 is_muted INTEGER NOT NULL DEFAULT 0 CHECK(is_muted IN (0,1)),
 is_archived INTEGER NOT NULL DEFAULT 0 CHECK(is_archived IN (0,1)),
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(ticket_id,actor_id,actor_type)
);
CREATE INDEX IF NOT EXISTS idx_support_preferences_actor ON support_ticket_preferences(actor_id,actor_type,is_archived,is_pinned);
