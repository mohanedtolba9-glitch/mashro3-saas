-- Per-store monthly subscription price. Trial conversion defaults to EGP 99.
ALTER TABLE stores ADD COLUMN monthly_price_egp INTEGER NOT NULL DEFAULT 99 CHECK(monthly_price_egp >= 0 AND monthly_price_egp <= 10000000);
UPDATE stores SET monthly_price_egp=99 WHERE monthly_price_egp IS NULL;
