import {json,fail,body,clean,id,token,getPublicStore,getPlan,notifyCustomer} from "../../../_lib.js";
import {normalizeEgyptianMobile} from "../../../_phone.js";
import {lowStockThreshold} from "../../../_stock.js";
import {queueNewOrderEmail,orderLink} from "../../../_order-email.js";
import {storeAllows} from "../../../_plan-catalog.js";
import {claimCoupon,couponDiscount,releaseCoupon,markCartRecovered,maybeSweep,normalizeEmail} from "../../../_marketing-email.js";
import {enforceKeyedLimit,requestIp} from "../../../_otp.js";
const AR_D=new Intl.NumberFormat("ar-EG");
function arabicDigits(n){return AR_D.format(Number(n)||0)}
export async function onRequestPost({request,env,params,waitUntil}) {
 const d=await body(request);if(!d)return fail("بيانات الطلب غير صحيحة");
 const store=await getPublicStore(env,params.slug);
 if(!store)return fail("المتجر غير متاح",404);
 /* Checkout is the one public route that writes to a merchant's stock, orders and
    inbox, and it had no limit at all: a script could empty a product's stock with
    fake orders, burn a free store's monthly order allowance and fill the merchant's
    notifications and email. Two ceilings, both generous for people and tight for a
    script: one address, and one store from every address together. */
 const ipLimit=await enforceKeyedLimit(env,{scope:"checkout_ip",key:"ip:"+requestIp(request),windowMs:10*60*1000,max:30});
 if(!ipLimit.allowed)return fail("محاولات كثيرة من نفس الاتصال. استنى شوية وجرب تاني.",429,"rate_limited");
 const storeLimit=await enforceKeyedLimit(env,{scope:"checkout_store",key:"store:"+store.id,windowMs:10*60*1000,max:120});
 if(!storeLimit.allowed)return fail("المتجر مستلم طلبات كتير دلوقتي. جرب تاني بعد شوية.",429,"rate_limited");
 const plan=await getPlan(env,store.plan);if(plan&&Number(plan.monthly_orders_limit)>=0){const count=await env.DB.prepare("SELECT COUNT(*) total FROM orders WHERE store_id=? AND created_at>=date('now','start of month')").bind(store.id).first();if(Number(count?.total||0)>=Number(plan.monthly_orders_limit))return fail("This store has reached its monthly order limit. Please contact the store owner.",403)}
 const customer=clean(d.customer_name,100),address=clean(d.customer_address,500),gov=clean(d.governorate,80),district=clean(d.district,100),note=clean(d.note,500),payment=String(d.payment_method||"cod");
 /* The customer types the mobile number twice, and only the server decides what is
    stored: one canonical Egyptian mobile shape, whatever the keyboard produced. */
 const phoneRaw=clean(d.customer_phone,24),phoneConfirm=clean(d.customer_phone_confirm,24),phoneAltRaw=clean(d.customer_phone_alt,24);
 const phone=normalizeEgyptianMobile(phoneRaw);
 const phoneAlt=normalizeEgyptianMobile(phoneAltRaw)||phoneAltRaw;
 /* Absent means an older bundle that has not reloaded yet: the order is still taken,
    and the merchant sees that this number was never confirmed. */
 const phoneConfirmed=phoneConfirm?1:0;
 /* One message per field, each naming the field and what it needs, so a customer
    who typed a single letter as his address is told that, instead of being handed
    one sentence that lists five fields and blames the phone. The order of the
    checks follows the form, so the first thing he sees is the first thing to fix. */
 if(customer.length<2)return fail("اكتب الاسم بالكامل، حرفين على الأقل.",400,"invalid_name");
 if(!phone)return fail("رقم الموبايل لازم يكون رقم مصري صحيح زي 01012345678 (11 رقم).",400,"invalid_phone");
 if(address.length<5)return fail("اكتب العنوان بالتفصيل: الشارع ورقم العمارة، 5 حروف على الأقل.",400,"invalid_address");
 if(!gov)return fail("اختار المحافظة.",400,"invalid_governorate");
 if(!district)return fail("اكتب المنطقة أو المدينة.",400,"invalid_district");
 if(phoneConfirm&&normalizeEgyptianMobile(phoneConfirm)!==phone)return fail("الرقمين مش زي بعض. اكتب نفس رقم الموبايل في الخانتين عشان نتأكد إنه صح.");
 if(!["cod","whatsapp"].includes(payment))return fail("طريقة الدفع غير متاحة");
 let wa=String(store.whatsapp_phone||"").replace(/\D/g,"");
 if(wa.startsWith("0"))wa="20"+wa.slice(1);
 else if(wa.length===10&&wa.startsWith("1"))wa="20"+wa;
 if(payment==="whatsapp"&&!wa)return fail("المتجر لم يضف رقم واتساب لاستقبال التحويلات بعد. اختار الدفع عند الاستلام أو تواصل مع المتجر.");
 const raw=Array.isArray(d.items)?d.items:[{product_id:d.product_id,quantity:d.quantity||1}];
 if(!raw.length||raw.length>30)return fail("السلة فارغة أو تحتوي منتجات كثيرة");
 const merged=new Map();
 for(const item of raw){
  const pid=clean(item.product_id,80),qty=Number(item.quantity),vid=clean(item.variant_id,80);
  if(!pid||!Number.isSafeInteger(qty)||qty<1||qty>50)return fail("كمية المنتج غير صحيحة");
  // The same product in two different combinations is two lines, not one.
  const key=pid+"::"+vid;
  const line=merged.get(key)||{product_id:pid,variant_id:vid,quantity:0};
  line.quantity+=qty;merged.set(key,line);
 }
 const lines=[];let subtotal=0;
 for(const entry of merged.values()){
  const qty=entry.quantity;
  const p=await env.DB.prepare("SELECT id,name,price,stock,low_stock_threshold FROM products WHERE id=? AND store_id=? AND active=1").bind(entry.product_id,store.id).first();
  if(!p)return fail("أحد المنتجات لم يعد متاحًا",409);
  /* A product with options is sold by combination: the combination decides the
     price and the stock, and a line that names no combination cannot be
     fulfilled. The price is read here, never taken from the client. */
  const liveVariants=await env.DB.prepare("SELECT COUNT(*) n FROM product_variants WHERE product_id=? AND active=1").bind(p.id).first();
  const hasOptions=Number(liveVariants?.n||0)>0;
  let variant=null;
  if(hasOptions){
   if(!entry.variant_id)return fail("اختار "+p.name+" من الخيارات المتاحة قبل الإضافة للسلة",409);
   variant=await env.DB.prepare("SELECT id,label,stock,price_delta,active FROM product_variants WHERE id=? AND product_id=? AND store_id=?").bind(entry.variant_id,p.id,store.id).first();
   if(!variant||Number(variant.active)!==1)return fail("الخيار المطلوب من "+p.name+" مش متاح حاليًا. اختار خيار تاني.",409);
   if(Number(variant.stock)<qty)return fail("الكمية المطلوبة غير متوفرة من "+p.name+" ("+variant.label+")",409);
  }else if(Number(p.stock)<qty)return fail("الكمية المطلوبة غير متوفرة للمنتج: "+p.name,409);
  const unitPrice=Number(p.price)+Number(variant?.price_delta||0);
  lines.push({...p,variant_id:variant?variant.id:null,variant_label:variant?String(variant.label||""):"",stock:variant?Number(variant.stock):Number(p.stock),unit_price:unitPrice,quantity:qty});
  subtotal+=unitPrice*qty;
 }
 const deliveryFee=Math.max(0,Number(store.delivery_fee)||0);
 /* A one-time code from the storefront popup. It is claimed here, before the order
    is written, so two tabs cannot both spend the same code; it is given back if the
    order then fails. The discount is computed from this server's subtotal, never
    from the number the browser showed. */
 const customerEmail=normalizeEmail(d.customer_email);
 let coupon=null,discount=0;
 if(clean(d.coupon_code,32)){coupon=await claimCoupon(env,store.id,d.coupon_code);if(!coupon)return fail("كود الخصم غير صحيح أو اتستخدم قبل كده",400);discount=couponDiscount(subtotal,coupon);}
 const total=subtotal+deliveryFee-discount,orderId=id();
 // The customer's tracking link. The token is minted here, on the server, so the
 // browser can never choose one, and the order number is never the key.
 const trackToken=token();
 // The number a customer reads out loud: one sequence per store. The UUID stays the id.
 const nextNumber=Number((await env.DB.prepare("SELECT COALESCE(MAX(order_number),0)+1 AS n FROM orders WHERE store_id=?").bind(store.id).first())?.n)||1;
 const lat=d.latitude!==null&&d.latitude!==undefined&&d.latitude!==""?Number(d.latitude):null;
 const lon=d.longitude!==null&&d.longitude!==undefined&&d.longitude!==""?Number(d.longitude):null;
 if((lat!==null&&(!Number.isFinite(lat)||lat < -90||lat>90))||(lon!==null&&(!Number.isFinite(lon)||lon < -180||lon>180)))return fail("بيانات الموقع غير صحيحة");
 const reserved=[];
 try{
  /* A product without options reserves its own stock first, as it always has.
     A combination is reserved inside the batch below, in the same transaction
     that writes the order: two customers buying the last unit cannot both win,
     because the second write would take the column below zero and the CHECK on
     product_variants.stock fails the whole transaction, order included. */
  for(const line of lines){
   if(line.variant_id)continue;
   const r=await env.DB.prepare("UPDATE products SET stock=stock-? WHERE id=? AND store_id=? AND active=1 AND stock>=?").bind(line.quantity,line.id,store.id,line.quantity).run();
   if(Number(r.meta?.changes||0)!==1)throw new Error("STOCK_CHANGED");
   reserved.push(line);
  }
  const variantDecrements=lines.filter(line=>line.variant_id).map(line=>
   env.DB.prepare("UPDATE product_variants SET stock=stock-?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND product_id=? AND store_id=? AND active=1").bind(line.quantity,line.variant_id,line.id,store.id)
  );
  const statements=[
   ...variantDecrements,
   env.DB.prepare("INSERT INTO orders(id,store_id,customer_name,customer_phone,customer_address,note,total,status,customer_phone_alt,governorate,district,latitude,longitude,payment_method,payment_status,loyalty_consent,order_number,track_token,customer_phone_confirmed,customer_email,discount_egp,coupon_code) VALUES(?,?,?,?,?,?,?,'new',?,?,?,?,?,?,?,?,?,?,?,?,?,?)").bind(orderId,store.id,customer,phone,address,note,total,phoneAlt,gov,district,lat,lon,payment,payment==="cod"?"unpaid":"awaiting_transfer",d.loyalty_consent===true?1:0,nextNumber,trackToken,phoneConfirmed,customerEmail,discount,coupon?coupon.code:""),
   ...lines.map(p=>env.DB.prepare("INSERT INTO order_items(id,order_id,product_id,product_name,unit_price,quantity,variant_id,variant_label) VALUES(?,?,?,?,?,?,?,?)").bind(id(),orderId,p.id,p.name,p.unit_price,p.quantity,p.variant_id,p.variant_label))  ];  await env.DB.batch(statements);
  const marketingCode=clean(d.marketing_code,24).toUpperCase();
  if(marketingCode){try{
   const link=await env.DB.prepare("SELECT id FROM marketing_links WHERE store_id=? AND code=? AND is_active=1").bind(store.id,marketingCode).first();
   if(link)await env.DB.prepare("INSERT OR IGNORE INTO marketing_events(id,store_id,link_id,event_type,order_id) VALUES(?,?,?,'order_completed',?)").bind(id(),store.id,link.id,orderId).run();
  }catch(e){console.error("Marketing attribution failed after committed order",e)}}
 }catch(e){
  await releaseCoupon(env,coupon?.id);
  for(const p of reserved){try{await env.DB.prepare("UPDATE products SET stock=stock+? WHERE id=? AND store_id=?").bind(p.quantity,p.id,store.id).run()}catch{}}
  const stockChanged=e?.message==="STOCK_CHANGED"||/CHECK constraint failed: stock|product_variants/i.test(String(e?.message||""));
  return fail(stockChanged?"المخزون اتغير أثناء الطلب. حدّث الصفحة وحاول تاني.":"تعذر حفظ الطلب، حاول مرة أخرى",stockChanged?409:500);
 }
 /* The address the customer left behind, if any, closes the cart the platform was
    about to email: a recovered cart is the point of the flow, not an email sent. */
 await markCartRecovered(env,store.id,customerEmail,orderId);
 // Email the merchant the same order. The order is already committed above, so this
 // runs after the response when the runtime supports it, and a mail failure is logged
 // and dropped rather than turning a saved order into a failed checkout.
 // The merchant's order email is a نمو capability. Telegram and the dashboard
 // notice below cover every plan, so a store without it still learns about the
 // order; nothing here may fail the checkout.
 const emailTask=storeAllows(store,"merchant-order-email")?queueNewOrderEmail(env,{
  store,
  order:{
   id:orderId,number:nextNumber,total,customer,phone,phone_alt:phoneAlt,
   address,governorate:gov,district,payment_method:payment,
   items:lines.map(p=>({name:p.name,quantity:p.quantity,unit_price:p.unit_price,variant_label:p.variant_label})),
   link:orderLink(new URL(request.url).origin,orderId)
  }
 }):Promise.resolve();
 if(typeof waitUntil==="function")waitUntil(emailTask);else await emailTask;
 // Notify the merchant in the dashboard immediately after a new order is committed.
 await notifyCustomer(env,store.owner_id,store.id,"new_order","طلب جديد",`وصلك طلب جديد رقم #${nextNumber} بإجمالي ${arabicDigits(total)} ج.م. افتح الطلب من صفحة الطلبات.`,orderId);
 // Notify the merchant automatically when a purchase moves a product into low-stock territory.
 // The line is the product's own threshold when the merchant set one, so a merchant who
 // asked to hear at 10 hears at 10 here too. It fires on the order that crosses the line,
 // not on every order below it.
 for(const p of lines){const line=lowStockThreshold(p);if(Number(p.stock)>line&&Number(p.stock)-Number(p.quantity)<=line){
  const label=p.variant_label?" ("+p.variant_label+")":"";
  await notifyCustomer(env,store.owner_id,store.id,"low_stock","مخزون منتج على وشك النفاد",`متبقي ${Math.max(0,Number(p.stock)-Number(p.quantity))} من منتج ${p.name}${label}. راجع المخزون لتجنب توقف البيع.`,p.variant_id||p.id);
 }}
 // Telegram is an optional notification channel. The order is already committed to D1;
 // a missing bot, invalid chat ID, or Telegram outage must never roll back or fail checkout.
 if(store.telegram_chat_id&&env.TELEGRAM_BOT_TOKEN){
  const orderMessage=[
   "🛍️ طلب جديد في "+store.name,
   "رقم الطلب: "+orderId,
   "العميل: "+customer,
   "الهاتف: "+phone+(phoneConfirmed?" (العميل أكده)":" (غير مؤكد)"),
   "العنوان: "+gov+" · "+district+" · "+address,
   "المنتجات: "+lines.map(p=>p.name+(p.variant_label?" ("+p.variant_label+")":"")+" × "+p.quantity).join("، "),
   "الإجمالي: "+total+" جنيه",
   "طريقة الدفع: "+(payment==="whatsapp"?"تحويل واتساب":"الدفع عند الاستلام")
  ].join("\n");
  try{
   const notification=await fetch("https://api.telegram.org/bot"+env.TELEGRAM_BOT_TOKEN+"/sendMessage",{
    method:"POST",headers:{"Content-Type":"application/json"},
    body:JSON.stringify({chat_id:store.telegram_chat_id,text:orderMessage,disable_web_page_preview:true})
   });
   if(!notification.ok)console.error("Store Telegram order notification failed",store.id,notification.status);
  }catch(error){console.error("Store Telegram order notification failed",store.id,error?.message||"network error");}
 }
 const whatsappUrl=payment==="whatsapp"?"https://wa.me/"+wa+"?text="+encodeURIComponent("مرحبًا، أنا صاحب الطلب رقم "+orderId+" بإجمالي "+total+" جنيه. أريد تأكيد طريقة التحويل."):null;
 // The link works without an account, so the customer can check on the order
 // themselves instead of messaging the merchant.
 const trackingUrl=new URL(request.url).origin+"/track?t="+trackToken;
 const sweep=maybeSweep(env,store.id,new URL(request.url).origin);
 if(typeof waitUntil==="function")waitUntil(sweep);else await sweep.catch(()=>{});
 return json({ok:true,order_id:orderId,order_number:nextNumber,total,subtotal,delivery_fee:deliveryFee,discount,coupon_code:coupon?coupon.code:"",tracking_url:trackingUrl,whatsapp_url:whatsappUrl,payment_instructions:store.payment_instructions||""},201);
}
