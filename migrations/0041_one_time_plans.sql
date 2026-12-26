-- One-time purchase model (December 2026).
--
-- The store is sold once instead of as a monthly subscription:
--   free     0 EGP      permanent, 20 products, 3 themes
--   starter  1,490 EGP  once, 100 products, all themes
--   pro      2,990 EGP  once, unlimited products
--   business 5,990 EGP  once, unlimited products
--
-- Prices are the owner's call (December 2026). The cheapest paid plan among
-- Egyptian competitors is around 399 EGP/month (~4,800 EGP/year), so every
-- one-time price here stays under a year of the competition.
--
-- The monthly order cap is removed from every plan: a quota that resets every
-- month reads as a subscription, which is exactly what this model drops.
-- `monthly_price` is kept untouched so the legacy monthly renewal path keeps
-- working for stores that are already on it.
--
-- Applied once by scripts/ensure-one-time-plans.mjs (guarded by the
-- one_time_model_applied setting), and validated on a fresh database by CI.

ALTER TABLE plans ADD COLUMN one_time_price INTEGER NOT NULL DEFAULT 0;

UPDATE plans SET one_time_price=0,    monthly_orders_limit=-1, products_limit=20,  theme_count=3  WHERE code='free';
UPDATE plans SET one_time_price=1490, monthly_orders_limit=-1, products_limit=100, theme_count=10 WHERE code='starter';
UPDATE plans SET one_time_price=2990, monthly_orders_limit=-1, products_limit=-1,  theme_count=10 WHERE code='pro';
UPDATE plans SET one_time_price=5990, monthly_orders_limit=-1, products_limit=-1,  theme_count=10 WHERE code='business';

UPDATE plans SET name='Free', description='باقة مجانية دائمة: متجرك و20 منتج وطلبات غير محدودة.' WHERE code='free';
UPDATE plans SET name='Start', description='لمتجر بدأ يبيع: 100 منتج وكل القوالب.' WHERE code='starter';
UPDATE plans SET name='Growth', description='لمتجر شغّال: منتجات غير محدودة وتحليلات وتنبؤ مخزون وحملات.' WHERE code='pro';
UPDATE plans SET name='Business', description='لمتجر كبير: كل حاجة وأعلى أولوية دعم وتجهيز معانا.' WHERE code='business';

-- The free plan no longer expires, so existing free stores become permanent too.
UPDATE stores SET subscription_ends_at=NULL WHERE plan='free';

-- Grandfathering: every store that exists when this runs keeps every feature it
-- has today, including the ones that become paid differentiators (campaigns and
-- marketing links). New stores start on the published tiers.
ALTER TABLE stores ADD COLUMN legacy_access INTEGER NOT NULL DEFAULT 0;
UPDATE stores SET legacy_access=1;
