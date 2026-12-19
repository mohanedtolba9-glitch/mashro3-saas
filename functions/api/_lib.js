export const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"}});
export const fail=(message,status=400)=>json({error:message},status);
export const id=()=>crypto.randomUUID();
export async function body(request){try{return await request.json()}catch{return null}}
export const clean=(v,max=500)=>String(v??"").trim().slice(0,max);
export const slugify=s=>clean(s,80).toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,40);
async function digest(text){const b=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(text));return [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,"0")).join("")}
export async function hashPassword(password,salt){const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(password),"PBKDF2",false,["deriveBits"]);const bits=await crypto.subtle.deriveBits({name:"PBKDF2",salt:new TextEncoder().encode(salt),iterations:210000,hash:"SHA-256"},key,256);return [...new Uint8Array(bits)].map(x=>x.toString(16).padStart(2,"0")).join("")}
export async function passwordRecord(password){const salt=id();return `${salt}:${await hashPassword(password,salt)}`}
export async function verifyPassword(password,record){const [salt,hash]=String(record).split(":");if(!salt||!hash)return false;return (await hashPassword(password,salt))===hash}
function cookie(request,name){const raw=request.headers.get("Cookie")||"";const part=raw.split(";").map(x=>x.trim()).find(x=>x.startsWith(name+"="));return part?decodeURIComponent(part.slice(name.length+1)):""}
export async function userFrom(request,env){const token=cookie(request,"mashro3_session");if(!token)return null;const tokenHash=await digest(token);const row=await env.DB.prepare("SELECT u.id,u.name,u.email,u.is_active FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.id_hash=? AND s.expires_at>?").bind(tokenHash,Date.now()).first();return row && row.is_active ? row : null}
export async function createSession(userId,env,request){const token=crypto.randomUUID()+crypto.randomUUID();const tokenHash=await digest(token);const expiry=Date.now()+30*24*60*60*1000;await env.DB.prepare("INSERT INTO sessions(id_hash,user_id,expires_at) VALUES(?,?,?)").bind(tokenHash,userId,expiry).run();const secure=new URL(request.url).protocol==="https:"?"; Secure":"";return `mashro3_session=${encodeURIComponent(token)}; Path=/; HttpOnly;${secure} SameSite=Lax; Max-Age=2592000`}
export function clearSession(request){const secure=new URL(request.url).protocol==="https:"?"; Secure":"";return `mashro3_session=; Path=/; HttpOnly;${secure} SameSite=Lax; Max-Age=0`}
export async function requireUser(request,env){const user=await userFrom(request,env);return user}
export async function getStore(env,userId){return env.DB.prepare("SELECT * FROM stores WHERE owner_id=? AND status='active'").bind(userId).first()}
export async function telegram(env,text){if(!env.TELEGRAM_BOT_TOKEN||!env.TELEGRAM_CHAT_ID)return;try{await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({chat_id:env.TELEGRAM_CHAT_ID,text,disable_web_page_preview:true})})}catch{}}

export const isAdmin=(user,env)=>!!user && !!env.ADMIN_EMAIL && user.email.toLowerCase()===String(env.ADMIN_EMAIL).toLowerCase();
