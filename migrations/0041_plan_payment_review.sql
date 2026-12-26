-- In-app plan payment review (December 2026).
--
-- The merchant used to be sent to an external page (khofash-site) and the app
-- asked that page whether a transfer had been verified. That page returned 404
-- for every intent, so no payment could ever complete. The payment is now
-- reviewed inside BAYNZO: the merchant uploads the transfer screenshot against
-- the intent, and the owner approves or rejects it from the admin panel or the
-- Telegram buttons.
--
-- The review lifecycle is a new `stage` column. `status` keeps its original
-- three values ('pending','completed','expired') because its CHECK constraint
-- cannot be widened in place, and every decision in the code reads `stage`:
--
--   created -> awaiting_review -> approved | rejected
--                 \-> expired (the merchant never finished, or it timed out)
--
-- `expires_at` is what frees a store from a checkout it never completed, so a
-- merchant can always start a new payment.

ALTER TABLE plan_payment_intents ADD COLUMN stage TEXT NOT NULL DEFAULT 'created';
ALTER TABLE plan_payment_intents ADD COLUMN expires_at INTEGER;
ALTER TABLE plan_payment_intents ADD COLUMN submitted_at INTEGER;
ALTER TABLE plan_payment_intents ADD COLUMN reviewed_at INTEGER;
ALTER TABLE plan_payment_intents ADD COLUMN reviewed_by TEXT NOT NULL DEFAULT '';
ALTER TABLE plan_payment_intents ADD COLUMN review_note TEXT NOT NULL DEFAULT '';
ALTER TABLE plan_payment_intents ADD COLUMN payment_method TEXT NOT NULL DEFAULT '';
ALTER TABLE plan_payment_intents ADD COLUMN reported_amount_egp INTEGER;
ALTER TABLE plan_payment_intents ADD COLUMN paid_amount_egp INTEGER;
ALTER TABLE plan_payment_intents ADD COLUMN proof_id TEXT;
ALTER TABLE plan_payment_intents ADD COLUMN grant_kind TEXT NOT NULL DEFAULT '';

-- Existing rows keep their meaning: a completed intent was approved, an expired
-- one is expired, and anything still pending is an old external checkout that the
-- 24-hour rule below will clear.
UPDATE plan_payment_intents SET stage='approved', reviewed_at=completed_at WHERE status='completed';
UPDATE plan_payment_intents SET stage='expired' WHERE status='expired';

CREATE INDEX IF NOT EXISTS idx_plan_payment_intents_stage ON plan_payment_intents(stage,created_at DESC);

-- Transfer screenshots live next to the intent they prove. D1 is the only
-- storage this app has, so the image is stored as base64 text; the API caps it
-- at 800 KB decoded and the browser compresses before uploading.
CREATE TABLE IF NOT EXISTS plan_payment_proofs (
 id TEXT PRIMARY KEY,
 intent_id TEXT NOT NULL REFERENCES plan_payment_intents(id) ON DELETE CASCADE,
 store_id TEXT NOT NULL,
 owner_id TEXT NOT NULL,
 method TEXT NOT NULL DEFAULT '',
 mime_type TEXT NOT NULL,
 byte_size INTEGER NOT NULL DEFAULT 0,
 image_base64 TEXT NOT NULL,
 reported_amount_egp INTEGER,
 merchant_note TEXT NOT NULL DEFAULT '',
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_plan_payment_proofs_intent ON plan_payment_proofs(intent_id,created_at DESC);
