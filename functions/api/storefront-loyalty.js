import {json,fail,userFrom,getStore,body,clean,id} from "./_lib.js";
export async function onRequestGet({request,env}){
 const user=await userFrom(request,env);if(!user)return fail("Please sign in",401);
 const store=await getStore(env,user.id);if(!store)return fail("Store subscription is inactive",403);
 const [summary,accounts,ledger]=await Promise.all([
  env.DB.prepare("SELECT COUNT(*) customers,COALESCE(SUM(points_balance),0) points FROM storefront_loyalty_accounts WHERE store_id=?").bind(store.id).first(),
  env.DB.prepare("SELECT id,customer_name,points_balance,updated_at FROM storefront_loyalty_accounts WHERE store_id=? ORDER BY points_balance DESC,updated_at DESC LIMIT 100").bind(store.id).all(),
  env.DB.prepare("SELECT l.points_delta,l.reason,l.order_id,l.created_at,a.customer_name FROM storefront_loyalty_ledger l JOIN storefront_loyalty_accounts a ON a.id=l.account_id WHERE l.store_id=? ORDER BY l.created_at DESC LIMIT 30").bind(store.id).all()
 ]);
 return json({summary:summary||{customers:0,points:0},customers:accounts.results||[],ledger:ledger.results||[]});
}

export async function onRequestPost({request,env}){
 const user=await userFrom(request,env);if(!user)return fail("Please sign in",401);
 const store=await getStore(env,user.id);if(!store)return fail("Store subscription is inactive",403);
 const d=await body(request);if(!d)return fail("Invalid redemption request");
 const accountId=clean(d.account_id,80),points=Math.floor(Number(d.points)),reason=clean(d.reason,120)||"customer_reward_redemption";
 if(!accountId||!Number.isSafeInteger(points)||points<1||points>1000000)return fail("عدد النقاط غير صحيح");
 const account=await env.DB.prepare("SELECT id,points_balance FROM storefront_loyalty_accounts WHERE id=? AND store_id=?").bind(accountId,store.id).first();
 if(!account)return fail("حساب الولاء غير موجود",404);
 const changed=await env.DB.prepare("UPDATE storefront_loyalty_accounts SET points_balance=points_balance-?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND store_id=? AND points_balance>=?").bind(points,accountId,store.id,points).run();
 if(Number(changed.meta?.changes||0)!==1)return fail("رصيد النقاط غير كافٍ",409);
 try{
  await env.DB.prepare("INSERT INTO storefront_loyalty_ledger(id,account_id,store_id,points_delta,reason) VALUES(?,?,?,?,?)").bind(id(),accountId,store.id,-points,reason).run();
 }catch(e){
  await env.DB.prepare("UPDATE storefront_loyalty_accounts SET points_balance=points_balance+?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND store_id=?").bind(points,accountId,store.id).run().catch(()=>{});
  return fail("تعذر تسجيل استبدال النقاط",500);
 }
 return json({ok:true,redeemed:points,remaining:Number(account.points_balance)-points});
}
