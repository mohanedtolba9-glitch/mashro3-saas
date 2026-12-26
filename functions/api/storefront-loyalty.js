import {json,fail,userFrom,getStore,planRefused} from "./_lib.js";
import {storeAllows} from "./_plan-catalog.js";
export async function onRequestGet({request,env}){
 const user=await userFrom(request,env);if(!user)return fail("Please sign in",401);
 const store=await getStore(env,user.id);if(!store)return fail("Store subscription is inactive",403);
 if(!storeAllows(store,"loyalty"))return planRefused(store,"loyalty","برنامج نقاط الولاء متاح في الباقة المدفوعة (بداية أو أعلى).");
 const [summary,accounts,ledger]=await Promise.all([
  env.DB.prepare("SELECT COUNT(*) customers,COALESCE(SUM(points_balance),0) points FROM storefront_loyalty_accounts WHERE store_id=?").bind(store.id).first(),
  env.DB.prepare("SELECT id,customer_name,points_balance,updated_at FROM storefront_loyalty_accounts WHERE store_id=? ORDER BY points_balance DESC,updated_at DESC LIMIT 100").bind(store.id).all(),
  env.DB.prepare("SELECT l.points_delta,l.reason,l.order_id,l.created_at,a.customer_name FROM storefront_loyalty_ledger l JOIN storefront_loyalty_accounts a ON a.id=l.account_id WHERE l.store_id=? ORDER BY l.created_at DESC LIMIT 30").bind(store.id).all()
 ]);
 return json({summary:summary||{customers:0,points:0},customers:accounts.results||[],ledger:ledger.results||[]});
}
