-- A wrong digit in the customer's number is what makes an order unreachable: the order
-- is real, the phone is not, and the merchant finds out at the courier's first call.
--
-- The customer now types the number twice and it is stored in one canonical shape
-- (+2010xxxxxxxx), so a mismatch is caught before the order is accepted. This is the
-- half of "phone confirmation" that needs no SMS gateway and costs nothing; a real OTP
-- needs a paid provider.
--
-- Existing orders stay unconfirmed: nobody verified those numbers.
ALTER TABLE orders ADD COLUMN customer_phone_confirmed INTEGER NOT NULL DEFAULT 0;
