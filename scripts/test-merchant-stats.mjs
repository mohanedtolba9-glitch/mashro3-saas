/* The merchant's numbers: today, this week, revenue, and what is not selling.
 *
 * Counted by the database over the merchant's own day, not by counting the hundred
 * orders the screen happens to load, and never in UTC: "today" in Cairo is not
 * "today" in UTC. The week starts on Saturday.
 *
 * Visits are not recorded anywhere per store, so there is no visits number. This
 * test pins that too: the payload must not invent one.
 */
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { merchantWindow, statText } from "../functions/api/_stats.js";
import { onRequestGet as dashboard } from "../functions/api/dashboard.js";

/* 1. The window. */
const noonUtc = Date.UTC(2026, 11, 26, 12, 0, 0); // Saturday 26 Dec 2026, 12:00 UTC
let window = merchantWindow(120, noonUtc); // Cairo, UTC+2
assert.equal(statText(window.dayStart), "2026-12-25 22:00:00", "the merchant's day starts at their midnight, not UTC's");
assert.equal(statText(window.dayEnd), "2026-12-26 22:00:00");
assert.equal(statText(window.weekStart), "2026-12-25 22:00:00", "Saturday is the first day of the week here");
let laterInWeek = merchantWindow(120, Date.UTC(2026, 11, 29, 9, 0, 0)); // Tuesday
assert.equal(statText(laterInWeek.weekStart), "2026-12-25 22:00:00", "the week still started on Saturday");
assert.equal(merchantWindow(0, noonUtc).offset, 0, "a missing offset counts in UTC rather than failing");
assert.equal(merchantWindow("nonsense", noonUtc).offset, 0, "a bad offset falls back to UTC");
assert.equal(merchantWindow(5000, noonUtc).offset, 0, "an impossible offset is refused");

const db = new DatabaseSync(":memory:");
db.exec(`
CREATE TABLE users(id TEXT PRIMARY KEY,name TEXT,email TEXT,is_active INTEGER DEFAULT 1);
CREATE TABLE sessions(id_hash TEXT PRIMARY KEY,user_id TEXT,expires_at INTEGER);
CREATE TABLE account_bans(user_id TEXT PRIMARY KEY,reason TEXT,expires_at INTEGER);
CREATE TABLE session_devices(session_hash TEXT PRIMARY KEY,device_hash TEXT);
CREATE TABLE device_bans(device_hash TEXT PRIMARY KEY,reason TEXT,expires_at INTEGER);
CREATE TABLE customer_devices(device_hash TEXT PRIMARY KEY,user_id TEXT,device_label TEXT,last_seen_at TEXT);
CREATE TABLE platform_settings(setting_key TEXT PRIMARY KEY,setting_value TEXT);
CREATE TABLE customer_notifications(id TEXT PRIMARY KEY,user_id TEXT,store_id TEXT,kind TEXT,title TEXT,message TEXT,entity_id TEXT,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE automation_events(id TEXT PRIMARY KEY,rule_key TEXT,entity_type TEXT,entity_id TEXT,status TEXT,details_json TEXT);
CREATE TABLE plans(code TEXT PRIMARY KEY,name TEXT,monthly_price INTEGER,description TEXT,products_limit INTEGER,monthly_orders_limit INTEGER,inventory_level TEXT,analytics_level TEXT,customization_level TEXT,priority_support INTEGER,theme_count INTEGER);
CREATE TABLE stores(id TEXT PRIMARY KEY,owner_id TEXT,name TEXT,slug TEXT,status TEXT,plan TEXT,delivery_fee INTEGER,whatsapp_phone TEXT,telegram_chat_id TEXT,payment_instructions TEXT,legacy_access INTEGER DEFAULT 0,subscription_started_at INTEGER,subscription_ends_at INTEGER,subscription_paused_at INTEGER,subscription_pause_until INTEGER,suspension_reason TEXT NOT NULL DEFAULT '',suspended_at INTEGER,suspended_by TEXT NOT NULL DEFAULT '',monthly_price_egp INTEGER DEFAULT 0,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE products(id TEXT PRIMARY KEY,store_id TEXT,name TEXT,description TEXT DEFAULT '',price INTEGER,stock INTEGER,image_url TEXT DEFAULT '',active INTEGER DEFAULT 1,low_stock_threshold INTEGER,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE product_options(id TEXT PRIMARY KEY,product_id TEXT,store_id TEXT,name TEXT,position INTEGER);
CREATE TABLE product_option_values(id TEXT PRIMARY KEY,option_id TEXT,product_id TEXT,store_id TEXT,value TEXT,position INTEGER);
CREATE TABLE product_variants(id TEXT PRIMARY KEY,product_id TEXT,store_id TEXT,combination TEXT,label TEXT,stock INTEGER,price_delta INTEGER,active INTEGER DEFAULT 1,updated_at TEXT);
CREATE TABLE product_images(id TEXT PRIMARY KEY,product_id TEXT,store_id TEXT,url TEXT,position INTEGER);
CREATE TABLE orders(id TEXT PRIMARY KEY,store_id TEXT,customer_name TEXT,customer_phone TEXT,customer_address TEXT,total INTEGER,status TEXT DEFAULT 'new',created_at TEXT DEFAULT CURRENT_TIMESTAMP,payment_status TEXT DEFAULT 'unpaid',order_number INTEGER DEFAULT 0);
CREATE TABLE order_items(id TEXT PRIMARY KEY,order_id TEXT,product_id TEXT,product_name TEXT,unit_price INTEGER,quantity INTEGER,variant_id TEXT,variant_label TEXT);
INSERT INTO plans VALUES('free','Free',0,'',20,-1,'basic','basic','limited',0,3);
INSERT INTO users(id,name,email,is_active) VALUES('owner-1','Merchant','merchant@example.test',1);
INSERT INTO stores(id,owner_id,name,slug,status,plan,delivery_fee) VALUES('store-1','owner-1','Merchant Store','merchant-store','active','free',25);
INSERT INTO products(id,store_id,name,price,stock,active) VALUES('p-sold','store-1','بيبيع',100,10,1);
INSERT INTO products(id,store_id,name,price,stock,active) VALUES('p-unsold','store-1','مش بيبيع',100,10,1);
INSERT INTO products(id,store_id,name,price,stock,active) VALUES('p-archived','store-1','متأرشف',100,0,0);
INSERT INTO orders(id,store_id,customer_name,customer_phone,customer_address,total,status,created_at) VALUES('o-today','store-1','A','01000000001','x',300,'new','2026-12-26 10:00:00');
INSERT INTO orders(id,store_id,customer_name,customer_phone,customer_address,total,status,created_at) VALUES('o-cancelled','store-1','B','01000000002','x',500,'cancelled','2026-12-26 11:00:00');
INSERT INTO orders(id,store_id,customer_name,customer_phone,customer_address,total,status,created_at) VALUES('o-lastweek','store-1','C','01000000003','x',900,'completed','2026-12-18 10:00:00');
INSERT INTO order_items(id,order_id,product_id,product_name,unit_price,quantity) VALUES('i-1','o-today','p-sold','بيبيع',300,1);
`);
class Statement {
 constructor(sql){this.sql=sql;this.args=[]}
 bind(...args){this.args=args;return this}
 async first(){return db.prepare(this.sql).get(...this.args)||null}
 async all(){return {results:db.prepare(this.sql).all(...this.args)}}
 async run(){const result=db.prepare(this.sql).run(...this.args);return {meta:{changes:Number(result.changes)}}}
}
const DB={prepare(sql){return new Statement(sql)},async batch(items){const results=[];for(const item of items)results.push(await item.run());return results}};
const env={DB};
const token="owner-session-token";
const hash=async value=>[...new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value)))].map(x=>x.toString(16).padStart(2,"0")).join("");
db.prepare("INSERT INTO sessions(id_hash,user_id,expires_at) VALUES(?,?,?)").run(await hash(token),"owner-1",Date.now()+3600000);
const request=query=>new Request("https://baynzo.test/api/dashboard"+query,{headers:{Cookie:"mashro3_session="+token}});

/* 2. The numbers, counted by the database over the window the browser named.
   The clock is frozen so this test says the same thing tomorrow. */
const realNow = Date.now;
Date.now = () => Date.UTC(2026, 11, 26, 12, 0, 0);
let data = await (await dashboard({request:request("?tz=120"),env})).json();
Date.now = realNow;
assert.equal(data.stats.orders_today,2,"both orders created inside the merchant's today are counted, cancelled or not");
assert.equal(data.stats.orders_week,2,"the order from last week is outside this week");
assert.equal(data.stats.revenue_week,300,"revenue counts the money that was not cancelled: 300, not 800");
assert.equal(data.stats.products_without_sales,1,"one active product never sold; an archived one is not a sales problem");
assert.deepEqual(data.stats.products_without_sales_names,["مش بيبيع"]);
assert.equal(data.stats.visits,undefined,"there is no visits number, because visits are not recorded");
assert.equal(data.stats.week_starts_on,"saturday");
assert.equal(data.stats.timezone_offset_minutes,120);

/* 3. Without an offset the numbers are still answered, in UTC. */
data = await (await dashboard({request:request(""),env})).json();
assert.equal(data.stats.timezone_offset_minutes,0);
assert.equal(typeof data.stats.orders_today,"number");

console.log("Merchant stats: the merchant's own day, a Saturday week, revenue without cancellations, unsold products, and no invented visits.");
