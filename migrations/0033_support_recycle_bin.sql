-- Soft-delete support conversations and messages with administrator restore capability.
CREATE TABLE IF NOT EXISTS support_ticket_trash (
 ticket_id TEXT PRIMARY KEY REFERENCES support_tickets(id) ON DELETE CASCADE,
 deleted_by TEXT NOT NULL,
 reason TEXT NOT NULL DEFAULT '',
 deleted_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_support_ticket_trash_date ON support_ticket_trash(deleted_at DESC);
CREATE TABLE IF NOT EXISTS support_message_trash (
 message_id TEXT PRIMARY KEY REFERENCES support_messages(id) ON DELETE CASCADE,
 ticket_id TEXT NOT NULL REFERENCES support_tickets(id) ON DELETE CASCADE,
 deleted_by TEXT NOT NULL,
 reason TEXT NOT NULL DEFAULT '',
 deleted_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_support_message_trash_ticket ON support_message_trash(ticket_id,deleted_at DESC);
