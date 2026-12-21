-- Deduplicate campaign funnel events without collecting customer identity.
CREATE UNIQUE INDEX IF NOT EXISTS idx_marketing_event_session_once
 ON marketing_events(store_id,link_id,event_type,session_key)
 WHERE link_id IS NOT NULL AND session_key<>'' AND event_type IN ('visit','checkout_started');
CREATE UNIQUE INDEX IF NOT EXISTS idx_marketing_event_order_once
 ON marketing_events(store_id,order_id)
 WHERE event_type='order_completed' AND order_id<>'';
