import {json,fail,body,clean,id,slugify,passwordRecord,requireAdmin,isAdminEmail} from "../_lib.js";
import {freeTierStatus} from "../_free-tier.js";
const plans=["free","starter","pro","business"];
/* A store's "last activity" is whichever happened later: the last order it took or
 * the last product the merchant added. The two timestamps are written by different
 * paths - the app stores epoch milliseconds, SQLite stores `YYYY-MM-DD HH:MM:SS` -
 * so they are compared as moments, never as strings, and the winner is handed back
 * in the shape it was stored so the console keeps formatting it like every other
 * date it shows. */
function momentMs(raw){
 if(raw===null||raw===undefined)return 0;
 const text=String(raw).trim();
 if(!text)return 0;
 if(/^\d+$/.test(text)){const n=Number(text);return text.length>=12?n:n*1000;}
 const iso=text.includes("T")?text:text.replace(" ","T");
 const parsed=Date.parse(/[zZ]|[+-]\d{2}:?\d{2}$/.test(iso)?iso:iso+"Z");
 return Number.isFinite(parsed)?parsed:0;
}
function withLastActivity(rows){
 return rows.map(store=>{
  const order=momentMs(store.last_order_at),product=momentMs(store.last_product_at);
  if(!order&&!product)return {...store,last_activity_at:null,last_activity_kind:null};
  const kind=order>=product?"order":"product";
  return {...store,last_activity_at:kind==="order"?store.last_order_at:store.last_product_at,last_activity_kind:kind};
 });
}
export async function onRequestGet({request,env}) {
 if(!await requireAdmin(request,env)) return fail("Administrator sign-in required",401);
 await env.DB.prepare("UPDATE stores SET subscription_ends_at=COALESCE(subscription_ends_at,subscription_paused_at)+(subscription_pause_until-subscription_paused_at),status='active',subscription_paused_at=NULL,subscription_pause_until=NULL WHERE subscription_pause_until IS NOT NULL AND subscription_pause_until<=?").bind(Date.now()).run();
 await env.DB.prepare("UPDATE stores SET status='suspended' WHERE status='active' AND subscription_ends_at IS NOT NULL AND subscription_ends_at+432000000<?").bind(Date.now()).run();
 const r=await env.DB.prepare("SELECT s.id store_id,s.name store_name,s.slug,s.phone,s.plan,s.status,s.created_at,s.subscription_started_at,s.subscription_ends_at,s.monthly_price_egp,s.subscription_cycle,s.subscription_amount_egp,s.subscription_paused_at,s.subscription_pause_until,s.telegram_chat_id,u.id owner_id,u.name owner_name,u.email owner_email,(SELECT COUNT(*) FROM products p WHERE p.store_id=s.id) products_count,(SELECT COUNT(*) FROM orders o WHERE o.store_id=s.id) orders_count,(SELECT COUNT(*) FROM support_tickets t WHERE t.store_id=s.id) support_tickets_count,(SELECT COUNT(*) FROM support_tickets t WHERE t.store_id=s.id AND t.status!='resolved') open_support_tickets_count,(SELECT t.subject FROM support_tickets t WHERE t.store_id=s.id ORDER BY t.updated_at DESC LIMIT 1) last_support_subject,(SELECT t.status FROM support_tickets t WHERE t.store_id=s.id ORDER BY t.updated_at DESC LIMIT 1) last_support_status,(SELECT t.updated_at FROM support_tickets t WHERE t.store_id=s.id ORDER BY t.updated_at DESC LIMIT 1) last_support_at,(SELECT MAX(o.created_at) FROM orders o WHERE o.store_id=s.id) last_order_at,(SELECT MAX(p.created_at) FROM products p WHERE p.store_id=s.id) last_product_at,u.is_active,b.reason ban_reason,b.expires_at ban_expires_at FROM stores s JOIN users u ON u.id=s.owner_id LEFT JOIN account_bans b ON b.user_id=u.id WHERE NOT EXISTS (SELECT 1 FROM customer_account_archive_state a WHERE a.user_id=u.id) ORDER BY s.created_at DESC").all();
 const stats=await env.DB.prepare("SELECT COUNT(*) total,SUM(CASE WHEN s.status='active' THEN 1 ELSE 0 END) active,SUM(CASE WHEN s.status='suspended' THEN 1 ELSE 0 END) suspended,(SELECT COUNT(*) FROM orders o JOIN stores os ON os.id=o.store_id JOIN users ou ON ou.id=os.owner_id WHERE NOT EXISTS (SELECT 1 FROM customer_account_archive_state ax WHERE ax.user_id=ou.id)) orders_count,(SELECT COUNT(*) FROM support_tickets t JOIN stores ts ON ts.id=t.store_id JOIN users tu ON tu.id=ts.owner_id WHERE NOT EXISTS (SELECT 1 FROM customer_account_archive_state ax WHERE ax.user_id=tu.id)) tickets_count,(SELECT COALESCE(SUM(amount_egp),0) FROM plan_payment_intents WHERE status='completed')+(SELECT COALESCE(SUM(amount_egp),0) FROM renewal_requests WHERE status='approved') revenue_egp,(SELECT COUNT(*) FROM renewal_requests WHERE status='pending')+(SELECT COUNT(*) FROM plan_payment_intents WHERE stage IN ('created','awaiting_review')) pending_payments FROM stores s JOIN users u ON u.id=s.owner_id WHERE NOT EXISTS (SELECT 1 FROM customer_account_archive_state a WHERE a.user_id=u.id)").first();
 let planRows;
 try{planRows=await env.DB.prepare("SELECT code,name,monthly_price,description,is_active,sort_order,products_limit,monthly_orders_limit,inventory_level,analytics_level,customization_level,priority_support,theme_count FROM plans ORDER BY sort_order ASC").all();}
 catch{planRows=await env.DB.prepare("SELECT code,name,monthly_price,description,is_active,sort_order,products_limit,monthly_orders_limit,inventory_level,analytics_level,customization_level,priority_support FROM plans ORDER BY sort_order ASC").all();planRows.results=(planRows.results||[]).map(p=>({...p,theme_count:({free:3,starter:5,pro:7,business:10}[p.code]||3)}));}
 // The console's free-tier card reads these two fields off this response. Without them the
 // card fell back to zero used and a cap of twenty, so it told the owner "20 seats left" on
 // a screen where eight stores were on the free plan. One counter, the same one the plans
 // endpoint and the registration gate use, so the number cannot disagree with itself.
 const free=await freeTierStatus(env);
 return json({stores:withLastActivity(r.results||[]),stats:{...(stats||{}),free_tier_used:free.count,free_tier_cap:free.cap,free_tier_remaining:free.remaining},plans:planRows.results||[]});
}
export async function onRequestPost({request,env}) {
 if(!await requireAdmin(request,env)) return fail("Administrator sign-in required",401);
 const d=await body(request); if(!d) return fail("Invalid request");
 const owner=clean(d.owner_name,80),email=clean(d.email,190).toLowerCase(),store=clean(d.store_name,80),password=String(d.password||""),plan=String(d.plan||"free");
 if(owner.length<2||store.length<2||! /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||password.length<10||!plans.includes(plan)) return fail("Check the owner name, email, store name, password (10+ characters) and plan.");
 if(await isAdminEmail(email,env))return fail("This email is reserved for platform administration",403);
 if(await env.DB.prepare("SELECT id FROM users WHERE email=?").bind(email).first()) return fail("Email already exists",409);
 const base=slugify(d.slug||store)||"store"; let slug=base, n=2;
 while(await env.DB.prepare("SELECT id FROM stores WHERE slug=?").bind(slug).first()){slug=base+"-"+n++;}
 const selectedPlan=await env.DB.prepare("SELECT monthly_price FROM plans WHERE code=? AND is_active=1").bind(plan).first();
 if(!selectedPlan&&plan!=="free")return fail("This plan is not currently available",400);
 const accountPrice=plan==="free"?99:Number(selectedPlan?.monthly_price??99);
 const uid=id(),sid=id(),record=await passwordRecord(password),now=Date.now();
 await env.DB.batch([
  env.DB.prepare("INSERT INTO users(id,name,email,password_hash) VALUES(?,?,?,?)").bind(uid,owner,email,record),
  env.DB.prepare("INSERT INTO stores(id,owner_id,name,slug,plan,subscription_started_at,subscription_ends_at,monthly_price_egp,subscription_amount_egp) VALUES(?,?,?,?,?,?,?,?,?)").bind(sid,uid,store,slug,plan,now,now+30*24*60*60*1000,accountPrice,accountPrice)
 ]);
 return json({ok:true,store:{id:sid,name:store,slug,plan}},201);
}
