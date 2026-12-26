import {json,fail,planRefused,userFrom} from "./_lib.js";
import {storeAllows} from "./_plan-catalog.js";
export async function onRequestGet({request,env}){
 const user=await userFrom(request,env);if(!user)return fail("Please sign in",401);
 const store=await env.DB.prepare("SELECT id,plan,legacy_access FROM stores WHERE owner_id=? ORDER BY created_at DESC LIMIT 1").bind(user.id).first();
 if(!store)return fail("Store not found",404);
 if(!storeAllows(store,"referrals"))return planRefused(store,"referrals","برنامج الإحالة متاح في الباقة المدفوعة (بداية أو أعلى).");
 let code=await env.DB.prepare("SELECT id,code,reward_points,is_active FROM referral_codes WHERE store_id=? ORDER BY created_at ASC LIMIT 1").bind(store.id).first();
 if(!code){
  const value="KHO"+store.id.replace(/-/g,"").slice(0,8).toUpperCase();
  await env.DB.prepare("INSERT OR IGNORE INTO referral_codes(id,store_id,code,reward_points) VALUES(?,?,?,100)").bind(crypto.randomUUID(),store.id,value).run();
  code=await env.DB.prepare("SELECT id,code,reward_points,is_active FROM referral_codes WHERE store_id=? ORDER BY created_at ASC LIMIT 1").bind(store.id).first();
 }
 const [balance,referrals,ledger]=await Promise.all([
  env.DB.prepare("SELECT COALESCE(SUM(points),0) points FROM loyalty_ledger WHERE store_id=?").bind(store.id).first(),
  env.DB.prepare("SELECT e.id,e.referred_email,e.status,e.created_at,s.name store_name FROM referral_events e LEFT JOIN stores s ON s.id=e.referred_store_id WHERE e.referral_code_id=? ORDER BY e.created_at DESC LIMIT 50").bind(code.id).all(),
  env.DB.prepare("SELECT id,points,reason,created_at FROM loyalty_ledger WHERE store_id=? ORDER BY created_at DESC LIMIT 50").bind(store.id).all()
 ]);
 return json({code:code?.code||"",reward_points:Number(code?.reward_points||0),points_balance:Number(balance?.points||0),referrals:referrals.results||[],ledger:ledger.results||[]});
}
