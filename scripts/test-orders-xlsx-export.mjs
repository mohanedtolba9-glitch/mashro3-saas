/* The orders export: a real spreadsheet, the merchant's own orders only.
 *
 * The store comes from the session. A request that names a store is ignored, so a
 * merchant cannot export another store's orders by editing the URL, and the plan
 * gate is the same one the CSV export already uses.
 *
 * The file is checked as a file: the ZIP signature, the sheet XML inside it (the
 * entries are stored, so the XML is plain text), the Arabic headers, the numbers
 * as numbers, and that a customer name from another store never appears.
 */
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { onRequestGet as exportOrders } from "../functions/api/export-orders.js";
import { columnName } from "../functions/api/_xlsx.js";

assert.equal(columnName(0), "A");
assert.equal(columnName(25), "Z");
assert.equal(columnName(26), "AA");

const db = new DatabaseSync(":memory:");
db.exec(`
CREATE TABLE users(id TEXT PRIMARY KEY,name TEXT,email TEXT,is_active INTEGER DEFAULT 1);
CREATE TABLE sessions(id_hash TEXT PRIMARY KEY,user_id TEXT,expires_at INTEGER);
CREATE TABLE account_bans(user_id TEXT PRIMARY KEY,reason TEXT,expires_at INTEGER);
CREATE TABLE session_devices(session_hash TEXT PRIMARY KEY,device_hash TEXT);
CREATE TABLE device_bans(device_hash TEXT PRIMARY KEY,reason TEXT,expires_at INTEGER);
CREATE TABLE customer_devices(device_hash TEXT PRIMARY KEY,user_id TEXT,device_label TEXT,last_seen_at TEXT);
CREATE TABLE platform_settings(setting_key TEXT PRIMARY KEY,setting_value TEXT);
CREATE TABLE plans(code TEXT PRIMARY KEY,name TEXT,monthly_price INTEGER,description TEXT,products_limit INTEGER,monthly_orders_limit INTEGER,inventory_level TEXT,analytics_level TEXT,customization_level TEXT,priority_support INTEGER,theme_count INTEGER);
CREATE TABLE stores(id TEXT PRIMARY KEY,owner_id TEXT,name TEXT,slug TEXT,status TEXT,plan TEXT,delivery_fee INTEGER,whatsapp_phone TEXT,telegram_chat_id TEXT,payment_instructions TEXT,legacy_access INTEGER DEFAULT 0,subscription_started_at INTEGER,subscription_ends_at INTEGER,subscription_paused_at INTEGER,subscription_pause_until INTEGER,suspension_reason TEXT NOT NULL DEFAULT '',suspended_at INTEGER,suspended_by TEXT NOT NULL DEFAULT '',monthly_price_egp INTEGER DEFAULT 0,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE orders(id TEXT PRIMARY KEY,store_id TEXT,customer_name TEXT,customer_phone TEXT,customer_address TEXT,note TEXT DEFAULT '',total INTEGER,status TEXT DEFAULT 'new',created_at TEXT DEFAULT CURRENT_TIMESTAMP,payment_status TEXT DEFAULT 'unpaid',order_number INTEGER DEFAULT 0);
CREATE TABLE order_items(id TEXT PRIMARY KEY,order_id TEXT,product_id TEXT,product_name TEXT,unit_price INTEGER,quantity INTEGER,variant_id TEXT,variant_label TEXT);
INSERT INTO plans VALUES('free','Free',0,'',20,-1,'basic','basic','limited',0,3);
INSERT INTO plans VALUES('starter','Starter',99,'',100,-1,'basic','basic','enhanced',0,10);
INSERT INTO users(id,name,email,is_active) VALUES('owner-1','Merchant','merchant@example.test',1);
INSERT INTO users(id,name,email,is_active) VALUES('owner-2','Other','other@example.test',1);
INSERT INTO stores(id,owner_id,name,slug,status,plan,delivery_fee) VALUES('store-1','owner-1','My Store','my-store','active','starter',25);
INSERT INTO stores(id,owner_id,name,slug,status,plan,delivery_fee) VALUES('store-2','owner-2','Other Store','other-store','active','starter',0);
INSERT INTO orders(id,store_id,customer_name,customer_phone,customer_address,total,status,created_at,payment_status,order_number) VALUES('o-1','store-1','هدى محمد','01000000001','عنوان',550,'new','2026-12-26 09:00:00','unpaid',1);
INSERT INTO orders(id,store_id,customer_name,customer_phone,customer_address,total,status,created_at,payment_status,order_number) VALUES('o-2','store-1','أحمد علي','01000000002','عنوان',200,'completed','2026-12-20 09:00:00','paid',2);
INSERT INTO orders(id,store_id,customer_name,customer_phone,customer_address,total,status,created_at,payment_status,order_number) VALUES('o-3','store-2','عميل تاني','01000000003','عنوان',999,'new','2026-12-26 09:00:00','unpaid',1);
INSERT INTO order_items(id,order_id,product_id,product_name,unit_price,quantity,variant_id,variant_label) VALUES('i-1','o-1','p-1','تيشيرت قطن',250,2,'v-1','M / أحمر');
INSERT INTO order_items(id,order_id,product_id,product_name,unit_price,quantity) VALUES('i-2','o-1','p-2','كوب',25,1);
INSERT INTO order_items(id,order_id,product_id,product_name,unit_price,quantity) VALUES('i-3','o-2','p-1','تيشيرت قطن',200,1);
INSERT INTO order_items(id,order_id,product_id,product_name,unit_price,quantity) VALUES('i-4','o-3','p-1','منتج التاني',999,1);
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
const call=(query="",cookie=true)=>exportOrders({request:new Request("https://baynzo.test/api/export-orders"+query,{headers:cookie?{Cookie:"mashro3_session="+token}:{}}),env});
const bytesOf=async response=>new Uint8Array(await response.arrayBuffer());
const asText=bytes=>new TextDecoder().decode(bytes);

/* 1. No session, no file. */
let response=await call("",false);
assert.equal(response.status,401,"an export without a session is refused");

/* 2. The plan gate is the one the CSV export already uses. */
db.prepare("UPDATE stores SET plan='free' WHERE id='store-1'").run();
response=await call("");
assert.equal(response.status,403,"the free plan does not get the export");
db.prepare("UPDATE stores SET plan='starter' WHERE id='store-1'").run();

/* 3. A real .xlsx with this store's rows. */
response=await call("?lang=ar");
assert.equal(response.status,200);
assert.equal(response.headers.get("Content-Type"),"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet","the file is a spreadsheet, not a CSV");
assert.match(response.headers.get("Content-Disposition")||"",/attachment; filename="orders-\d{4}-\d{2}-\d{2}\.xlsx"/);
let bytes=await bytesOf(response);
let text=asText(bytes);
assert.equal(bytes[0],0x50,"the file starts with a ZIP signature");
assert.equal(bytes[1],0x4b,"the file starts with a ZIP signature");
assert.ok(text.includes("xl/worksheets/sheet1.xml"),"the workbook carries a worksheet part");
assert.ok(text.includes("رقم الطلب")&&text.includes("اسم العميل")&&text.includes("حالة الطلب"),"Arabic headers when the dashboard is in Arabic");
assert.ok(text.includes("هدى محمد")&&text.includes("أحمد علي"),"both of this store's orders are in the file");
assert.equal(text.includes("عميل تاني"),false,"another store's customer never appears");
assert.equal(text.includes("منتج التاني"),false,"another store's line items never appear");
assert.equal(response.headers.get("X-Export-Rows"),"2");

/* 4. Items carry their quantity and their options. */
assert.ok(text.includes("تيشيرت قطن (M / أحمر) × 2"),"the item line names the combination and the quantity");

/* 5. Subtotal, delivery and total are the stored numbers. */
const rowsText=text.match(/<row r="2">.*?<\/row>/s)[0];
assert.ok(/<v>525<\/v>/.test(rowsText),"two shirts at 250 plus a mug at 25 is 525 of items, and that is the subtotal column");
assert.ok(/<v>25<\/v>/.test(rowsText),"the delivery column carries what the total has above the items");
assert.ok(/<v>550<\/v>/.test(rowsText),"the total is the stored total, not a re-calculation");

/* 6. A client-supplied store is ignored. */
response=await call("?store_id=store-2&store=store-2");
assert.equal(response.status,200);
text=asText(await bytesOf(response));
assert.equal(text.includes("عميل تاني"),false,"a store named in the query string is ignored; the session decides");

/* 7. The status filter narrows the same query. */
response=await call("?status=completed");
text=asText(await bytesOf(response));
assert.ok(text.includes("أحمد علي"));
assert.equal(text.includes("هدى محمد"),false,"the status filter is applied");
assert.equal(response.headers.get("X-Export-Rows"),"1");

/* 8. A date range narrows it too, and a broken range is refused. */
response=await call("?from=2026-12-25T00:00:00.000Z&to=2026-12-27T00:00:00.000Z");
text=asText(await bytesOf(response));
assert.ok(text.includes("هدى محمد"),"the order inside the range is exported");
assert.equal(text.includes("أحمد علي"),false,"the order outside the range is not");
assert.equal((await call("?from=not-a-date")).status,400,"a date that cannot be read is refused, not guessed");
assert.equal((await call("?from=2026-12-27T00:00:00.000Z&to=2026-12-25T00:00:00.000Z")).status,400,"a backwards range is refused");

/* 9. English headers when the dashboard is in English. */
text=asText(await bytesOf(await call("?lang=en")));
assert.ok(text.includes("Order number")&&text.includes("Customer"),"English headers when the dashboard is in English");

console.log("Orders export: session-scoped, plan-gated, filtered by status and date, and a real .xlsx with Arabic headers.");
