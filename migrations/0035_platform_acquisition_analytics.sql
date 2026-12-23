-- Anonymous, first-party acquisition funnel for the BAYNZO platform.
-- Stores random browser session tokens only; never stores names, emails, IPs or passwords.
CREATE TABLE IF NOT EXISTS platform_analytics_events (
 id TEXT PRIMARY KEY,
 session_id TEXT NOT NULL,
 event_type TEXT NOT NULL CHECK(event_type IN ('page_view','signup_page_view','signup_click','signup_completed')),
 page_path TEXT NOT NULL DEFAULT '/',
 source TEXT NOT NULL DEFAULT 'direct',
 medium TEXT NOT NULL DEFAULT '',
 campaign TEXT NOT NULL DEFAULT '',
 referrer_host TEXT NOT NULL DEFAULT '',
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_platform_analytics_created ON platform_analytics_events(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_platform_analytics_source ON platform_analytics_events(source,created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_platform_analytics_page_once
 ON platform_analytics_events(session_id,event_type,page_path)
 WHERE event_type IN ('page_view','signup_page_view');
CREATE UNIQUE INDEX IF NOT EXISTS idx_platform_analytics_signup_once
 ON platform_analytics_events(session_id,event_type)
 WHERE event_type IN ('signup_click','signup_completed');
