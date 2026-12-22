-- Administrative per-conversation messaging blocks, separate from account suspension.
CREATE TABLE IF NOT EXISTS support_ticket_blocks (
 ticket_id TEXT PRIMARY KEY REFERENCES support_tickets(id) ON DELETE CASCADE,
 reason TEXT NOT NULL DEFAULT '',
 blocked_by TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_support_ticket_blocks_created ON support_ticket_blocks(created_at DESC);
