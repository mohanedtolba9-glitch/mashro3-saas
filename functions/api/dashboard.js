import {json,fail,userFrom,getStore,getPlan,subscriptionState} from "./_lib.js";
export async function onRequestGet({request,env}){
 const u=await userFrom(request,env);if(!u)return fail("Please sign in",401);
 const store=await getStore(env,u.id);
 if(!store){
  const suspended=await env.DB.prepare("SELECT * FROM stores WHERE owner_id=? AND status='suspended' ORDER BY created_at DESC LIMIT 1").bind(u.id).first();
  if(suspended)return json({renewal_required:true,store:suspended,plan:null,subscription:{state:"expired",days_remaining:0,grace_days_remaining:0},products:[],orders:[],analytics:{daily:[],top_products:[]},low_stock:[]});
  return fail("لم يتم العثور على المتجر",404);
 }
 const plan=await getPlan(env,store.plan);
 const advancedAnalytics=plan?.analytics_level==="advanced";
 const advancedInventory=plan?.inventory_level==="advanced";
 const [p,o,daily,top,low]=await Promise.all([
  env.DB.prepare("SELECT * FROM products WHERE store_id=? AND active=1 ORDER BY created_at DESC").bind(store.id).all(),
  env.DB.prepare("SELECT o.*,(SELECT group_concat(product_name || ' × ' || quantity, ' | ') FROM order_items WHERE order_id=o.id) AS items_summary FROM orders o WHERE store_id=? ORDER BY created_at DESC LIMIT 100").bind(store.id).all(),
  advancedAnalytics?env.DB.prepare("SELECT date(created_at) day,COUNT(*) orders,SUM(total) revenue FROM orders WHERE store_id=? AND created_at>=datetime('now','-6 days') GROUP BY date(created_at) ORDER BY day ASC").bind(store.id).all():Promise.resolve({results:[]}),
  advancedAnalytics?env.DB.prepare("SELECT oi.product_name, SUM(oi.quantity) quantity, SUM(oi.quantity*oi.unit_price) revenue FROM order_items oi JOIN orders o ON o.id=oi.order_id WHERE o.store_id=? AND o.created_at>=datetime('now','-30 days') GROUP BY oi.product_id,oi.product_name ORDER BY quantity DESC LIMIT 5").bind(store.id).all():Promise.resolve({results:[]}),
  advancedInventory?env.DB.prepare("SELECT id,name,stock FROM products WHERE store_id=? AND active=1 AND stock<=5 ORDER BY stock ASC,name ASC LIMIT 10").bind(store.id).all():Promise.resolve({results:[]})
 ]);
 return json({store,plan,subscription:subscriptionState(store),products:p.results||[],orders:o.results||[],analytics:{daily:daily.results||[],top_products:top.results||[]},low_stock:low.results||[]});
}