-- Prevent duplicate KHOFASH AI replies to the same customer message.
CREATE UNIQUE INDEX IF NOT EXISTS idx_support_ai_reply_once
ON support_messages(reply_to_id)
WHERE sender_type='admin' AND sender_id='khofash-ai' AND reply_to_id IS NOT NULL;
