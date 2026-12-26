-- The free plan is permanent: no trial, no card, and it is capped at the first
-- 20 stores.
--
-- The production plans row for `free` still carried the trial copy
--   "A simple starting point for a new store. (After a month of trial, the price will be 99 EGP)"
-- and that description renders inside the Free card on the landing page, so it
-- advertised a trial and a monthly price the plan no longer has.
--
-- This migration only rewrites the description. No price column is touched.

UPDATE plans
SET description = 'A permanent free plan: no trial, no card, for the first 20 stores.',
    updated_at = CURRENT_TIMESTAMP
WHERE code = 'free'
  AND (description LIKE '%trial%' OR description LIKE '%99%');
