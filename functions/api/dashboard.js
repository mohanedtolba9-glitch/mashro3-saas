import {json,fail,userFrom,getStore,getPlan,subscriptionState,notifyCustomer} from "./_lib.js";
export async function onRequestGet({request,env}){
 const u=await userFrom(request,env);if(!u)return fail("Please sign in",401);
 const store=await getStore(env,u.id);
 if(!store){
  const suspended=await env.DB.prepare("SELECT * FROM stores WHERE owner_id=? AND status='suspended' ORDER BY created_at DESC LIMIT 1").bind(u.id).first();
  if(suspended){
   const enabled=await env.DB.prepare("SELECT setting_value FROM platform_settings WHERE setting_key='automation_expiry_reminders'").first().catch(()=>null);
   if(enabled?.setting_value!=="0"){
    const expiryKey=String(suspended.subscription_ends_at||"unknown");
    const prior=await env.DB.prepare("SELECT id FROM customer_notifications WHERE user_id=? AND store_id=? AND kind='subscription_expired' AND entity_id=? LIMIT 1").bind(u.id,suspended.id,expiryKey).first();
    if(!prior)await notifyCustomer(env,u.id,suspended.id,"subscription_expired","انتهى اشتراك متجرك","متجرك متوقف مؤقتًا لحين مراجعة التجديد. تقدر تبعت طلب التجديد من لوحة التحكم.",expiryKey);
   }
   return json({renewal_required:true,store:suspended,plan:null,subscription:{state:"expired",days_remaining:0,grace_days_remaining:0},products:[],orders:[],analytics:{daily:[],top_products:[]},low_stock:[]});
  }
  return fail("لم يتم العثور على المتجر",404);
 }
 const subState=subscriptionState(store);
 const reminders=await env.DB.prepare("SELECT setting_value FROM platform_settings WHERE setting_key='automation_expiry_reminders'").first().catch(()=>null);
 if(reminders?.setting_value!=="0"){
  const day=subState.state==="grace"?0:subState.days_remaining<=1?1:subState.days_remaining<=3?3:subState.days_remaining<=7?7:null;
  if(day!==null){
   const kind=day===0?"subscription_grace_period":"subscription_expiry_"+day;
   const expiryKey=String(store.subscription_ends_at||"unknown");
   const prior=await env.DB.prepare("SELECT id FROM customer_notifications WHERE user_id=? AND store_id=? AND kind=? AND entity_id=? LIMIT 1").bind(u.id,store.id,kind,expiryKey).first();
   const title=day===0?"اشتراكك في فترة السماح": "موعد تجديد الاشتراك يقترب";
   const message=day===0?"انتهى موعد الاشتراك، وما زالت أمامك فترة سماح قصيرة لتجديده قبل إيقاف المتجر.":day===1?"متبقي أقل من يوم على انتهاء اشتراك متجرك. جدّد الآن لتجنب توقف الخدمة.":`متبقي حوالي ${day} أيام على انتهاء اشتراك متجرك. راجع صفحة الاشتراك والتجديد.`;
   if(!prior)await notifyCustomer(env,u.id,store.id,kind,title,message,expiryKey);
  }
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
 return json({store,plan,subscription:subState,products:p.results||[],orders:o.results||[],analytics:{daily:daily.results||[],top_products:top.results||[]},low_stock:low.results||[]});
}