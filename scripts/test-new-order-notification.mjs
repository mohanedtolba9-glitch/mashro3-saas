import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { onRequestPost } from "../functions/api/public/store/[slug]/orders.js";

const db = new DatabaseSync(":memory:");
db.exec(`
CREATE TABLE stores(id TEXT PRIMARY KEY,owner_id TEXT,name TEXT,slug TEXT,plan TEXT,status TEXT,subscription_pause_until INTEGER,subscription_paused_at INTEGER,subscription_ends_at INTEGER,whatsapp_phone TEXT,telegram_chat_id TEXT,delivery_fee INTEGER,payment_instructions TEXT);
CREATE TABLE plans(code TEXT PRIMARY KEY,name TEXT,monthly_price INTEGER,description TEXT,products_limit INTEGER,monthly_orders_limit INTEGER,inventory_level TEXT,analytics_level TEXT,customization_level TEXT,priority_support INTEGER,theme_count INTEGER);
CREATE TABLE products(id TEXT PRIMARY KEY,store_id TEXT,name TEXT,price INTEGER,stock INTEGER,active INTEGER,low_stock_threshold INTEGER);
CREATE TABLE product_options(id TEXT PRIMARY KEY,product_id TEXT,store_id TEXT,name TEXT,position INTEGER);
CREATE TABLE product_option_values(id TEXT PRIMARY KEY,option_id TEXT,product_id TEXT,store_id TEXT,value TEXT,position INTEGER);
CREATE TABLE product_variants(id TEXT PRIMARY KEY,product_id TEXT,store_id TEXT,combination TEXT,label TEXT,stock INTEGER,price_delta INTEGER,active INTEGER,updated_at TEXT);

CREATE TABLE orders(id TEXT PRIMARY KEY,store_id TEXT,customer_name TEXT,customer_phone TEXT,customer_address TEXT,note TEXT,total INTEGER,status TEXT,customer_phone_alt TEXT,governorate TEXT,district TEXT,latitude REAL,longitude REAL,payment_method TEXT,payment_status TEXT,loyalty_consent INTEGER,created_at TEXT DEFAULT CURRENT_TIMESTAMP,order_number INTEGER,track_token TEXT NOT NULL DEFAULT '',updated_at TEXT,customer_phone_confirmed INTEGER NOT NULL DEFAULT 0,customer_email TEXT NOT NULL DEFAULT '',discount_egp INTEGER NOT NULL DEFAULT 0,coupon_code TEXT NOT NULL DEFAULT '');
CREATE TABLE order_items(id TEXT PRIMARY KEY,order_id TEXT,product_id TEXT,product_name TEXT,unit_price INTEGER,quantity INTEGER,variant_id TEXT,variant_label TEXT);CREATE TABLE marketing_links(id TEXT PRIMARY KEY,store_id TEXT,code TEXT,is_active INTEGER);CREATE TABLE marketing_events(id TEXT PRIMARY KEY,store_id TEXT,link_id TEXT,event_type TEXT,order_id TEXT,session_key TEXT,created_at TEXT DEFAULT CURRENT_TIMESTAMP,UNIQUE(link_id,event_type,session_key));
CREATE TABLE customer_notifications(id TEXT PRIMARY KEY,user_id TEXT,store_id TEXT,kind TEXT,title TEXT,message TEXT,entity_id TEXT,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE automation_events(id TEXT PRIMARY KEY,rule_key TEXT,entity_type TEXT,entity_id TEXT,status TEXT,details_json TEXT,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE platform_settings(setting_key TEXT PRIMARY KEY,setting_value TEXT);
INSERT INTO stores VALUES('store-1','owner-1','Test Store','test-store','starter','active',NULL,NULL,0,'01012345678','',25,'تحويل فودافون كاش');
INSERT INTO plans VALUES('starter','Starter',99,'Test',50,200,'basic','basic','enhanced',0,5);
INSERT INTO products VALUES('product-1','store-1','Test product',100,5,1,5);
`);
class Statement {
 constructor(sql){this.sql=sql;this.args=[]}
 bind(...args){this.args=args;return this}
 first(){return db.prepare(this.sql).get(...this.args)||null}
 all(){return {results:db.prepare(this.sql).all(...this.args)}}
 async run(){const result=db.prepare(this.sql).run(...this.args);return {meta:{changes:Number(result.changes)}}}
}
const DB={prepare(sql){return new Statement(sql)},async batch(statements){const results=[];for(const statement of statements)results.push(await statement.run());return results}};
const env={DB};
const request=new Request("https://baynzo.test/api/public/store/test-store/orders",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({customer_name:"Test Customer",customer_phone:"01012345678",customer_address:"12 Test Street",governorate:"Cairo",district:"Nasr City",payment_method:"whatsapp",items:[{product_id:"product-1",quantity:1}]})});
const response=await onRequestPost({request,env,params:{slug:"test-store"}});
assert.equal(response.status,201);
const result=await response.json();
assert.equal(result.order_number,1,"the first order in a store must carry the human number 1");
assert.equal(result.whatsapp_url.startsWith("https://wa.me/201012345678?text="),true,"Egyptian local mobile number must be normalized to E.164 country-code form");
const notification=db.prepare("SELECT kind,title,entity_id FROM customer_notifications WHERE user_id='owner-1' AND store_id='store-1'").get();
assert.equal(notification.kind,"new_order","merchant must receive an in-app new-order notification");
assert.equal(notification.entity_id,result.order_id);
assert.equal(db.prepare("SELECT stock FROM products WHERE id='product-1'").get().stock,4);
console.log("New-order merchant notification and Egyptian WhatsApp URL integration checks passed.");
