-- Read receipts and threaded replies for customer support conversations.
ALTER TABLE support_messages ADD COLUMN reply_to_id TEXT;
ALTER TABLE support_messages ADD COLUMN read_at TEXT;
