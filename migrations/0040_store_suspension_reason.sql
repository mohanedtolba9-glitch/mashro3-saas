-- Why a store was suspended, so the merchant is told the truth instead of always
-- reading "your subscription expired". SQLite has no ADD COLUMN IF NOT EXISTS, so
-- scripts/ensure-suspension-schema.mjs applies these two statements only when the
-- columns are missing, and the deploy workflow runs it before every release.
ALTER TABLE stores ADD COLUMN suspension_reason TEXT NOT NULL DEFAULT '';
ALTER TABLE stores ADD COLUMN suspended_at INTEGER;
ALTER TABLE stores ADD COLUMN suspended_by TEXT NOT NULL DEFAULT '';
