import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { onRequestGet, onRequestPatch, MIN_MONTHLY_ORDERS_LIMIT } from "../functions/api/admin/plans.js";

const db=new DatabaseSync(":memory:");
db.exec(`
CREATE TABLE admin_accounts(id TEXT PRIMARY KEY,email TEXT);
CREATE TABLE admin_sessions(token_hash TEXT PRIMARY KEY,expires_at INTEGER);
CREATE TABLE admin_devices(token_hash TEXT PRIMARY KEY,last_seen_at TEXT);
CREATE TABLE platform_settings(setting_key TEXT PRIMARY KEY,setting_value TEXT,updated_at TEXT);
CREATE TABLE plans(
 code TEXT PRIMARY KEY,name TEXT,monthly_price INTEGER,description TEXT,is_active INTEGER DEFAULT 1,sort_order INTEGER DEFAULT 0,
 products_limit INTEGER,monthly_orders_limit INTEGER,inventory_level TEXT,analytics_level TEXT,customization_level TEXT,
 priority_support INTEGER DEFAULT 0,theme_count INTEGER DEFAULT 3,updated_at TEXT,one_time_price INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE stores(id TEXT PRIMARY KEY,plan TEXT);
CREATE TABLE orders(id TEXT PRIMARY KEY,store_id TEXT,created_at TEXT DEFAULT CURRENT_TIMESTAMP,track_token TEXT NOT NULL DEFAULT '',updated_at TEXT,customer_phone_confirmed INTEGER NOT NULL DEFAULT 0);
INSERT INTO admin_accounts(id,email) VALUES('primary','admin@example.test');
INSERT INTO plans(code,name,monthly_price,description,is_active,sort_order,products_limit,monthly_orders_limit,inventory_level,analytics_level,customization_level,priority_support,theme_count,one_time_price)
 VALUES('free','Free trial',0,'30 day trial',1,1,10,30,'basic','basic','limited',0,3,0),
       ('starter','Starter',299,'Starter plan',1,2,50,200,'basic','basic','enhanced',0,5,1490),
       ('pro','Pro',599,'Pro plan',1,3,200,1000,'advanced','advanced','full',1,7,2990),
       ('business','Business',999,'Business plan',1,4,-1,-1,'advanced','advanced','full',2,10,5990);
INSERT INTO stores(id,plan) VALUES('store-free-1','free'),('store-free-2','free'),('store-pro-1','pro');
INSERT INTO orders(id,store_id,created_at) VALUES('o1','store-free-1',datetime('now')),('o2','store-free-1',datetime('now')),('o3','store-free-2',datetime('now'));
INSERT INTO orders(id,store_id,created_at) VALUES('o-old','store-free-1',datetime('now','start of month','-1 day'));
INSERT INTO orders(id,store_id,created_at) VALUES('o-pro','store-pro-1',datetime('now'));
`);
class Statement{
 constructor(sql){this.sql=sql;this.args=[]}
 bind(...args){this.args=args;return this}
 first(){return db.prepare(this.sql).get(...this.args)||null}
 all(){return {results:db.prepare(this.sql).all(...this.args)}}
 run(){const result=db.prepare(this.sql).run(...this.args);return {meta:{changes:Number(result.changes)}}}
}
const DB={prepare(sql){return new Statement(sql)},batch(items){return items.map(item=>item.run())}};
const env={DB};
const token="admin-session-token";
const hash=async value=>[...new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value)))].map(x=>x.toString(16).padStart(2,"0")).join("");
db.prepare("INSERT INTO admin_sessions(token_hash,expires_at) VALUES(?,?)").run(await hash(token),Date.now()+3600000);
db.prepare("INSERT INTO admin_devices(token_hash) VALUES(?)").run(await hash(token));
const request=(body)=>new Request("https://baynzo.test/api/admin/plans",{method:body?"PATCH":"GET",headers:{Cookie:"mashro3_admin="+token,"Content-Type":"application/json"},body:body?JSON.stringify(body):undefined});
const planRow=code=>db.prepare("SELECT * FROM plans WHERE code=?").get(code);
const currentPlans=()=>["free","starter","pro","business"].map(code=>planRow(code));
const payload=(changes={})=>({
 plans:currentPlans().map(p=>({code:p.code,name:p.name,monthly_price:p.monthly_price,description:p.description,is_active:p.is_active===1,...(changes[p.code]||{})})),
 discounts:{discount_monthly_percent:0,discount_yearly_percent:30}
});

// The admin console needs the live impact of each plan before it can show a confirmation.
const listed=await (await onRequestGet({request:request(),env})).json();
const usage=Object.fromEntries((listed.usage||[]).map(u=>[u.code,u]));
assert.equal(usage.free.stores,2,"usage must count every store on the plan");
assert.equal(usage.free.orders_this_month,3,"usage must count this month's orders only, for stores on the plan");
assert.equal(usage.pro.orders_this_month,1);
assert.equal(usage.starter.stores,0);
assert.equal(usage.business.orders_this_month,0);

// A limit of 1 used to be accepted and stopped order intake for every store on the plan.
const killSwitch=await onRequestPatch({request:request(payload({free:{monthly_orders_limit:1}})),env});
assert.equal(killSwitch.status,400,"a monthly order limit of 1 must be rejected");
assert.match((await killSwitch.json()).error,new RegExp(String(MIN_MONTHLY_ORDERS_LIMIT)),"the rejection must name the floor");
assert.equal(planRow("free").monthly_orders_limit,30,"a rejected edit must not change the plan");
const belowFloor=await onRequestPatch({request:request(payload({free:{monthly_orders_limit:MIN_MONTHLY_ORDERS_LIMIT-1}})),env});
assert.equal(belowFloor.status,400,"any limit below the floor must be rejected");
assert.equal(planRow("free").monthly_orders_limit,30);

// Lowering a live limit needs the impact counts confirmed first.
const unconfirmed=await onRequestPatch({request:request(payload({free:{monthly_orders_limit:10}})),env});
assert.equal(unconfirmed.status,409,"lowering a limit must ask for confirmation");
const impact=(await unconfirmed.json()).impact.find(x=>x.code==="free");
assert.deepEqual(impact,{code:"free",from:30,to:10,stores:2,orders_this_month:3},"the confirmation must show stores on the plan and orders taken this month");
assert.equal(planRow("free").monthly_orders_limit,30,"an unconfirmed lowering must not be saved");

const confirmed=await onRequestPatch({request:request({...payload({free:{monthly_orders_limit:10}}),confirm_impact:true}),env});
assert.equal(confirmed.status,200,"a confirmed lowering must save");
assert.equal(planRow("free").monthly_orders_limit,10);
assert.ok((await confirmed.json()).usage,"the save response must return the refreshed impact");

// The old console payload sends no limits at all, and raising a limit needs no confirmation.
const unchanged=await onRequestPatch({request:request(payload()),env});
assert.equal(unchanged.status,200,"a save that does not touch the order limit must not ask for confirmation");
const raised=await onRequestPatch({request:request(payload({free:{monthly_orders_limit:50}})),env});
assert.equal(raised.status,200,"raising a limit must not ask for confirmation");
assert.equal(planRow("free").monthly_orders_limit,50);
console.log("Plan limits enforce a floor and a confirmed impact preview before a live limit is lowered.");
