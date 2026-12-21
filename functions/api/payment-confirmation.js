import {json,fail,getTelegramToken} from "./_lib.js";

const PAYMENT_STATUS="https://khofash-site.pages.dev/api/status";

export async function onRequestPost({request,env}){
 let data;
 try{data=await request.json()}catch{return fail("Invalid request")}
 const paymentId=String(data?.payment_request_id||"");
 if(!/^[a-f0-9-]{36}$/i.test(paymentId))return fail("Invalid payment reference");

 const intent=await env.DB.prepare("SELECT id,store_id,owner_id,current_plan,requested_plan,amount_egp,billing_cycle,duration_months,coupon_id,status FROM plan_payment_intents WHERE id=?").bind(paymentId).first();
 if(!intent)return fail("Payment intent not found",404);

 const existing=await env.DB.prepare("SELECT id,status FROM plan_change_requests WHERE id=?").bind(paymentId).first();
 if(intent.status==="completed"&&existing)return json({ok:true,status:"already_processed",request_id:paymentId});
 if(intent.status!=="pending")return fail("This payment intent is no longer pending",409);

 let payment;
 try{
  const response=await fetch(PAYMENT_STATUS+"?id="+encodeURIComponent(paymentId),{headers:{"Cache-Control":"no-store"}});
  if(!response.ok)return fail("Payment has not been verified by KHOFASH",409);
  payment=await response.json();
 }catch{
  return fail("Unable to verify payment status with KHOFASH",503);
 }

 if(payment.request_id!==paymentId||payment.status!=="verified")return fail("Payment has not been verified by the payment administrator",409);
 if(!Number.isSafeInteger(Number(payment.amount))||Number(payment.amount)!==Number(intent.amount_egp))return fail("Verified transfer amount does not match the selected plan",409);

 const store=await env.DB.prepare("SELECT name FROM stores WHERE id=?").bind(intent.store_id).first();
 if(!store)return fail("Store not found",404);
 const user=await env.DB.prepare("SELECT name,email FROM users WHERE id=?").bind(intent.owner_id).first();
 if(!user)return fail("Store owner not found",404);

 const note="تم التحقق من التحويل عبر KHOFASH · "+Number(intent.amount_egp)+" جنيه · مرجع الدفع "+paymentId;
 const results=await env.DB.batch([
  env.DB.prepare("INSERT OR IGNORE INTO plan_change_requests(id,store_id,owner_id,current_plan,requested_plan,billing_cycle,duration_months,customer_note) VALUES(?,?,?,?,?,?,?,?)").bind(paymentId,intent.store_id,intent.owner_id,intent.current_plan,intent.requested_plan,intent.billing_cycle||"monthly",Number(intent.duration_months||1),note),
  env.DB.prepare("UPDATE plan_payment_intents SET status='completed',completed_at=? WHERE id=? AND status='pending' AND amount_egp=?").bind(Date.now(),paymentId,intent.amount_egp),
  env.DB.prepare("UPDATE coupon_redemptions SET status='redeemed' WHERE reference_type='plan' AND reference_id=? AND status='reserved'").bind(paymentId)
 ]);
 const requestRow=await env.DB.prepare("SELECT id,status FROM plan_change_requests WHERE id=?").bind(paymentId).first();
 const updatedIntent=await env.DB.prepare("SELECT status FROM plan_payment_intents WHERE id=?").bind(paymentId).first();
 if(!requestRow||updatedIntent?.status!=="completed")return fail("Verified payment could not be registered for administrator review",500);

 const adminMessage=[
  "PAID PLAN CHANGE REQUEST",
  "Store: "+store.name,
  "Owner: "+user.name,
  "Email: "+user.email,
  "Current plan: "+intent.current_plan,
  "Requested plan: "+intent.requested_plan,
  "Billing cycle: "+(intent.billing_cycle||"monthly"),
  "Duration months: "+Number(intent.duration_months||1),
  "Verified amount: EGP "+intent.amount_egp,
  "Payment reference: "+paymentId,
  "Request ID: "+paymentId,
  "Payment status: VERIFIED",
  "",
  "Choose an action below or reply to this message with: موافقة / رفض"
 ].join("\n");
 const keyboard={inline_keyboard:[[
  {text:"✅ Approve plan change",callback_data:"plan:approve:"+paymentId},
  {text:"✖ Reject",callback_data:"plan:reject:"+paymentId}
 ]]};
 const botToken=await getTelegramToken(env);
 if(botToken&&env.TELEGRAM_CHAT_ID){
  await fetch("https://api.telegram.org/bot"+botToken+"/setWebhook",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({url:new URL(request.url).origin+"/api/telegram-webhook",secret_token:env.TELEGRAM_WEBHOOK_SECRET,allowed_updates:["callback_query","message"],drop_pending_updates:false})}).catch(()=>null);
  const tg=await fetch("https://api.telegram.org/bot"+botToken+"/sendMessage",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({chat_id:env.TELEGRAM_CHAT_ID,text:adminMessage,reply_markup:keyboard,disable_web_page_preview:true})});
  const tgResult=await tg.json().catch(()=>({ok:false}));
  if(!tg.ok||!tgResult.ok)console.error("Telegram paid plan notification failed",tgResult.description||tg.status);
  else await env.DB.prepare("INSERT OR IGNORE INTO telegram_plan_notifications(intent_id,telegram_chat_id,telegram_message_id) VALUES(?,?,?)").bind(paymentId,String(tgResult.result.chat.id),tgResult.result.message_id).run();
 }

 return json({ok:true,status:"pending_admin_review",request_id:paymentId},201);
}
