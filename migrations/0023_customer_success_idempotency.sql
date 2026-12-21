-- Idempotency constraints for customer-success rewards and referral attribution.
CREATE UNIQUE INDEX IF NOT EXISTS idx_loyalty_ledger_reference
 ON loyalty_ledger(store_id,reference_id) WHERE reference_id<>'';
CREATE UNIQUE INDEX IF NOT EXISTS idx_referral_events_referred_store
 ON referral_events(referred_store_id) WHERE referred_store_id IS NOT NULL;
