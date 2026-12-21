-- Signaling and history for support audio/video calls.
CREATE TABLE IF NOT EXISTS support_calls (
 id TEXT PRIMARY KEY,
 ticket_id TEXT NOT NULL REFERENCES support_tickets(id) ON DELETE CASCADE,
 caller_type TEXT NOT NULL CHECK(caller_type IN ('customer','admin')),
 caller_id TEXT NOT NULL,
 callee_type TEXT NOT NULL CHECK(callee_type IN ('customer','admin')),
 media_type TEXT NOT NULL CHECK(media_type IN ('audio','video')),
 status TEXT NOT NULL DEFAULT 'ringing' CHECK(status IN ('ringing','accepted','declined','ended','failed','missed')),
 offer_sdp TEXT NOT NULL,
 answer_sdp TEXT NOT NULL DEFAULT '',
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 ended_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_support_calls_ticket ON support_calls(ticket_id,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_support_calls_active ON support_calls(ticket_id,status,created_at DESC);
CREATE TABLE IF NOT EXISTS support_call_candidates (
 id TEXT PRIMARY KEY,
 call_id TEXT NOT NULL REFERENCES support_calls(id) ON DELETE CASCADE,
 sender_type TEXT NOT NULL CHECK(sender_type IN ('customer','admin')),
 sender_id TEXT NOT NULL,
 candidate_json TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_support_call_candidates_call ON support_call_candidates(call_id,created_at ASC);
