import {json,fail,body,clean,id,userFrom} from "./_lib.js";
async function renewalStore(env,userId){return await env.DB.prepare("SELECT * FROM stores WHERE owner_id=? AND status IN ('active','suspended') ORDER BY created_at DESC LIMIT 1").bind(userId).first()}
async function discountRate(env,cycle){
 const key=cycle==="yearly"?"discount_yearly_percent":"discount_monthly_percent";
 try{const r=await env.DB.prepare("SELECT setting_value FROM platform_settings WHERE setting_key=?").bind(key).first();const n=Number(r?.setting_value??(cycle==="yearly"?30:0));return Number.isInteger(n)&&n>=0&&n<=100?n:(cycle==="yearly"?30:0);}catch{return cycle==="yearly"?30:0;}
}
export async function onRequestGet({request,env}){
 const user=await userFrom(request,env);if(!user)return fail("Please sign in",401);
 const store=await renewalStore(env,user.id);if(!store)return fail("Store subscription is inactive",403);
 const latest=await env.DB.prepare("SELECT id,amount_egp,payment_method,transaction_reference,billing_cycle,duration_months,status,created_at,decided_at FROM renewal_requests WHERE store_id=? ORDER BY created_at DESC LIMIT 1").bind(store.id).first();
 const rows=await env.DB.prepare("SELECT setting_key,setting_value FROM platform_settings WHERE setting_key IN ('payment_wallet_number','payment_instapay_username','payment_telda_username','payment_wallet_enabled','payment_instapay_enabled','payment_telda_enabled')").all();
 const settings=Object.fromEntries((rows.results||[]).map(r=>[r.setting_key,r.setting_value]));
 const monthlyPrice=Number(store.monthly_price_egp??99),monthlyDiscount=await discountRate(env,"monthly"),yearlyDiscount=await discountRate(env,"yearly");
 const monthlyAmount=Math.round(monthlyPrice*(100-monthlyDiscount)/100),yearlyAmount=Math.round(monthlyPrice*12*(100-yearlyDiscount)/100);
 return json({latest,amount_egp:monthlyAmount,monthly_price_egp:monthlyPrice,monthly_amount_egp:monthlyAmount,monthly_discount_percent:monthlyDiscount,subscription_amount_egp:Number(store.subscription_amount_egp??monthlyAmount),billing_cycle:store.subscription_cycle||"monthly",yearly_amount_egp:yearlyAmount,yearly_discount_percent:yearlyDiscount,settings});
}
export async function onRequestPost({request,env}){
 const user=await userFrom(request,env);if(!user)return fail("Please sign in",401);
 const store=await renewalStore(env,user.id);if(!store)return fail("Store subscription is inactive",403);
 if(!env.TELEGRAM_BOT_TOKEN||!env.TELEGRAM_CHAT_ID)return fail("Renewal notifications are not configured yet",503);
 const d=await body(request);if(!d)return fail("Invalid request");
 const method=String(d.payment_method||""),reference=clean(d.transaction_reference,120),billingCycle=String(d.billing_cycle||"monthly"),couponCode=clean(d.coupon_code,32).toUpperCase().replace(/\\s+/g,"");
 if(!["monthly","yearly"].includes(billingCycle))return fail("Choose a valid billing cycle");
 if(!["wallet","instapay","telda"].includes(method)||reference.length<4)return fail("Choose a payment method and enter the transaction reference");
 const discountPercent=await discountRate(env,billingCycle);
 const pending=await env.DB.prepare("SELECT id FROM renewal_requests WHERE store_id=? AND status='pending' LIMIT 1").bind(store.id).first();
 if(pending)return fail("You already have a renewal request waiting for review",409);
 const monthlyPrice=Number(store.monthly_price_egp??99),baseAmount=billingCycle==="yearly"?monthlyPrice*12:monthlyPrice,afterPlanDiscount=Math.round(baseAmount*(100-discountPercent)/100),durationMonths=billingCycle==="yearly"?12:1;
 let coupon=null,amount=afterPlanDiscount;
 if(couponCode){
  coupon=await env.DB.prepare("SELECT id,code,discount_percent,max_uses,is_active,expires_at FROM subscription_coupons WHERE code=?").bind(couponCode).first();
  if(!coupon||!coupon.is_active)return fail("كود الخصم غير صحيح أو غير متاح",400);
  if(coupon.expires_at&&Number(coupon.expires_at)<=Date.now())return fail("انتهت صلاحية كود الخصم",400);
  const used=await env.DB.prepare("SELECT COUNT(*) count FROM coupon_redemptions WHERE coupon_id=? AND (status='redeemed' OR (status='reserved' AND created_at>datetime('now','-24 hours')))").bind(coupon.id).first();
  if(Number(used?.count||0)>=Number(coupon.max_uses))return fail("تم استخدام الحد الأقصى لهذا الكوبون",409);
  amount=Math.round(afterPlanDiscount*(100-Number(coupon.discount_percent))/100);
 }
 if(!Number.isSafeInteger(amount)||amount<=0)return fail("قيمة التجديد بعد الخصم غير صالحة",400);
 const keys={wallet:["payment_wallet_number","payment_wallet_enabled"],instapay:["payment_instapay_username","payment_instapay_enabled"],telda:["payment_telda_username","payment_telda_enabled"]};
 const setting=await env.DB.prepare("SELECT setting_key,setting_value FROM platform_settings WHERE setting_key IN (?,?)").bind(...keys[method]).all();
 const values=Object.fromEntries((setting.results||[]).map(x=>[x.setting_key,x.setting_value]));
 if(values[keys[method][1]]==="0")return fail("The selected payment method is currently unavailable",400);
 if(!values[keys[method][0]])return fail("The selected payment method is not configured",503);
 const paymentDestination=values[keys[method][0]];
 const requestId=id();
 if(coupon){
  const reservation=await env.DB.prepare("INSERT INTO coupon_redemptions(id,coupon_id,store_id,reference_id,reference_type,status) SELECT ?,id,?,?,'renewal','reserved' FROM subscription_coupons c WHERE c.id=? AND c.is_active=1 AND (c.expires_at IS NULL OR c.expires_at>?) AND (SELECT COUNT(*) FROM coupon_redemptions r WHERE r.coupon_id=c.id AND (r.status='redeemed' OR (r.status='reserved' AND r.created_at>datetime('now','-24 hours'))))<c.max_uses").bind(id(),store.id,requestId,coupon.id,Date.now()).run();
  if(!reservation.meta?.changes)return fail("الكوبون وصل للحد الأقصى من الاستخدام",409);
 }
 try{
  await env.DB.prepare("INSERT INTO renewal_requests(id,store_id,owner_id,amount_egp,payment_method,transaction_reference,status,billing_cycle,duration_months,base_amount_egp,coupon_id,coupon_code,coupon_discount_percent) VALUES(?,?,?,?,?,?,'pending',?,?,?,?,?,?)").bind(requestId,store.id,user.id,amount,method,reference,billingCycle,durationMonths,afterPlanDiscount,coupon?.id||null,coupon?.code||"",Number(coupon?.discount_percent||0)).run();
 }catch(e){
  if(coupon)await env.DB.prepare("UPDATE coupon_redemptions SET status='released' WHERE reference_type='renewal' AND reference_id=?").bind(requestId).run();
  throw e;
 }
 const methodLabel={wallet:"Mobile wallet",instapay:"InstaPay",telda:"Telda"}[method];
 const textMessage=["NEW SUBSCRIPTION RENEWAL","Store: "+store.name,"Owner: "+user.name,"Email: "+user.email,"Plan: "+store.plan,"Amount: EGP "+amount,"Coupon: "+(coupon?.code||"none"),"Coupon discount: "+Number(coupon?.discount_percent||0)+"%","Billing cycle: "+billingCycle,"Duration months: "+durationMonths,"Method: "+methodLabel,"Payment destination: "+paymentDestination,"Transaction reference: "+reference,"Request ID: "+requestId,"Verify the payment before approving."].join("\n");
 const keyboard={inline_keyboard:[[{text:"✅ Accept · Renew "+(billingCycle==="yearly"?"12 months":"1 month"),callback_data:"renew:approve:"+requestId},{text:"✖ Reject",callback_data:"renew:reject:"+requestId}]]};
 try{
  await fetch("https://api.telegram.org/bot"+env.TELEGRAM_BOT_TOKEN+"/setWebhook",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({url:new URL(request.url).origin+"/api/telegram-webhook",secret_token:env.TELEGRAM_WEBHOOK_SECRET,allowed_updates:["callback_query","message"],drop_pending_updates:false})}).catch(()=>null);
  const tg=await fetch("https://api.telegram.org/bot"+env.TELEGRAM_BOT_TOKEN+"/sendMessage",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({chat_id:env.TELEGRAM_CHAT_ID,text:textMessage,reply_markup:keyboard,disable_web_page_preview:true})});
  const result=await tg.json();
  if(!tg.ok||!result.ok)throw new Error("Telegram delivery failed");
  await env.DB.prepare("UPDATE renewal_requests SET telegram_chat_id=?,telegram_message_id=? WHERE id=?").bind(String(result.result.chat.id),result.result.message_id,requestId).run();
 }catch(e){
  await env.DB.prepare("UPDATE renewal_requests SET status='notification_failed' WHERE id=? AND status='pending'").bind(requestId).run();
  await env.DB.prepare("UPDATE coupon_redemptions SET status='released' WHERE reference_type='renewal' AND reference_id=? AND status='reserved'").bind(requestId).run();
  console.error("Renewal Telegram notification failed",e?.message||e);
  return fail("Your request was saved, but the admin notification failed. Please contact platform support.",502);
 }
 return json({ok:true,request_id:requestId,status:"pending"},201);
}
