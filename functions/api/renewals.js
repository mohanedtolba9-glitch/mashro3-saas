import {json,fail,body,clean,id,userFrom} from "./_lib.js";
async function renewalStore(env,userId){return await env.DB.prepare("SELECT * FROM stores WHERE owner_id=? AND status IN ('active','suspended') ORDER BY created_at DESC LIMIT 1").bind(userId).first()}
export async function onRequestGet({request,env}){
 const user=await userFrom(request,env);if(!user)return fail("Please sign in",401);
 const store=await renewalStore(env,user.id);if(!store)return fail("Store subscription is inactive",403);
 const latest=await env.DB.prepare("SELECT id,amount_egp,payment_method,transaction_reference,billing_cycle,duration_months,status,created_at,decided_at FROM renewal_requests WHERE store_id=? ORDER BY created_at DESC LIMIT 1").bind(store.id).first();
 const rows=await env.DB.prepare("SELECT setting_key,setting_value FROM platform_settings WHERE setting_key IN ('payment_wallet_number','payment_instapay_username','payment_telda_username')").all();
 const settings=Object.fromEntries((rows.results||[]).map(r=>[r.setting_key,r.setting_value]));
 const monthlyPrice=Number(store.monthly_price_egp??99);
 return json({latest,amount_egp:monthlyPrice,monthly_price_egp:monthlyPrice,subscription_amount_egp:Number(store.subscription_amount_egp??monthlyPrice),billing_cycle:store.subscription_cycle||"monthly",yearly_amount_egp:Math.round(monthlyPrice*12*.7),settings});
}
export async function onRequestPost({request,env}){
 const user=await userFrom(request,env);if(!user)return fail("Please sign in",401);
 const store=await renewalStore(env,user.id);if(!store)return fail("Store subscription is inactive",403);
 if(!env.TELEGRAM_BOT_TOKEN||!env.TELEGRAM_CHAT_ID)return fail("Renewal notifications are not configured yet",503);
 const d=await body(request);if(!d)return fail("Invalid request");
 const method=String(d.payment_method||""),reference=clean(d.transaction_reference,120),billingCycle=String(d.billing_cycle||"monthly");
 if(!["monthly","yearly"].includes(billingCycle))return fail("Choose a valid billing cycle");
 if(!["wallet","instapay","telda"].includes(method)||reference.length<4)return fail("Choose a payment method and enter the transaction reference");
 const pending=await env.DB.prepare("SELECT id FROM renewal_requests WHERE store_id=? AND status='pending' LIMIT 1").bind(store.id).first();
 if(pending)return fail("You already have a renewal request waiting for review",409);
 const monthlyPrice=Number(store.monthly_price_egp??99),amount=billingCycle==="yearly"?Math.round(monthlyPrice*12*.7):monthlyPrice,durationMonths=billingCycle==="yearly"?12:1;if(!Number.isSafeInteger(amount)||amount<0)return fail("The account renewal price is invalid",500);
 const keys={wallet:"payment_wallet_number",instapay:"payment_instapay_username",telda:"payment_telda_username"};
 const setting=await env.DB.prepare("SELECT setting_value FROM platform_settings WHERE setting_key=?").bind(keys[method]).first();
 if(!setting?.setting_value)return fail("The selected payment method is not configured",503);
 const requestId=id();
 await env.DB.prepare("INSERT INTO renewal_requests(id,store_id,owner_id,amount_egp,payment_method,transaction_reference,status,billing_cycle,duration_months) VALUES(?,?,?,?,?,?,'pending',?,?)").bind(requestId,store.id,user.id,amount,method,reference,billingCycle,durationMonths).run();
 const methodLabel={wallet:"Mobile wallet",instapay:"InstaPay",telda:"Telda"}[method];
 const textMessage=["NEW SUBSCRIPTION RENEWAL","Store: "+store.name,"Owner: "+user.name,"Email: "+user.email,"Plan: "+store.plan,"Amount: EGP "+amount,"Billing cycle: "+billingCycle,"Duration months: "+durationMonths,"Method: "+methodLabel,"Payment destination: "+setting.setting_value,"Transaction reference: "+reference,"Request ID: "+requestId,"Verify the payment before approving."].join("\n");
 const keyboard={inline_keyboard:[[{text:"✅ Accept · Renew "+(billingCycle==="yearly"?"12 months":"1 month"),callback_data:"renew:approve:"+requestId},{text:"✖ Reject",callback_data:"renew:reject:"+requestId}]]};
 try{
  await fetch("https://api.telegram.org/bot"+env.TELEGRAM_BOT_TOKEN+"/setWebhook",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({url:new URL(request.url).origin+"/api/telegram-webhook",secret_token:env.TELEGRAM_WEBHOOK_SECRET,allowed_updates:["callback_query","message"],drop_pending_updates:false})}).catch(()=>null);
  const tg=await fetch("https://api.telegram.org/bot"+env.TELEGRAM_BOT_TOKEN+"/sendMessage",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({chat_id:env.TELEGRAM_CHAT_ID,text:textMessage,reply_markup:keyboard,disable_web_page_preview:true})});
  const result=await tg.json();
  if(!tg.ok||!result.ok)throw new Error("Telegram delivery failed");
  await env.DB.prepare("UPDATE renewal_requests SET telegram_chat_id=?,telegram_message_id=? WHERE id=?").bind(String(result.result.chat.id),result.result.message_id,requestId).run();
 }catch(e){
  await env.DB.prepare("UPDATE renewal_requests SET status='notification_failed' WHERE id=? AND status='pending'").bind(requestId).run();
  console.error("Renewal Telegram notification failed",e?.message||e);
  return fail("Your request was saved, but the admin notification failed. Please contact platform support.",502);
 }
 return json({ok:true,request_id:requestId,status:"pending"},201);
}
