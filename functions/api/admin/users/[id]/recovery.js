import {json,fail,requireAdmin} from "../../../_lib.js";
async function hash(v){const b=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(String(v)));return [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,"0")).join("")}
export async function onRequestPost({request,env,params}){
 if(!await requireAdmin(request,env))return fail("Administrator sign-in required",401);
 const user=await env.DB.prepare("SELECT u.id,u.name,u.email,s.name store_name FROM users u JOIN stores s ON s.owner_id=u.id WHERE u.id=?").bind(params.id).first();
 if(!user)return fail("Store owner account not found",404);
 const now=Date.now(),code=String(crypto.getRandomValues(new Uint32Array(1))[0]%100000000).padStart(8,"0");
 await env.DB.prepare("INSERT INTO owner_recovery_codes(user_id,code_hash,expires_at,attempts,created_at) VALUES(?,?,?,0,?) ON CONFLICT(user_id) DO UPDATE SET code_hash=excluded.code_hash,expires_at=excluded.expires_at,attempts=0,created_at=excluded.created_at").bind(user.id,await hash(code),now+15*60*1000,now).run();
 return json({ok:true,code,expires_in_minutes:15,owner_name:user.name,email:user.email,store_name:user.store_name,message:"Share this one-time code privately with the verified store owner. It expires in 15 minutes."});
}
