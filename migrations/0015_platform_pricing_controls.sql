-- Configurable monthly/yearly discounts and subscription payment methods.
INSERT OR IGNORE INTO platform_settings(setting_key,setting_value) VALUES
 ('discount_monthly_percent','0'),
 ('discount_yearly_percent','30'),
 ('payment_wallet_enabled','1'),
 ('payment_instapay_enabled','1'),
 ('payment_telda_enabled','1');
