-- The WhatsApp order button belongs to the merchant, not to the platform.
--
-- A store that has never touched this setting keeps the storefront it has today:
-- the column defaults to 0, so no existing store gains a button it did not ask
-- for. Turning it on is one toggle in the store settings; the storefront then
-- shows a button that opens a chat with the store's own saved WhatsApp number.
-- Checkout is untouched either way: both paths stay open.
ALTER TABLE stores ADD COLUMN whatsapp_order_enabled INTEGER NOT NULL DEFAULT 0;
