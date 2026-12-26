-- Owner approval queue and immutable support-agent audit trail.
CREATE TABLE IF NOT EXISTS support_owner_action_requests (
 id TEXT PRIMARY KEY,
 request_type TEXT NOT NULL CHECK(request_type IN ('suspend_account','renew_subscription')),
 store_id TEXT NOT NULL REFERENCES stores(id) ON DELETE RESTRICT,
 owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
 reason TEXT NOT NULL CHECK(length(trim(reason)) BETWEEN 5 AND 2000),
 requested_by_agent_id TEXT NOT NULL REFERENCES support_agents(id) ON DELETE RESTRICT,
 requested_by_email TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 decided_by_email TEXT NOT NULL DEFAULT '',
 decided_at TEXT,
 applied_at TEXT,
 decision_reason TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_support_owner_requests_status ON support_owner_action_requests(status,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_support_owner_requests_store ON support_owner_action_requests(store_id,created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_support_owner_pending_unique ON support_owner_action_requests(store_id,request_type) WHERE status='pending';
CREATE TABLE IF NOT EXISTS support_agent_audit_logs (
 id TEXT PRIMARY KEY,
 agent_id TEXT NOT NULL REFERENCES support_agents(id) ON DELETE RESTRICT,
 agent_email TEXT NOT NULL,
 action TEXT NOT NULL,
 store_id TEXT NOT NULL DEFAULT '',
 ticket_id TEXT NOT NULL DEFAULT '',
 request_id TEXT NOT NULL DEFAULT '',
 details_json TEXT NOT NULL DEFAULT '{}',
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_support_agent_audit_created ON support_agent_audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_support_agent_audit_store ON support_agent_audit_logs(store_id,created_at DESC);
