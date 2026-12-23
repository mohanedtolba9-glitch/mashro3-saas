import {spawnSync} from "node:child_process";
import {existsSync} from "node:fs";
const localWrangler=existsSync("./node_modules/.bin/wrangler");
const command=localWrangler?"./node_modules/.bin/wrangler":"npx";
const prefix=localWrangler?[]:["--yes","wrangler@4"];
const common=[...prefix,"d1","execute","mashro3-db","--remote","--config","wrangler.toml"];
function run(args,allowFailure=false){
 const result=spawnSync(command,[...common,...args],{stdio:"inherit",shell:false});
 if(result.status!==0&&!allowFailure)process.exit(result.status||1);
 return result.status===0;
}
run(["--command","CREATE TABLE IF NOT EXISTS platform_settings (setting_key TEXT PRIMARY KEY, setting_value TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)"]);
run(["--command","INSERT OR IGNORE INTO platform_settings(setting_key,setting_value) VALUES ('payment_wallet_number','01013424033'),('payment_instapay_username','mohanedtareq1926@intapay'),('payment_telda_username','@mohaned192619')"]);
run(["--command","CREATE TABLE IF NOT EXISTS telegram_plan_notifications (intent_id TEXT PRIMARY KEY REFERENCES plan_payment_intents(id) ON DELETE CASCADE, telegram_chat_id TEXT NOT NULL, telegram_message_id INTEGER NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)"]);
run(["--command","CREATE TABLE IF NOT EXISTS admin_devices (device_id TEXT PRIMARY KEY,token_hash TEXT NOT NULL UNIQUE,device_name TEXT NOT NULL DEFAULT 'Unknown device',platform TEXT NOT NULL DEFAULT 'unknown',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,last_seen_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,expires_at INTEGER NOT NULL)"]);
run(["--command","CREATE INDEX IF NOT EXISTS idx_admin_devices_created ON admin_devices(created_at DESC)"]);
run(["--command","CREATE TABLE IF NOT EXISTS admin_login_events (id TEXT PRIMARY KEY,email TEXT NOT NULL,event_type TEXT NOT NULL,device_name TEXT NOT NULL DEFAULT 'Unknown device',platform TEXT NOT NULL DEFAULT 'unknown',user_agent TEXT NOT NULL DEFAULT '',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)"]);
run(["--command","CREATE INDEX IF NOT EXISTS idx_admin_login_events_created ON admin_login_events(created_at DESC)"]);
if(!run(["--command","SELECT theme_id FROM stores LIMIT 1"],true)){
 run(["--command","ALTER TABLE stores ADD COLUMN theme_id TEXT NOT NULL DEFAULT 'classic-white'"]);
}
if(!run(["--command","SELECT theme_count FROM plans LIMIT 1"],true)){
 run(["--command","ALTER TABLE plans ADD COLUMN theme_count INTEGER NOT NULL DEFAULT 3 CHECK(theme_count >= 3 AND theme_count <= 10)"]);
}
run(["--command","UPDATE plans SET theme_count=CASE code WHEN 'free' THEN 3 WHEN 'starter' THEN 5 WHEN 'pro' THEN 7 WHEN 'business' THEN 10 ELSE 3 END"]);
run(["--command","UPDATE stores SET monthly_price_egp=99 WHERE plan='free' AND monthly_price_egp=0"]);
run(["--command","UPDATE stores SET theme_id=CASE plan WHEN 'starter' THEN 'urban-dark' WHEN 'pro' THEN 'royal-gold' WHEN 'business' THEN 'obsidian-luxe' ELSE 'classic-white' END WHERE theme_id='classic-white' AND plan IN ('starter','pro','business')"]);

run(["--command","CREATE TABLE IF NOT EXISTS platform_expenses (id TEXT PRIMARY KEY,amount_egp REAL NOT NULL CHECK(amount_egp>0),category TEXT NOT NULL,description TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)"]);
run(["--command","CREATE INDEX IF NOT EXISTS idx_platform_expenses_created ON platform_expenses(created_at DESC)"]);
run(["--command","CREATE TABLE IF NOT EXISTS guest_chats (id TEXT PRIMARY KEY,guest_token_hash TEXT NOT NULL,guest_name TEXT NOT NULL,guest_email TEXT NOT NULL DEFAULT '',status TEXT NOT NULL DEFAULT 'open',needs_human INTEGER NOT NULL DEFAULT 0,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)"]);
run(["--command","CREATE INDEX IF NOT EXISTS idx_guest_chats_updated ON guest_chats(needs_human DESC,updated_at DESC)"]);
run(["--command","CREATE TABLE IF NOT EXISTS guest_chat_messages (id TEXT PRIMARY KEY,chat_id TEXT NOT NULL REFERENCES guest_chats(id) ON DELETE CASCADE,sender_type TEXT NOT NULL,message TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)"]);
run(["--command","CREATE INDEX IF NOT EXISTS idx_guest_chat_messages_chat ON guest_chat_messages(chat_id,created_at)"]);

// Ensure the customer-success, referral, loyalty, add-on, knowledge-base and automation tables exist.
run(["--file","migrations/0022_customer_success_automation.sql"]);
run(["--file","migrations/0023_customer_success_idempotency.sql"]);
run(["--file","migrations/0024_marketing_campaigns.sql"]);
run(["--file","migrations/0025_growth_and_operations.sql"]);
if(!run(["--command","SELECT loyalty_consent FROM orders LIMIT 1"],true)){
 run(["--file","migrations/0026_storefront_loyalty_consent.sql"]);
}

if(!run(["--command","SELECT subscription_pause_until FROM stores LIMIT 1"],true)){
 run(["--file","migrations/0027_subscription_pause.sql"]);
run(["--file","migrations/0028_marketing_event_deduplication.sql"]);
}

// Always ensure the platform acquisition analytics table exists, independently of older schema checks.
run(["--file","migrations/0035_platform_acquisition_analytics.sql"]);
