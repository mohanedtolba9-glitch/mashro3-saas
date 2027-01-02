/* Low stock, told once and told the same way everywhere.
 *
 * Before this, "low" was the literal 5 in two places: a dashboard query and the notification
 * sent when a checkout crossed it. A merchant selling forty units a week and one selling one a
 * month need different numbers, so the line is now per product with 5 as the fallback, and one
 * module (functions/api/_stock.js) decides it for the notice, the product list and the alert.
 *
 * This test pins: the default, an explicit 0, a product whose own line is higher than the
 * default, a product with options (the line compares the sellable sum), the plan gate that
 * still belongs to the Pro tier, and that a save which does not mention the field cannot wipe
 * a line the merchant already set.
 */
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { DEFAULT_LOW_STOCK_THRESHOLD, isLowStock, lowStockThreshold, parseLowStockThreshold } from "../functions/api/_stock.js";
import { onRequestPost as createProduct } from "../functions/api/products.js";
import { onRequestPut as updateProduct } from "../functions/api/products/[id].js";
import { onRequestGet as dashboard } from "../functions/api/dashboard.js";
import { onRequestPost as placeOrder } from "../functions/api/public/store/[slug]/orders.js";

/* 1. One rule, three answers. */
assert.equal(DEFAULT_LOW_STOCK_THRESHOLD, 5, "the fallback stays the number the dashboard always used");
assert.equal(lowStockThreshold({ stock: 3 }), 5, "a product without a threshold uses the default");
assert.equal(lowStockThreshold({ stock: 3, low_stock_threshold: null }), 5, "NULL means never set");
assert.equal(lowStockThreshold({ stock: 3, low_stock_threshold: 0 }), 0, "0 is a real setting: tell me when it is gone");
assert.equal(lowStockThreshold({ stock: 3, low_stock_threshold: 12 }), 12);
assert.equal(isLowStock({ stock: 5 }), true, "at the line counts as low");
assert.equal(isLowStock({ stock: 6 }), false, "one above the line is not low");
assert.equal(isLowStock({ stock: 0, low_stock_threshold: 0 }), true, "an empty shelf is always low");
assert.equal(parseLowStockThreshold(""), null, "a blank field means the merchant did not set one");
assert.equal(parseLowStockThreshold(null), null);
assert.equal(parseLowStockThreshold("7"), 7, "a form value arrives as text");
assert.equal(parseLowStockThreshold(-1), undefined, "a negative line is refused");
assert.equal(parseLowStockThreshold("abc"), undefined, "so is text");
assert.equal(parseLowStockThreshold(1.5), undefined, "and a fraction of a unit");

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
CREATE UNIQUE INDEX idx_variant ON product_variants(product_id,combination);
CREATE TABLE product_images(id TEXT PRIMARY KEY,product_id TEXT,store_id TEXT,url TEXT,position INTEGER);
CREATE TABLE orders(id TEXT PRIMARY KEY,store_id TEXT,customer_name TEXT,customer_phone TEXT,customer_address TEXT,note TEXT DEFAULT '',total INTEGER,status TEXT DEFAULT 'new',created_at TEXT DEFAULT CURRENT_TIMESTAMP,customer_phone_alt TEXT DEFAULT '',governorate TEXT DEFAULT '',district TEXT DEFAULT '',latitude REAL,longitude REAL,payment_method TEXT DEFAULT 'cod',payment_status TEXT DEFAULT 'unpaid',payment_note TEXT DEFAULT '',loyalty_consent INTEGER DEFAULT 0,order_number INTEGER DEFAULT 0,track_token TEXT,customer_phone_confirmed INTEGER DEFAULT 0,customer_email TEXT NOT NULL DEFAULT '',discount_egp INTEGER NOT NULL DEFAULT 0,coupon_code TEXT NOT NULL DEFAULT '');
CREATE TABLE order_items(id TEXT PRIMARY KEY,order_id TEXT,product_id TEXT,product_name TEXT,unit_price INTEGER,quantity INTEGER,variant_id TEXT,variant_label TEXT);
CREATE TABLE marketing_links(id TEXT PRIMARY KEY,store_id TEXT,code TEXT,is_active INTEGER);
CREATE TABLE marketing_events(id TEXT PRIMARY KEY,store_id TEXT,link_id TEXT,event_type TEXT,order_id TEXT,session_key TEXT,created_at TEXT DEFAULT CURRENT_TIMESTAMP,UNIQUE(link_id,event_type,session_key));
INSERT INTO plans VALUES('free','Free',0,'',20,-1,'basic','basic','limited',0,3);
INSERT INTO plans VALUES('pro','Pro',0,'',-1,-1,'advanced','advanced','full',1,10);
INSERT INTO users(id,name,email,is_active) VALUES('owner-1','Merchant','merchant@example.test',1);
INSERT INTO stores(id,owner_id,name,slug,status,plan,delivery_fee) VALUES('store-1','owner-1','Merchant Store','merchant-store','active','pro',25);
INSERT INTO products(id,store_id,name,price,stock,active) VALUES('p-default','store-1','Default line',100,2,1);
INSERT INTO products(id,store_id,name,price,stock,active,low_stock_threshold) VALUES('p-wide','store-1','Wide line',100,8,1,10);
INSERT INTO products(id,store_id,name,price,stock,active) VALUES('p-fine','store-1','Fine',100,8,1);
INSERT INTO products(id,store_id,name,price,stock,active,low_stock_threshold) VALUES('p-zero','store-1','Zero line',100,0,1,0);
INSERT INTO products(id,store_id,name,price,stock,active,low_stock_threshold) VALUES('p-hidden','store-1','Archived',100,0,0,5);
INSERT INTO products(id,store_id,name,price,stock,active,low_stock_threshold) VALUES('p-options','store-1','With options',100,4,1,10);
INSERT INTO product_options(id,product_id,store_id,name,position) VALUES('opt-1','p-options','store-1','المقاس',0);
INSERT INTO product_option_values(id,option_id,product_id,store_id,value,position) VALUES('val-1','opt-1','p-options','store-1','M',0);
INSERT INTO product_variants(id,product_id,store_id,combination,label,stock,price_delta,active) VALUES('var-1','p-options','store-1','M','M',3,0,1);
INSERT INTO product_variants(id,product_id,store_id,combination,label,stock,price_delta,active) VALUES('var-2','p-options','store-1','L','L',1,0,1);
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
const request=(path,init={})=>new Request("https://baynzo.test"+path,{...init,headers:{Cookie:"mashro3_session="+token,"Content-Type":"application/json",...(init.headers||{})}});

/* 2. The dashboard notice follows each product's own line, on the stock the merchant sees. */
const load=async()=>(await dashboard({request:request("/api/dashboard"),env})).json();
let data=await load();
assert.deepEqual(data.low_stock.map(x=>x.id).sort(),["p-default","p-options","p-wide","p-zero"],"a product at or below its own line is listed; one above the default is not");
assert.deepEqual(data.low_stock.find(x=>x.id==="p-wide"),{id:"p-wide",name:"Wide line",stock:8,threshold:10},"the notice names the line that was crossed");
assert.deepEqual(data.low_stock.find(x=>x.id==="p-zero"),{id:"p-zero",name:"Zero line",stock:0,threshold:0},"a threshold of 0 is respected, not replaced by the default");
assert.equal(data.low_stock.some(x=>x.id==="p-hidden"),false,"an archived product is not a restock task");
assert.deepEqual(data.low_stock.find(x=>x.id==="p-options"),{id:"p-options",name:"With options",stock:4,threshold:10},"a product with options is judged on what can actually be sold");
assert.equal(data.products.find(x=>x.id==="p-wide").is_low_stock,true,"the product list can mark it");
assert.equal(data.products.find(x=>x.id==="p-fine").is_low_stock,false,"8 against the default 5 is not low");
assert.equal(data.products.find(x=>x.id==="p-fine").threshold,5,"the effective line travels with the product");

/* 3. The notice stays a Pro feature, as the pricing page sells it. */
db.prepare("UPDATE stores SET plan='free' WHERE id='store-1'").run();
data=await load();
assert.deepEqual(data.low_stock,[],"the free plan does not get the low-stock notice");
assert.equal(data.products.find(x=>x.id==="p-wide").is_low_stock,true,"the per-product fact is still computed; only the notice is a tier");
db.prepare("UPDATE stores SET plan='pro' WHERE id='store-1'").run();

/* 4. Saving a product keeps, sets or clears the line, and an edit that does not send it keeps it. */
let response=await createProduct({request:request("/api/products",{method:"POST",body:JSON.stringify({name:"New product",price:50,stock:4,low_stock_threshold:"9"})}),env});
if(response.status!==201){console.error("POST failed",response.status,await response.text());process.exit(1)}
assert.equal(db.prepare("SELECT low_stock_threshold FROM products WHERE name='New product'").get().low_stock_threshold,9,"the merchant's line is stored");
response=await createProduct({request:request("/api/products",{method:"POST",body:JSON.stringify({name:"Blank threshold",price:50,stock:4,low_stock_threshold:""})}),env});
assert.equal(response.status,201);
assert.equal(db.prepare("SELECT low_stock_threshold FROM products WHERE name='Blank threshold'").get().low_stock_threshold,null,"a blank field stores NULL, not 0");
response=await createProduct({request:request("/api/products",{method:"POST",body:JSON.stringify({name:"Bad threshold",price:50,stock:4,low_stock_threshold:"-3"})}),env});
assert.equal(response.status,400,"a refused threshold does not create the product");
assert.equal(db.prepare("SELECT COUNT(*) n FROM products WHERE name='Bad threshold'").get().n,0);

const edit=(body)=>updateProduct({request:request("/api/products/p-wide",{method:"PUT",body:JSON.stringify(body)}),env,params:{id:"p-wide"}});
response=await edit({name:"Wide line",price:100,stock:8});
assert.equal(response.status,200);
assert.equal(db.prepare("SELECT low_stock_threshold FROM products WHERE id='p-wide'").get().low_stock_threshold,10,"an edit that does not carry the field keeps the line");
response=await edit({name:"Wide line",price:100,stock:8,low_stock_threshold:"14"});
assert.equal(response.status,200);
assert.equal(db.prepare("SELECT low_stock_threshold FROM products WHERE id='p-wide'").get().low_stock_threshold,14,"the merchant can change the line");
response=await edit({name:"Wide line",price:100,stock:8,low_stock_threshold:""});
assert.equal(response.status,200);
assert.equal(db.prepare("SELECT low_stock_threshold FROM products WHERE id='p-wide'").get().low_stock_threshold,null,"clearing the field goes back to the default");

/* 5. The order that crosses the product's own line is the one that alerts. */
db.prepare("UPDATE products SET stock=12,low_stock_threshold=10 WHERE id='p-wide'").run();
const order=(qty)=>placeOrder({request:new Request("https://baynzo.test/api/public/store/merchant-store/orders",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({customer_name:"Test Customer",customer_phone:"01012345678",customer_address:"12 Test Street",governorate:"Cairo",district:"Nasr City",payment_method:"cod",items:[{product_id:"p-wide",quantity:qty}]})}),env,params:{slug:"merchant-store"}});
response=await order(2);
if(response.status!==201)console.error("ORDER FAILED",response.status,await response.clone().text());
assert.equal(response.status,201);
assert.equal(db.prepare("SELECT stock FROM products WHERE id='p-wide'").get().stock,10,"the sale is still allowed at the line");
let alerts=db.prepare("SELECT message FROM customer_notifications WHERE kind='low_stock' AND entity_id='p-wide'").all();
assert.equal(alerts.length,1,"stock 12 minus 2 reaches the line of 10, so the merchant hears about it");
assert.ok(alerts[0].message.includes("10"),"the alert names what is left: "+alerts[0].message);
response=await order(1);
assert.equal(response.status,201,"low stock never blocks a sale");
alerts=db.prepare("SELECT message FROM customer_notifications WHERE kind='low_stock' AND entity_id='p-wide'").all();
assert.equal(alerts.length,1,"a product already under its line does not alert again on every order");

console.log("Low-stock threshold: default, per-product line, options sum, plan gate, edit safety and the order-time alert all verified.");
