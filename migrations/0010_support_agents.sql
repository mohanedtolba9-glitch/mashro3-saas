-- Separate least-privilege accounts for customer-support staff.
CREATE TABLE IF NOT EXISTS support_agents (
 id TEXT PRIMARY KEY,
 name TEXT NOT NULL,
 email TEXT NOT NULL UNIQUE COLLATE NOCASE,
 password_hash TEXT NOT NULL,
 is_active INTEGER NOT NULL DEFAULT 1 CHECK(is_active IN (0,1)),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS support_agent_sessions (
 token_hash TEXT PRIMARY KEY,
 agent_id TEXT NOT NULL REFERENCES support_agents(id) ON DELETE CASCADE,
 expires_at INTEGER NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_support_agent_sessions_expiry ON support_agent_sessions(expires_at);
