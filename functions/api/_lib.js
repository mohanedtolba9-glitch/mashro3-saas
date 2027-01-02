import { emailConfigured, sendEmail, senderIdentity, SUPPORT_EMAIL } from "./_email.js";
import { capabilityDenial } from "./_plan-catalog.js";
export const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"}});
export const fail=(message,status=400,code="")=>json(code?{error:message,code}:{error:message},status);
/* One refusal for every plan-gated endpoint: 403, a stable `plan_feature_required`
 * code, and the capability, current plan and first plan that includes it. */
export function planRefused(store,featureId,message){
 const denial=capabilityDenial(store,featureId,message);
 if(denial)return json(denial.body,denial.status);
 return json({error:message||"This feature is not included in your plan.",code:"plan_feature_required",feature:featureId,required_plan:null,current_plan:store?.plan||null},403);
}
export const id=()=>crypto.randomUUID();
/* An unguessable reference for a link that has to work without a session.
   16 random bytes: 32 hex characters, far beyond guessing, and no pattern a
   customer could walk from one order to the next. */
export const token=()=>[...crypto.getRandomValues(new Uint8Array(16))].map(x=>x.toString(16).padStart(2,"0")).join("");
export async function body(request){try{return await request.json()}catch{return null}}
export const clean=(v,max=500)=>String(v??"").trim().slice(0,max);
export function classifySupportPriority(subject,message,category="general"){
 const text=(String(subject||"")+" "+String(message||"")).toLowerCase();
 const urgent=new RegExp("متجر متوقف|المتجر متوقف|الموقع متوقف|مش قادر ادخل|لا استطيع الدخول|لا يمكن تسجيل الدخول|حسابي مخترق|اختراق|خصم مرتين|اتخصم مرتين|دفع مرتين|outage|store down|site down|cannot log in|account compromised|charged twice|double charged","i");
 const high=new RegExp("مش شغال|لا يعمل|عطل|مشكلة دفع|فشل الدفع|مشاكل الدفع|payment failed|checkout failed|not working|broken|billing|invoice|technical|error|خطأ","i");
 if(urgent.test(text))return "urgent";
 if(high.test(text)||category==="billing"||category==="technical")return "high";
 return "normal";
}
export const slugify=s=>clean(s,80).toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,40);
async function digest(text){const b=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(String(text)));return [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,"0")).join("")}
// Cloudflare Workers Web Crypto currently caps PBKDF2 at 100,000 iterations.
// Store the work factor with each new hash so future upgrades remain backwards-compatible.
const PASSWORD_ITERATIONS=100000;
export async function hashPassword(password,salt,iterations=PASSWORD_ITERATIONS){
 const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(String(password)),"PBKDF2",false,["deriveBits"]);
 const bits=await crypto.subtle.deriveBits({name:"PBKDF2",salt:new TextEncoder().encode(String(salt)),iterations,hash:"SHA-256"},key,256);
 return [...new Uint8Array(bits)].map(x=>x.toString(16).padStart(2,"0")).join("");
}
export async function passwordRecord(password){
 const salt=id(),hash=await hashPassword(password,salt,PASSWORD_ITERATIONS);
 return `${salt}:${PASSWORD_ITERATIONS}:${hash}`;
}
export async function verifyPassword(password,record){
 const parts=String(record||"").split(":");
 if(parts.length===3){
  const [salt,rawIterations,hash]=parts,iterations=Number(rawIterations);
  if(!salt||!hash||!Number.isInteger(iterations)||iterations<10000||iterations>PASSWORD_ITERATIONS)return false;
  return (await hashPassword(password,salt,iterations))===hash;
 }
 // Older accounts used the previous 210,000-iteration format. Keep it readable
 // where the runtime accepts it; otherwise the owner must use account recovery.
 if(parts.length===2){
  const [salt,hash]=parts;if(!salt||!hash)return false;
  try{return (await hashPassword(password,salt,210000))===hash}catch{return false}
 }
 return false;
}
function cookie(request,name){const raw=request.headers.get("Cookie")||"";const part=raw.split(";").map(x=>x.trim()).find(x=>x.startsWith(name+"="));if(!part)return "";try{return decodeURIComponent(part.slice(name.length+1))}catch{return ""}}
export async function deviceHashForRequest(request){
 const supplied=clean(request.headers.get("X-KHOFASH-DEVICE"),160);
 const fallback=(request.headers.get("User-Agent")||"unknown")+"|"+(request.headers.get("CF-Connecting-IP")||"unknown");
 return digest("KHOFASH_DEVICE_V1:"+(supplied||fallback));
}
/* The device id the dashboard sends is a value the browser keeps and the visitor
   can change, so a ban recorded against it was one localStorage clear away from
   being lifted. Every request is therefore checked against both identities it
   has: the id the browser claims, and the address-and-agent pair it actually
   arrives on. A ban on either one closes the door, and the ban is still created
   and listed against the device row the admin saw. */
async function deviceHashesForRequest(request){
 const supplied=clean(request.headers.get("X-KHOFASH-DEVICE"),160);
 const fallback=(request.headers.get("User-Agent")||"unknown")+"|"+(request.headers.get("CF-Connecting-IP")||"unknown");
 const values=supplied&&supplied!==fallback?[supplied,fallback]:[fallback];
 return Promise.all(values.map(value=>digest("KHOFASH_DEVICE_V1:"+value)));
}
export async function activeDeviceBan(request,env){
 const hashes=await deviceHashesForRequest(request),now=Date.now();
 for(const hash of hashes){
  const row=await env.DB.prepare("SELECT reason,expires_at FROM device_bans WHERE device_hash=?").bind(hash).first();
  if(!row)continue;
  if(row.expires_at!==null&&row.expires_at!==undefined&&Number(row.expires_at)<=now){
   await env.DB.prepare("DELETE FROM device_bans WHERE device_hash=? AND expires_at<=?").bind(hash,now).run();
   continue;
  }
  return row;
 }
 return null;
}
export async function userFrom(request,env){
 const token=cookie(request,"mashro3_session");if(!token)return null;
 const tokenHash=await digest(token),now=Date.now();
 const row=await env.DB.prepare("SELECT u.id,u.name,u.email,u.is_active,b.expires_at ban_expires_at FROM sessions s JOIN users u ON u.id=s.user_id LEFT JOIN account_bans b ON b.user_id=u.id WHERE s.id_hash=? AND s.expires_at>?").bind(tokenHash,now).first();
 if(!row)return null;
 if(row.ban_expires_at!==null&&row.ban_expires_at!==undefined&&Number(row.ban_expires_at)>0&&Number(row.ban_expires_at)<=now){
  await env.DB.batch([
   env.DB.prepare("DELETE FROM account_bans WHERE user_id=? AND expires_at<=?").bind(row.id,now),
   env.DB.prepare("UPDATE users SET is_active=1 WHERE id=?").bind(row.id)
  ]);
  row.is_active=1;
 }else if(row.ban_expires_at!==null&&row.ban_expires_at!==undefined)return null;
 if(!row.is_active)return null;
 const device=await env.DB.prepare("SELECT sd.device_hash,b.device_hash banned_hash,b.expires_at ban_expires_at FROM session_devices sd LEFT JOIN device_bans b ON b.device_hash=sd.device_hash WHERE sd.session_hash=?").bind(tokenHash).first();
 if(device?.device_hash){
  if(device.banned_hash&&(device.ban_expires_at===null||Number(device.ban_expires_at)>now))return null;
  if(device.banned_hash)await env.DB.prepare("DELETE FROM device_bans WHERE device_hash=? AND expires_at<=?").bind(device.device_hash,now).run();
  await env.DB.prepare("UPDATE customer_devices SET last_seen_at=CURRENT_TIMESTAMP WHERE device_hash=?").bind(device.device_hash).run();
 }
 return row;
}
export async function createSession(userId,env,request){
 const token=crypto.randomUUID()+crypto.randomUUID(),tokenHash=await digest(token),expiry=Date.now()+30*24*60*60*1000;
 const deviceHash=await deviceHashForRequest(request),deviceLabel=clean(request.headers.get("User-Agent"),180)||"Browser device";
 await env.DB.batch([
  env.DB.prepare("INSERT INTO sessions(id_hash,user_id,expires_at) VALUES(?,?,?)").bind(tokenHash,userId,expiry),
  env.DB.prepare("INSERT INTO session_devices(session_hash,device_hash) VALUES(?,?)").bind(tokenHash,deviceHash),
  env.DB.prepare("INSERT INTO customer_devices(device_hash,user_id,device_label) VALUES(?,?,?) ON CONFLICT(device_hash) DO UPDATE SET user_id=excluded.user_id,device_label=excluded.device_label,last_seen_at=CURRENT_TIMESTAMP").bind(deviceHash,userId,deviceLabel)
 ]);
 const secure=new URL(request.url).protocol==="https:"?"; Secure":"";
 return `mashro3_session=${encodeURIComponent(token)}; Path=/; HttpOnly;${secure} SameSite=Lax; Max-Age=2592000`;
}
export function clearSession(request){const secure=new URL(request.url).protocol==="https:"?"; Secure":"";return `mashro3_session=; Path=/; HttpOnly;${secure} SameSite=Lax; Max-Age=0`}
export async function requireUser(request,env){return userFrom(request,env)}
async function resolveStorePause(env,store){
 if(!store)return null;
 const now=Date.now(),pauseUntil=Number(store.subscription_pause_until||0);
 if(pauseUntil){
  const pauseStart=Number(store.subscription_paused_at||now);
  if(now<pauseUntil)return null;
  const pausedDuration=Math.max(0,pauseUntil-pauseStart);
  const updated=await env.DB.prepare("UPDATE stores SET status='active',subscription_ends_at=COALESCE(subscription_ends_at,?)+?,subscription_paused_at=NULL,subscription_pause_until=NULL WHERE id=? AND subscription_pause_until=?").bind(now,pausedDuration,store.id,pauseUntil).run();
  if(Number(updated.meta?.changes||0)!==1)return null;
  store.status="active";store.subscription_ends_at=Number(store.subscription_ends_at||now)+pausedDuration;store.subscription_paused_at=null;store.subscription_pause_until=null;
 }
 const end=Number(store.subscription_ends_at||0);
 // The free plan is permanent: it has no end date and is never suspended for expiry.
 if(String(store.plan||"")!=="free"&&end&&now>end+5*24*60*60*1000){
  await env.DB.prepare("UPDATE stores SET status='suspended' WHERE id=? AND status='active'").bind(store.id).run();
  return null;
 }
 return store;
}
export async function getStore(env,userId){
 const store=await env.DB.prepare("SELECT * FROM stores WHERE owner_id=? AND (status='active' OR (status='suspended' AND subscription_pause_until IS NOT NULL))").bind(userId).first();
 return resolveStorePause(env,store);
}
export async function getPublicStore(env,slug){
 const store=await env.DB.prepare("SELECT * FROM stores WHERE slug=? AND (status='active' OR (status='suspended' AND subscription_pause_until IS NOT NULL))").bind(slug).first();
 return resolveStorePause(env,store);
}
export async function getPlan(env,code){
 try{return await env.DB.prepare("SELECT code,name,monthly_price,description,products_limit,monthly_orders_limit,inventory_level,analytics_level,customization_level,priority_support,theme_count FROM plans WHERE code=?").bind(code).first();}
 catch{const p=await env.DB.prepare("SELECT code,name,monthly_price,description,products_limit,monthly_orders_limit,inventory_level,analytics_level,customization_level,priority_support FROM plans WHERE code=?").bind(code).first();return p?{...p,theme_count:({free:3,starter:5,pro:7,business:10}[p.code]||3)}:null;}
}
/* Lifting a ban has to reopen the storefront, not only the sign-in.
 * A ban suspends the store (see the admin ban action), and both ways back - an admin
 * unban and an approved ban appeal - used to restore the user row and leave the store
 * suspended, so a merchant who was cleared came back to 403 on support, notifications,
 * campaigns and export. A store whose paid period already ran out stays suspended. */
export async function reinstateStoreAfterBan(env,userId){
 const store=await env.DB.prepare("SELECT id,subscription_ends_at FROM stores WHERE owner_id=?").bind(userId).first();
 if(!store)return null;
 const end=store.subscription_ends_at===null||store.subscription_ends_at===undefined?null:Number(store.subscription_ends_at);
 const expired=end!==null&&end+5*24*60*60*1000<Date.now();
 const status=expired?"suspended":"active";
 await env.DB.prepare("UPDATE stores SET status=?,subscription_paused_at=NULL,subscription_pause_until=NULL,suspension_reason=?,suspended_at=NULL,suspended_by='' WHERE id=?").bind(status,expired?"subscription_expired":"",store.id).run();
 return {store_id:store.id,store_status:status};
}
export function subscriptionState(store){
 if(String(store?.plan||"")==="free")return {state:"active",days_remaining:null,grace_days_remaining:0,permanent:true};
 /* A one-time tier has no monthly price and no end date: it never expires. */
 if(!Number(store?.subscription_ends_at||0)&&Number(store?.monthly_price_egp||0)===0&&String(store?.plan||"")!=="free")return {state:"active",days_remaining:null,grace_days_remaining:0,permanent:true,one_time:true};
 const end=Number(store?.subscription_ends_at||0),now=Date.now();
 if(!end)return {state:"active",days_remaining:30,grace_days_remaining:5};
 const graceEnd=end+5*24*60*60*1000;
 return {state:now<=end?"active":now<=graceEnd?"grace":"expired",days_remaining:Math.max(0,Math.ceil((end-now)/86400000)),grace_days_remaining:Math.max(0,Math.ceil((graceEnd-now)/86400000))};
}

function telegramBase64(bytes){return btoa(String.fromCharCode(...new Uint8Array(bytes)));}
function telegramBytes(value){return Uint8Array.from(atob(value),c=>c.charCodeAt(0));}
async function telegramEncryptionKey(env){
 const secret=String(env.TELEGRAM_WEBHOOK_SECRET||"");
 if(!secret)throw new Error("TELEGRAM_WEBHOOK_SECRET must be configured before saving a bot token.");
 const raw=await crypto.subtle.digest("SHA-256",new TextEncoder().encode("KHOFASH_TELEGRAM_TOKEN_V1:"+secret));
 return crypto.subtle.importKey("raw",raw,{name:"AES-GCM"},false,["encrypt","decrypt"]);
}
export async function getTelegramToken(env){
 if(env.TELEGRAM_BOT_TOKEN)return String(env.TELEGRAM_BOT_TOKEN);
 if(!env.DB||!env.TELEGRAM_WEBHOOK_SECRET)return "";
 const row=await env.DB.prepare("SELECT setting_value FROM platform_settings WHERE setting_key='telegram_bot_token_encrypted'").first();
 if(!row?.setting_value)return "";
 try{
  const parts=String(row.setting_value).split(":");
  if(parts.length!==3||parts[0]!=="v1")return "";
  const key=await telegramEncryptionKey(env);
  const plain=await crypto.subtle.decrypt({name:"AES-GCM",iv:telegramBytes(parts[1])},key,telegramBytes(parts[2]));
  return new TextDecoder().decode(plain);
 }catch(error){console.error("Telegram token decryption failed",error?.message||error);return "";}
}
export async function saveTelegramToken(env,token){
 if(!env.DB)throw new Error("Database unavailable.");
 const key=await telegramEncryptionKey(env),iv=crypto.getRandomValues(new Uint8Array(12));
 const encrypted=await crypto.subtle.encrypt({name:"AES-GCM",iv},key,new TextEncoder().encode(token));
 const value="v1:"+telegramBase64(iv)+":"+telegramBase64(encrypted);
 await env.DB.prepare("INSERT INTO platform_settings(setting_key,setting_value) VALUES('telegram_bot_token_encrypted',?) ON CONFLICT(setting_key) DO UPDATE SET setting_value=excluded.setting_value,updated_at=CURRENT_TIMESTAMP").bind(value).run();
}
export async function clearTelegramToken(env){
 if(env.TELEGRAM_BOT_TOKEN)return false;
 await env.DB.prepare("DELETE FROM platform_settings WHERE setting_key='telegram_bot_token_encrypted'").run();
 return true;
}

/* Email delivery lives in _email.js so the transport is configuration. These
   names stay for the callers that predate it. */
export function baynzoMailerReady(env){return emailConfigured(env)}
export async function sendBaynzoEmail(env,to,subject,textBody,htmlBody){
 return sendEmail(env,{to,subject,text:String(textBody||""),html:String(htmlBody||"")});
}
export { emailConfigured, sendEmail, senderIdentity, SUPPORT_EMAIL };
export async function telegram(env,text){const token=await getTelegramToken(env);if(!token||!env.TELEGRAM_CHAT_ID)return false;try{const r=await fetch("https://api.telegram.org/bot"+token+"/sendMessage",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({chat_id:env.TELEGRAM_CHAT_ID,text,disable_web_page_preview:true})});return r.ok}catch{return false}}
function adminCookie(request){return cookie(request,"mashro3_admin")}
export async function ensureAdminAccount(env){
 const current=await env.DB.prepare("SELECT id,email,password_hash FROM admin_accounts WHERE id='primary'").first();
 if(current)return current;
 if(!env.ADMIN_EMAIL||!env.ADMIN_PASSWORD)return null;
 // Bootstrap with an environment-backed credential marker. Avoid expensive PBKDF2
 // work during the first request on the Workers Free CPU budget.
 await env.DB.prepare("INSERT OR IGNORE INTO admin_accounts(id,email,password_hash) VALUES('primary',?,'env:bootstrap')").bind(String(env.ADMIN_EMAIL).trim().toLowerCase()).run();
 return await env.DB.prepare("SELECT id,email,password_hash FROM admin_accounts WHERE id='primary'").first();
}
export async function isAdminEmail(email,env){
 const account=await ensureAdminAccount(env);
 return !!account&&String(account.email).toLowerCase()===String(email||"").trim().toLowerCase();
}
export async function adminFrom(request,env){
 const token=adminCookie(request);if(!token)return null;
 const account=await env.DB.prepare("SELECT id,email FROM admin_accounts WHERE id='primary'").first();
 if(!account)return null;
 const tokenHash=await digest(token);
 const row=await env.DB.prepare("SELECT token_hash FROM admin_sessions WHERE token_hash=? AND expires_at>?").bind(tokenHash,Date.now()).first();
 if(row)await env.DB.prepare("UPDATE admin_devices SET last_seen_at=CURRENT_TIMESTAMP WHERE token_hash=?").bind(tokenHash).run();
 return row?{email:account.email}:null;
}
export async function supportAgentFrom(request,env){
 const token=cookie(request,"mashro3_support");if(!token)return null;
 const tokenHash=await digest(token);
 const row=await env.DB.prepare("SELECT a.id,a.name,a.email FROM support_agent_sessions s JOIN support_agents a ON a.id=s.agent_id WHERE s.token_hash=? AND s.expires_at>? AND a.is_active=1").bind(tokenHash,Date.now()).first();
 return row?{...row,role:"support"}:null;
}
export async function createSupportSession(agentId,env,request){
 const token=crypto.randomUUID()+crypto.randomUUID(),tokenHash=await digest(token),expiry=Date.now()+8*60*60*1000;
 await env.DB.prepare("INSERT INTO support_agent_sessions(token_hash,agent_id,expires_at) VALUES(?,?,?)").bind(tokenHash,agentId,expiry).run();
 const secure=new URL(request.url).protocol==="https:"?"; Secure":"";
 return `mashro3_support=${encodeURIComponent(token)}; Path=/; HttpOnly;${secure} SameSite=Strict; Max-Age=28800`;
}
export async function clearSupportSession(request,env){
 const token=cookie(request,"mashro3_support");if(token)await env.DB.prepare("DELETE FROM support_agent_sessions WHERE token_hash=?").bind(await digest(token)).run();
 const secure=new URL(request.url).protocol==="https:"?"; Secure":"";
 return `mashro3_support=; Path=/; HttpOnly;${secure} SameSite=Strict; Max-Age=0`;
}
export async function requireSupport(request,env){
 const admin=await adminFrom(request,env);if(admin)return {...admin,role:"admin"};
 return supportAgentFrom(request,env);
}
export async function notifyCustomer(env,userId,storeId,kind,title,message,entityId="") {
 try {
  const rule=kind==="support"?"automation_support_reply_notifications":
   (kind==="subscription"||kind==="plan_change"?"automation_renewal_notifications":
   (kind==="welcome"?"automation_welcome_notification":
   (kind==="order_status"||kind==="payment_status"?"automation_order_status_notifications":
   (kind==="low_stock"?"automation_low_stock_alerts":(kind==="activity"?"automation_customer_engagement":(kind==="referral"?"automation_referral_rewards":null))))));
  if(rule){const setting=await env.DB.prepare("SELECT setting_value FROM platform_settings WHERE setting_key=?").bind(rule).first();if(setting?.setting_value==="0")return;}
  const notificationId=id();
  await env.DB.prepare("INSERT INTO customer_notifications(id,user_id,store_id,kind,title,message,entity_id) VALUES(?,?,?,?,?,?,?)")
   .bind(notificationId,clean(userId,80),clean(storeId,80),clean(kind,40),clean(title,160),clean(message,1200),clean(entityId,100)).run();
  await env.DB.prepare("INSERT INTO automation_events(id,rule_key,entity_type,entity_id,status,details_json) VALUES(?,?,?,?, 'completed',?)")
   .bind(id(),rule||"customer_notification","store",clean(String(storeId)+":"+(entityId||notificationId),120),JSON.stringify({kind,title,store_id:storeId,entity_id:entityId,notification_id:notificationId}).slice(0,3000)).run().catch(()=>{});
 } catch(error) { console.error("Customer notification write failed",error?.message||error); }
}
export async function auditAdmin(env,actor,action,entityType="",entityId="",details={}) {
 try {
  await env.DB.prepare("INSERT INTO admin_audit_logs(id,actor_email,action,entity_type,entity_id,details_json) VALUES(?,?,?,?,?,?)")
   .bind(id(),clean(actor?.email||"platform-admin",190),clean(action,80),clean(entityType,60),clean(entityId,100),JSON.stringify(details||{}).slice(0,4000)).run();
 } catch(error) { console.error("Admin audit log write failed",error?.message||error); }
}
export async function requireAdmin(request,env){return adminFrom(request,env)}
export async function createAdminSession(env,request,device={},remember=false){const token=crypto.randomUUID()+crypto.randomUUID();const tokenHash=await digest(token);const ttl=remember?30*24*60*60:8*60*60,expiry=Date.now()+ttl*1000;const deviceId=crypto.randomUUID();await env.DB.batch([env.DB.prepare("INSERT INTO admin_sessions(token_hash,expires_at) VALUES(?,?)").bind(tokenHash,expiry),env.DB.prepare("INSERT INTO admin_devices(device_id,token_hash,device_name,platform,expires_at) VALUES(?,?,?,?,?)").bind(deviceId,tokenHash,clean(device.name,100)||"Unknown device",clean(device.platform,20)||"unknown",expiry)]);const secure=new URL(request.url).protocol==="https:"?"; Secure":"";return `mashro3_admin=${encodeURIComponent(token)}; Path=/; HttpOnly;${secure} SameSite=Strict; Max-Age=${ttl}`}
export async function clearAdminSession(request,env){const token=adminCookie(request);if(token){const tokenHash=await digest(token);await env.DB.batch([env.DB.prepare("DELETE FROM admin_sessions WHERE token_hash=?").bind(tokenHash),env.DB.prepare("DELETE FROM admin_devices WHERE token_hash=?").bind(tokenHash)]);}const secure=new URL(request.url).protocol==="https:"?"; Secure":"";return `mashro3_admin=; Path=/; HttpOnly;${secure} SameSite=Strict; Max-Age=0`}
export async function checkAdminPassword(email,password,env){
 const account=await ensureAdminAccount(env);
 if(!account||String(account.email).toLowerCase()!==String(email||"").trim().toLowerCase())return false;
 if(account.password_hash==="env:bootstrap"){
  return !!env.ADMIN_EMAIL&&!!env.ADMIN_PASSWORD&&
   String(email||"").trim().toLowerCase()===String(env.ADMIN_EMAIL).trim().toLowerCase()&&
   String(password||"")===String(env.ADMIN_PASSWORD);
 }
 return verifyPassword(String(password||""),account.password_hash);
}
export async function recordAdminAttempt(request,env,success=false){const ip=request.headers.get("CF-Connecting-IP")||"unknown";const ipHash=await digest(ip);const now=Date.now();if(success==="check"){const current=await env.DB.prepare("SELECT blocked_until FROM admin_login_attempts WHERE ip_hash=?").bind(ipHash).first();return {allowed:!(current?.blocked_until>now)}}if(success===true){await env.DB.prepare("DELETE FROM admin_login_attempts WHERE ip_hash=?").bind(ipHash).run();return {allowed:true}}const row=await env.DB.prepare("SELECT attempts,window_started_at,blocked_until FROM admin_login_attempts WHERE ip_hash=?").bind(ipHash).first();if(row?.blocked_until>now)return {allowed:false};if(!row||now-Number(row.window_started_at)>15*60*1000){await env.DB.prepare("INSERT INTO admin_login_attempts(ip_hash,attempts,window_started_at,blocked_until) VALUES(?,1,?,0) ON CONFLICT(ip_hash) DO UPDATE SET attempts=1,window_started_at=excluded.window_started_at,blocked_until=0").bind(ipHash,now).run();return {allowed:true}}const attempts=Number(row.attempts||0)+1;const blocked=attempts>=5?now+15*60*1000:0;await env.DB.prepare("UPDATE admin_login_attempts SET attempts=?,blocked_until=? WHERE ip_hash=?").bind(attempts,blocked,ipHash).run();return {allowed:!blocked}}

/* A store link has to come from what the merchant typed. An Arabic name used to
   slugify to nothing and every such store landed on my-store-2, my-store-3 ... */
const AR_TO_LATIN={ا:"a",أ:"a",إ:"a",آ:"a",ب:"b",ت:"t",ث:"th",ج:"j",ح:"h",خ:"kh",د:"d",ذ:"dh",ر:"r",ز:"z",س:"s",ش:"sh",ص:"s",ض:"d",ط:"t",ظ:"z",ع:"a",غ:"gh",ف:"f",ق:"q",ك:"k",ل:"l",م:"m",ن:"n",ه:"h",و:"w",ي:"y",ى:"a",ة:"a",ء:"",ئ:"y",ؤ:"w","٠":"0","١":"1","٢":"2","٣":"3","٤":"4","٥":"5","٦":"6","٧":"7","٨":"8","٩":"9"};
export function transliterateSlug(value){
 return String(value||"").split("").map(c=>Object.prototype.hasOwnProperty.call(AR_TO_LATIN,c)?AR_TO_LATIN[c]:c).join("")
  .toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,"").slice(0,60);
}
