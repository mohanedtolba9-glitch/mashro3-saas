-- Correct the known malformed legacy response text in stored support conversations.
UPDATE support_messages
SET message='طلبك قيد المراجعة.'
WHERE message IN ('أنتr request is being reviewed.','أنتr request is being reviewed');
