-- Monthly and annual subscription terms with a 30% annual discount.
ALTER TABLE stores ADD COLUMN subscription_cycle TEXT NOT NULL DEFAULT 'monthly' CHECK(subscription_cycle IN ('monthly','yearly'));
ALTER TABLE stores ADD COLUMN subscription_amount_egp INTEGER NOT NULL DEFAULT 0 CHECK(subscription_amount_egp >= 0);
ALTER TABLE plan_change_requests ADD COLUMN billing_cycle TEXT NOT NULL DEFAULT 'monthly' CHECK(billing_cycle IN ('monthly','yearly'));
ALTER TABLE plan_change_requests ADD COLUMN duration_months INTEGER NOT NULL DEFAULT 1 CHECK(duration_months BETWEEN 1 AND 12);
ALTER TABLE plan_payment_intents ADD COLUMN billing_cycle TEXT NOT NULL DEFAULT 'monthly' CHECK(billing_cycle IN ('monthly','yearly'));
ALTER TABLE plan_payment_intents ADD COLUMN duration_months INTEGER NOT NULL DEFAULT 1 CHECK(duration_months BETWEEN 1 AND 12);
ALTER TABLE renewal_requests ADD COLUMN billing_cycle TEXT NOT NULL DEFAULT 'monthly' CHECK(billing_cycle IN ('monthly','yearly'));
ALTER TABLE renewal_requests ADD COLUMN duration_months INTEGER NOT NULL DEFAULT 1 CHECK(duration_months BETWEEN 1 AND 12);
UPDATE stores SET subscription_amount_egp=monthly_price_egp WHERE subscription_amount_egp=0;
