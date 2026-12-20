import {spawnSync} from "node:child_process";
const common=["--yes","wrangler@4","d1","execute","mashro3-db","--remote","--config","wrangler.toml"];
function run(args,allowFailure=false){
 const result=spawnSync("npx",[...common,...args],{stdio:"inherit",shell:false});
 if(result.status!==0&&!allowFailure)process.exit(result.status||1);
 return result.status===0;
}
run(["--command","CREATE TABLE IF NOT EXISTS platform_settings (setting_key TEXT PRIMARY KEY, setting_value TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)"]);
run(["--command","INSERT OR IGNORE INTO platform_settings(setting_key,setting_value) VALUES ('payment_wallet_number','01013424033'),('payment_instapay_username','mohanedtareq1926@intapay'),('payment_telda_username','@mohaned192619')"]);
run(["--command","CREATE TABLE IF NOT EXISTS telegram_plan_notifications (intent_id TEXT PRIMARY KEY REFERENCES plan_payment_intents(id) ON DELETE CASCADE, telegram_chat_id TEXT NOT NULL, telegram_message_id INTEGER NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)"]);
if(!run(["--command","SELECT theme_id FROM stores LIMIT 1"],true)){
 run(["--command","ALTER TABLE stores ADD COLUMN theme_id TEXT NOT NULL DEFAULT 'classic-white'"]);
}
if(!run(["--command","SELECT theme_count FROM plans LIMIT 1"],true)){
 run(["--command","ALTER TABLE plans ADD COLUMN theme_count INTEGER NOT NULL DEFAULT 3 CHECK(theme_count >= 3 AND theme_count <= 10)"]);
}
run(["--command","UPDATE plans SET theme_count=CASE code WHEN 'free' THEN 3 WHEN 'starter' THEN 5 WHEN 'pro' THEN 7 WHEN 'business' THEN 10 ELSE 3 END"]);
run(["--command","UPDATE stores SET monthly_price_egp=99 WHERE plan='free' AND monthly_price_egp=0"]);
run(["--command","UPDATE stores SET theme_id=CASE plan WHEN 'starter' THEN 'urban-dark' WHEN 'pro' THEN 'royal-gold' WHEN 'business' THEN 'obsidian-luxe' ELSE 'classic-white' END WHERE theme_id='classic-white' AND plan IN ('starter','pro','business')"]);
