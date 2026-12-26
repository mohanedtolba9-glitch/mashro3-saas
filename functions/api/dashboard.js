import {json,fail,userFrom,getStore,getPlan,subscriptionState,notifyCustomer} from "./_lib.js";
import {planAllows} from "./_plan-catalog.js";
import {isLowStock,lowStockThreshold} from "./_stock.js";
import {merchantWindow,statText} from "./_stats.js";
import {imagesByProduct} from "./_product-images.js";
import {loadProductOptions} from "./_variants.js";
export async function onRequestGet({request,env}){
 const u=await userFrom(request,env);if(!u)return fail("Please sign in",401);
 const store=await getStore(env,u.id);
 if(!store){
  const suspended=await env.DB.prepare("SELECT * FROM stores WHERE owner_id=? AND status='suspended' ORDER BY created_at DESC LIMIT 1").bind(u.id).first();
  if(suspended){
   const pausedUntil=Number(suspended.subscription_pause_until||0),paused=pausedUntil>Date.now();
   const subState=subscriptionState(suspended),expired=subState.state==="expired";
   const ban=await env.DB.prepare("SELECT reason,expires_at FROM account_bans WHERE user_id=?").bind(u.id).first();
   const code=String(suspended.suspension_reason||"");
   const reason=paused?"paused":expired?"subscription_expired":ban?"account_banned":(code==="account_archived"?"account_archived":"admin_suspended");
   const adminReason=code&&!["account_archived","account_banned","subscription_expired"].includes(code)?code:"";
   if(expired){
    const enabled=await env.DB.prepare("SELECT setting_value FROM platform_settings WHERE setting_key='automation_expiry_reminders'").first().catch(()=>null);
    if(enabled?.setting_value!=="0"){
     const expiryKey=String(suspended.subscription_ends_at||"unknown");
     const prior=await env.DB.prepare("SELECT id FROM customer_notifications WHERE user_id=? AND store_id=? AND kind='subscription_expired' AND entity_id=? LIMIT 1").bind(u.id,suspended.id,expiryKey).first();
     if(!prior)await notifyCustomer(env,u.id,suspended.id,"subscription_expired","انتهى اشتراك متجرك","متجرك متوقف مؤقتًا لحين مراجعة التجديد. تقدر تبعت طلب التجديد من لوحة التحكم.",expiryKey);
    }
   }
   // A suspended store keeps its orders: the owner is still the merchant, so the open
   // orders stay visible and can still be moved along while the storefront is closed.
   const openOrders=await env.DB.prepare("SELECT o.*,(SELECT group_concat(product_name || CASE WHEN variant_label IS NOT NULL AND variant_label<>'' THEN ' (' || variant_label || ')' ELSE '' END || ' × ' || quantity, ' | ') FROM order_items WHERE order_id=o.id) AS items_summary FROM orders o WHERE store_id=? AND status NOT IN ('completed','cancelled') ORDER BY created_at DESC LIMIT 100").bind(suspended.id).all();
   return json({renewal_required:expired,suspended:true,suspension:{reason,paused_until:paused?pausedUntil:null,ban_reason:ban?.reason||"",admin_reason:adminReason,stopped_by:suspended.suspended_by||"",suspended_at:suspended.suspended_at||null,store_status:suspended.status,subscription_state:subState.state},store:suspended,plan:null,subscription:subState,products:[],orders:openOrders.results||[],analytics:{daily:[],top_products:[]},low_stock:[],stock_forecast:[]});
  }
  return fail("لم يتم العثور على المتجر",404);
 }
 const subState=subscriptionState(store);
 const reminders=await env.DB.prepare("SELECT setting_value FROM platform_settings WHERE setting_key='automation_expiry_reminders'").first().catch(()=>null);
 /* A permanent plan - the free tier, and a one-time tier with no end date - has no
    expiry, so subscriptionState reports days_remaining: null. `null <= 1` is true in
    JavaScript, which is how a free store got "your subscription ends in less than a
    day" on the day it was created. With no end date there is nothing to remind about. */
 if(reminders?.setting_value!=="0"&&!subState.permanent&&subState.days_remaining!==null){
  const day=subState.state==="grace"?0:[1,3,7,14].find(n=>subState.days_remaining<=n)??null;
  if(day!==null){
   const kind=day===0?"subscription_grace_period":"subscription_expiry_"+day;
   const expiryKey=String(store.subscription_ends_at||"unknown");
   const prior=await env.DB.prepare("SELECT id FROM customer_notifications WHERE user_id=? AND store_id=? AND kind=? AND entity_id=? LIMIT 1").bind(u.id,store.id,kind,expiryKey).first();
   const title=day===0?"اشتراكك محتاج تجديد": "موعد تجديد الاشتراك يقترب";
   const message=day===0?"انتهت مدة الاشتراك. جدّد الباقة عشان متجرك يفضل شغال.":day===1?"متبقي أقل من يوم على انتهاء اشتراك متجرك. جدّد الآن لتجنب توقف الخدمة.":`متبقي حوالي ${day} أيام على انتهاء اشتراك متجرك. راجع صفحة الاشتراك والتجديد.`;
   if(!prior)await notifyCustomer(env,u.id,store.id,kind,title,message,expiryKey);
  }
 }
 // Automatically nudge store owners when their storefront has gone quiet.
 const latestOrder=await env.DB.prepare("SELECT MAX(created_at) last_order_at FROM orders WHERE store_id=?").bind(store.id).first();
 const lastOrder=latestOrder?.last_order_at||null;
 const activityAge=lastOrder?Math.floor((Date.now()-Date.parse(String(lastOrder).replace(" ","T")+"Z"))/86400000):Math.floor((Date.now()-Date.parse(String(store.created_at).replace(" ","T")+"Z"))/86400000);
 const activityThresholds=lastOrder?[14,30]:[7];
 for(const threshold of activityThresholds){
  if(activityAge<threshold)continue;
  const marker=String(lastOrder||store.created_at||"new-store");
  const kind="store_activity_nudge_"+threshold;
  const prior=await env.DB.prepare("SELECT id FROM customer_notifications WHERE user_id=? AND store_id=? AND kind=? AND entity_id=? LIMIT 1").bind(u.id,store.id,kind,marker).first();
  if(!prior)await notifyCustomer(env,u.id,store.id,"activity",threshold===7?"خلّي متجرك يبدأ يستقبل طلبات":"متجرك محتاج شوية نشاط",lastOrder?(threshold===14?"بقالك فترة من غير طلبات جديدة. راجع المنتجات والأسعار وشارك رابط متجرك لجذب عملاء جدد.":"مرّ شهر تقريبًا من غير طلبات. جرّب تحديث العروض وإعادة مشاركة رابط المتجر."):"متجرك اتجهز من فترة ولسه مفيش طلبات. ابدأ بإضافة منتجات واضحة وشارك رابط متجرك مع عملائك.",marker+":"+threshold);
 }
 const plan=await getPlan(env,store.plan);
 const advancedAnalytics=planAllows(plan,"analytics-advanced");
 const advancedInventory=planAllows(plan,"inventory-advanced");
 const [p,archived,o,daily,top,forecast]=await Promise.all([
  env.DB.prepare("SELECT * FROM products WHERE store_id=? AND active=1 ORDER BY created_at DESC").bind(store.id).all(),
  env.DB.prepare("SELECT id,name,price,stock,created_at FROM products WHERE store_id=? AND active=0 ORDER BY created_at DESC LIMIT 100").bind(store.id).all(),
  env.DB.prepare("SELECT o.*,(SELECT group_concat(product_name || CASE WHEN variant_label IS NOT NULL AND variant_label<>'' THEN ' (' || variant_label || ')' ELSE '' END || ' × ' || quantity, ' | ') FROM order_items WHERE order_id=o.id) AS items_summary FROM orders o WHERE store_id=? ORDER BY created_at DESC LIMIT 100").bind(store.id).all(),
  advancedAnalytics?env.DB.prepare("SELECT date(created_at) day,COUNT(*) orders,SUM(total) revenue FROM orders WHERE store_id=? AND created_at>=datetime('now','-6 days') GROUP BY date(created_at) ORDER BY day ASC").bind(store.id).all():Promise.resolve({results:[]}),
  advancedAnalytics?env.DB.prepare("SELECT oi.product_name, SUM(oi.quantity) quantity, SUM(oi.quantity*oi.unit_price) revenue FROM order_items oi JOIN orders o ON o.id=oi.order_id WHERE o.store_id=? AND o.created_at>=datetime('now','-30 days') GROUP BY oi.product_id,oi.product_name ORDER BY quantity DESC LIMIT 5").bind(store.id).all():Promise.resolve({results:[]}),
  advancedInventory?env.DB.prepare("SELECT p.id,p.name,p.stock,COALESCE(SUM(CASE WHEN o.id IS NOT NULL THEN oi.quantity ELSE 0 END),0) sold_30d FROM products p LEFT JOIN order_items oi ON oi.product_id=p.id LEFT JOIN orders o ON o.id=oi.order_id AND o.store_id=p.store_id AND o.created_at>=datetime('now','-30 days') WHERE p.store_id=? AND p.active=1 GROUP BY p.id HAVING sold_30d>0 ORDER BY (p.stock*1.0/sold_30d) ASC LIMIT 10").bind(store.id).all():Promise.resolve({results:[]})
 ]);
 const stockForecast=(forecast.results||[]).map(x=>{const sold=Number(x.sold_30d||0),avg=sold/30,days=avg>0?Math.floor(Number(x.stock||0)/avg):null;return {...x,sold_30d:sold,average_daily_sales:Number(avg.toFixed(2)),estimated_days_remaining:days,recommended_restock:Math.max(0,Math.ceil(avg*14-Number(x.stock||0)))};});
 /* The merchant's product editor needs the option types and the combinations
    that already exist, and the card's stock number has to be what is actually
    sellable: for a product with options that is the sum of its combinations. */
 const optionMap=await loadProductOptions(env,(p.results||[]).map(row=>row.id));
 /* One query for every gallery on the page; a product with one image simply
    carries an empty list here and keeps rendering its image_url as before. */
 const imageMap=await imagesByProduct(env,store.id);
 const productList=(p.results||[]).map(row=>{
  const gallery=imageMap.get(row.id)||[];
  const extra=optionMap.get(row.id)||{options:[],variants:[]};
  const variants=extra.variants.filter(variant=>variant.active);
  const options=extra.options.map(option=>({name:option.name,values:option.values}));
  return {...row,images:gallery,options,variants:variants.map(variant=>({id:variant.id,combination:variant.combination,label:variant.label,stock:variant.stock,price_delta:variant.price_delta})),stock:options.length?variants.reduce((sum,variant)=>sum+variant.stock,0):Number(row.stock||0)};
 });
 /* One rule decides "running out" for the notice, the product list and the notification
    sent when an order crosses the line: functions/api/_stock.js. It is applied to the rows
    already built here, so the stock it compares is the sellable stock the merchant sees
    (the sum of a product's combinations when it has options). */
 const marked=productList.map(product=>({...product,threshold:lowStockThreshold(product),is_low_stock:isLowStock(product)}));
 const lowStock=advancedInventory?marked.filter(product=>product.is_low_stock).sort((a,b)=>Number(a.stock)-Number(b.stock)||String(a.name).localeCompare(String(b.name))).slice(0,20).map(product=>({id:product.id,name:product.name,stock:Number(product.stock),threshold:product.threshold})):[];
 /* A small, honest set of numbers for the merchant, counted by the database rather
    than from the hundred orders this screen happens to load. "Today" and "this week"
    are the merchant's own days: the browser sends its offset, and the week starts on
    Saturday, which is how the week is counted here. */
 const window=merchantWindow(new URL(request.url).searchParams.get("tz"));
 const [todayRow,weekRow,weekRevenue,unsold] = await Promise.all([
  env.DB.prepare("SELECT COUNT(*) n FROM orders WHERE store_id=? AND created_at>=? AND created_at<?").bind(store.id,statText(window.dayStart),statText(window.dayEnd)).first(),
  env.DB.prepare("SELECT COUNT(*) n FROM orders WHERE store_id=? AND created_at>=? AND created_at<?").bind(store.id,statText(window.weekStart),statText(window.weekEnd)).first(),
  env.DB.prepare("SELECT COALESCE(SUM(total),0) s FROM orders WHERE store_id=? AND status<>'cancelled' AND created_at>=? AND created_at<?").bind(store.id,statText(window.weekStart),statText(window.weekEnd)).first(),
  env.DB.prepare("SELECT id,name FROM products p WHERE p.store_id=? AND p.active=1 AND NOT EXISTS (SELECT 1 FROM order_items oi JOIN orders o ON o.id=oi.order_id WHERE oi.product_id=p.id AND o.store_id=p.store_id) ORDER BY p.created_at DESC LIMIT 50").bind(store.id).all()
 ]);
 const unsoldRows=unsold.results||[];
 const stats={orders_today:Number(todayRow?.n||0),orders_week:Number(weekRow?.n||0),revenue_week:Number(weekRevenue?.s||0),products_without_sales:unsoldRows.length,products_without_sales_names:unsoldRows.slice(0,5).map(row=>row.name),week_starts_on:"saturday",timezone_offset_minutes:window.offset};
 return json({store,plan,subscription:subState,stats,products:marked,archived_products:archived.results||[],orders:o.results||[],analytics:{daily:daily.results||[],top_products:top.results||[]},low_stock:lowStock,stock_forecast:stockForecast});
}