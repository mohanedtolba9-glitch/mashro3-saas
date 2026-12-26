/* Removing a product is a soft delete, so it needs a way back.
 *
 * DELETE /api/products/:id only set active=0 and stock=0, and PUT never set active=1, so a
 * merchant who removed a product could never bring it back: the row stayed hidden with no
 * route to undelete it. This test covers the restore path and checks that an ordinary edit
 * does not quietly resurrect a removed product.
 */
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { onRequestPut, onRequestDelete } from "../functions/api/products/[id].js";

const db = new DatabaseSync(":memory:");
db.exec(`
CREATE TABLE users(id TEXT PRIMARY KEY,name TEXT,email TEXT,is_active INTEGER DEFAULT 1);
CREATE TABLE sessions(id_hash TEXT PRIMARY KEY,user_id TEXT,expires_at INTEGER);
CREATE TABLE account_bans(user_id TEXT PRIMARY KEY,reason TEXT,expires_at INTEGER);
CREATE TABLE session_devices(session_hash TEXT PRIMARY KEY,device_hash TEXT);
CREATE TABLE device_bans(device_hash TEXT PRIMARY KEY,reason TEXT,expires_at INTEGER);
CREATE TABLE customer_devices(device_hash TEXT PRIMARY KEY,user_id TEXT,device_label TEXT,last_seen_at TEXT);
CREATE TABLE stores(id TEXT PRIMARY KEY,owner_id TEXT,name TEXT,slug TEXT,status TEXT,plan TEXT,subscription_ends_at INTEGER,subscription_paused_at INTEGER,subscription_pause_until INTEGER,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE products(id TEXT PRIMARY KEY,store_id TEXT,name TEXT,description TEXT DEFAULT '',price INTEGER DEFAULT 0,stock INTEGER DEFAULT 0,image_url TEXT DEFAULT '',active INTEGER DEFAULT 1,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE product_options(id TEXT PRIMARY KEY,product_id TEXT,store_id TEXT,name TEXT,position INTEGER);
CREATE TABLE product_option_values(id TEXT PRIMARY KEY,option_id TEXT,product_id TEXT,store_id TEXT,value TEXT,position INTEGER);
CREATE TABLE product_variants(id TEXT PRIMARY KEY,product_id TEXT,store_id TEXT,combination TEXT,label TEXT,stock INTEGER,price_delta INTEGER,active INTEGER,updated_at TEXT);

INSERT INTO users(id,name,email,is_active) VALUES('owner-1','Merchant','merchant@example.test',1);
INSERT INTO sessions(id_hash,user_id,expires_at) VALUES('session-hash','owner-1',9999999999999);
INSERT INTO stores(id,owner_id,name,slug,status,plan,subscription_ends_at) VALUES('store-1','owner-1','Store','store-1','active','pro',9999999999999);
INSERT INTO stores(id,owner_id,name,slug,status,plan,subscription_ends_at) VALUES('store-2','owner-2','Other','store-2','active','pro',9999999999999);
INSERT INTO products(id,store_id,name,price,stock,active) VALUES('product-1','store-1','Retired product',120,0,0);
INSERT INTO products(id,store_id,name,price,stock,active) VALUES('product-2','store-1','Live product',90,5,1);
INSERT INTO products(id,store_id,name,price,stock,active) VALUES('product-3','store-2','Someone else',50,5,0);
`);
class Statement {
 constructor(sql){this.sql=sql;this.args=[]}
 bind(...args){this.args=args;return this}
 first(){return db.prepare(this.sql).get(...this.args)||null}
 all(){return {results:db.prepare(this.sql).all(...this.args)}}
 async run(){const result=db.prepare(this.sql).run(...this.args);return {meta:{changes:Number(result.changes)}}}
}
const DB={prepare(sql){return new Statement(sql)},async batch(items){const results=[];for(const item of items)results.push(await item.run());return results}};
const env={DB};
const token="owner-session-token";
const hash=async value=>[...new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value)))].map(x=>x.toString(16).padStart(2,"0")).join("");
db.prepare("INSERT INTO sessions(id_hash,user_id,expires_at) VALUES(?,?,?)").run(await hash(token),"owner-1",Date.now()+3600000);
const call=(handler,id,body)=>handler({request:new Request("https://baynzo.test/api/products/"+id,{method:"PUT",headers:{Cookie:"mashro3_session="+token,"Content-Type":"application/json"},body:JSON.stringify(body)}),env,params:{id}});
const product=id=>db.prepare("SELECT * FROM products WHERE id=?").get(id);

/* Remove is a soft delete. */
assert.equal((await onRequestDelete({request:new Request("https://baynzo.test/api/products/product-2",{method:"DELETE",headers:{Cookie:"mashro3_session="+token}}),env,params:{id:"product-2"}})).status,200);
assert.equal(product("product-2").active,0,"removing a product must hide it");
assert.equal(product("product-2").stock,0,"removing a product must release its stock");

/* Restore brings it back with its name and price, without touching the stock. */
const restored=await call(onRequestPut,"product-2",{restore:true});
assert.equal(restored.status,200,"restoring a removed product must succeed");
assert.equal(product("product-2").active,1,"restoring must make the product available again");
assert.equal(product("product-2").name,"Live product","restoring must keep the product name");
assert.equal(product("product-2").price,90,"restoring must keep the product price");
assert.equal(product("product-2").stock,0,"restoring must leave the stock for the merchant to set");

/* Restoring twice, or a product that is already available, fails cleanly. */
const twice=await call(onRequestPut,"product-2",{restore:true});
assert.equal(twice.status,404,"restoring a product that is already available must fail cleanly");
assert.equal(product("product-2").active,1);

/* An ordinary edit does not resurrect a removed product. */
const edited=await call(onRequestPut,"product-1",{name:"Retired product",description:"",price:150,stock:3,image_url:""});
assert.equal(edited.status,200);
assert.equal(product("product-1").active,0,"editing a removed product must not bring it back to the storefront");
assert.equal(product("product-1").price,150);

/* Another merchant's product cannot be restored. */
const foreign=await call(onRequestPut,"product-3",{restore:true});
assert.equal(foreign.status,404,"a merchant must not restore a product that is not in their store");
assert.equal(product("product-3").active,0);

console.log("A removed product can be restored with its name and price; restoring twice fails cleanly; an edit never resurrects it; another store's product stays untouched.");
