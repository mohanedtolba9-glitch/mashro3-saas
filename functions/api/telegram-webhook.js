import {getTelegramToken} from "./_lib.js";
import {applyPaymentResult,grantPlan,STAGE} from "./_plan-payments.js";
import {isUpgradePayment} from "./_plan-pricing.js";
async function telegram(env,method,payload){
 const botToken=await getTelegramToken(env);
 if(!botToken)throw new Error("Telegram bot is not connected.");
 const response=await fetch("https://api.telegram.org/bot"+botToken+"/"+method,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)});
 const result=await response.json().catch(()=>({ok:false}));
 if(!response.ok||!result.ok)throw new Error(result.description||"Telegram API request failed");
 return result.result;
}
function addMonths(timestamp,months){const d=new Date(timestamp),day=d.getUTCDate();d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()+months);const last=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate();d.setUTCDate(Math.min(day,last));return d.getTime();}
function requestIdFrom(text){
 const match=/(?:Request ID|Payment reference):\s*([0-9a-f-]{36})/i.exec(String(text||""));
 return match?.[1]||"";
}
const TELEGRAM_REJECT_REASON="التحويل لم يتم التحقق منه. راجع المبلغ ورقم العملية، ولو المبلغ اتحوّل فعلًا كلّم الدعم.";

/* The Telegram buttons act on the payment intent itself, through the same
 * applyPaymentResult() the admin panel uses. A legacy plan_change_requests row
 * with no intent (the free-plan request path) still works as before, and now
 * grants through grantPlan() so every route writes the same columns. */
async function decidePlan(env,id,decision){
 const intent=await env.DB.prepare("SELECT id,stage,requested_plan,amount_egp FROM plan_payment_intents WHERE id=?").bind(id).first();
 if(intent){
  if(intent.stage===STAGE.APPROVED)return {ok:false,message:"الدفعة دي تم اعتمادها قبل كده."};
  if(intent.stage===STAGE.REJECTED)return {ok:false,message:"الدفعة دي تم رفضها قبل كده."};
  const approving=decision==="approved";
  const result=await applyPaymentResult(env,{
   intentId:intent.id,
   result:approving?"paid":"rejected",
   paidAmountEgp:null,
   actor:"telegram",
   note:approving?"تم اعتماد التحويل من تيليجرام.":TELEGRAM_REJECT_REASON,
   source:"telegram"
  });
  if(!result.ok)return {ok:false,message:"تعذر تطبيق القرار على الدفعة."};
  const details=await env.DB.prepare("SELECT s.name store_name,u.name owner_name,r.requested_plan FROM plan_change_requests r JOIN stores s ON s.id=r.store_id JOIN users u ON u.id=r.owner_id WHERE r.id=?").bind(id).first();
  if(!approving)return {ok:true,message:"تم رفض الدفعة، وصاحب المتجر هيشوف السبب على صفحة الباقات. لو عايز سبب مخصص، اعمله من لوحة الإدارة.",details};
  const kind=result.grant?.kind==="one_time"?" نهائيًا (دفعة واحدة)":" لمدة "+(result.grant?.subscription_ends_at?"محددة":'الفترة المدفوعة');
  return {ok:true,message:"تم اعتماد الدفعة وتفعيل الباقة "+String(intent.requested_plan)+kind+".",details};
 }

 const row=await env.DB.prepare("SELECT id,store_id,owner_id,current_plan,requested_plan,billing_cycle,duration_months,status FROM plan_change_requests WHERE id=?").bind(id).first();
 if(!row)return {ok:false,message:"طلب تغيير الباقة غير موجود."};
 if(row.status!=="pending")return {ok:false,message:"الطلب تمت مراجعته بالفعل."};
 let paidAmount=null,upgrade=false;
 if(decision==="approved"){
  const plan=await env.DB.prepare("SELECT is_active,monthly_price,one_time_price FROM plans WHERE code=?").bind(row.requested_plan).first();
  if(!plan?.is_active&&row.requested_plan!=="free")return {ok:false,message:"الباقة لم تعد متاحة."};
  // A tier priced once is still a paid tier: verify the payment for it too.
  if(Number(plan?.monthly_price||0)>0||Number(plan?.one_time_price||0)>0){
   const paid=await env.DB.prepare("SELECT amount_egp FROM plan_payment_intents WHERE id=? AND store_id=? AND owner_id=? AND requested_plan=? AND stage='approved'").bind(row.id,row.store_id,row.owner_id,row.requested_plan).first();
   if(!paid)return {ok:false,message:"لا يمكن الموافقة قبل التحقق من الدفع."};
   paidAmount=Number(paid.amount_egp);
  }
  const granted=await grantPlan(env,{
   storeId:row.store_id,ownerId:row.owner_id,currentPlan:row.current_plan,requestedPlan:row.requested_plan,
   billingCycle:row.billing_cycle,durationMonths:row.duration_months,paidAmountEgp:paidAmount,
   actor:"telegram",requestId:row.id
  });
  if(!granted.ok)return {ok:false,message:"تعذر تحديث المتجر."};
 }
 const status=decision==="approved"?"approved":"rejected";
 const updated=await env.DB.prepare("UPDATE plan_change_requests SET status=?,admin_note=?,decided_at=? WHERE id=? AND status='pending'").bind(status,decision==="approved"?"تم اعتماد الطلب من تيليجرام.":TELEGRAM_REJECT_REASON,Date.now(),id).run();
 if(!updated.meta?.changes)return {ok:false,message:"تمت مراجعة الطلب من قبل."};
 if(decision==="rejected")await env.DB.prepare("UPDATE coupon_redemptions SET status='released' WHERE reference_type='plan' AND reference_id=? AND status IN ('reserved','redeemed')").bind(id).run();
 const details=await env.DB.prepare("SELECT s.name store_name,u.name owner_name,r.requested_plan FROM plan_change_requests r JOIN stores s ON s.id=r.store_id JOIN users u ON u.id=r.owner_id WHERE r.id=?").bind(id).first();
 return {ok:true,message:decision==="approved"?"تم اعتماد الباقة وتفعيلها وتطبيق الثيم الجديد.":"تم رفض طلب تغيير الباقة.",details};
}
async function decideRenewal(env,id,decision){
 const row=await env.DB.prepare("SELECT r.id,r.store_id,r.amount_egp,r.billing_cycle,r.duration_months,r.status,r.coupon_id FROM renewal_requests r WHERE r.id=?").bind(id).first();
 if(!row)return {ok:false,message:"طلب التجديد غير موجود."};
 if(row.status!=="pending")return {ok:false,message:"الطلب تمت مراجعته بالفعل."};
 const now=Date.now();
 if(decision==="approved"){
  const store=await env.DB.prepare("SELECT subscription_ends_at,monthly_price_egp FROM stores WHERE id=?").bind(row.store_id).first();
  if(!store)return {ok:false,message:"المتجر غير موجود."};
  const start=Math.max(now,Number(store.subscription_ends_at||0)),months=Math.max(1,Math.min(12,Number(row.duration_months||1))),cycle=row.billing_cycle==="yearly"?"yearly":"monthly",end=addMonths(start,months);
  await env.DB.batch([
   env.DB.prepare("UPDATE stores SET subscription_started_at=?,subscription_ends_at=?,subscription_cycle=?,subscription_amount_egp=?,status='active' WHERE id=?").bind(start,end,cycle,Number(row.amount_egp||store.monthly_price_egp||99),row.store_id),
   env.DB.prepare("UPDATE renewal_requests SET status='approved',decided_at=?,applied_at=? WHERE id=? AND status='pending'").bind(now,now,id),
   env.DB.prepare("UPDATE coupon_redemptions SET status='redeemed' WHERE reference_type='renewal' AND reference_id=? AND status='reserved'").bind(id)
  ]);
  return {ok:true,message:"تم قبول الدفع وتجديد الاشتراك "+(cycle==="yearly"?"12 شهرًا":"شهر واحد")+"."};
 }
 await env.DB.prepare("UPDATE renewal_requests SET status='rejected',decided_at=? WHERE id=? AND status='pending'").bind(now,id).run();
 await env.DB.prepare("UPDATE coupon_redemptions SET status='released' WHERE reference_type='renewal' AND reference_id=? AND status='reserved'").bind(id).run();
 return {ok:true,message:"تم رفض طلب التجديد."};
}
async function decide(env,id,decision){
 const intent=await env.DB.prepare("SELECT id FROM plan_payment_intents WHERE id=?").bind(id).first();
 if(intent)return decidePlan(env,id,decision);
 const plan=await env.DB.prepare("SELECT id FROM plan_change_requests WHERE id=?").bind(id).first();
 return plan?decidePlan(env,id,decision):decideRenewal(env,id,decision);
}
async function finishMessage(env,chatId,messageId,originalText,result){
 const suffix=result.ok?"\n\n✅ "+result.message:"\n\n⚠️ "+result.message;
 await telegram(env,"editMessageText",{chat_id:chatId,message_id:messageId,text:String(originalText||"").slice(0,3800)+suffix,reply_markup:{inline_keyboard:[]}}).catch(()=>null);
}
export async function onRequestPost({request,env}){
 try{
  const secret=request.headers.get("X-Telegram-Bot-Api-Secret-Token");
  const botToken=await getTelegramToken(env);
  if(!env.TELEGRAM_WEBHOOK_SECRET||secret!==env.TELEGRAM_WEBHOOK_SECRET||!env.DB||!botToken||!env.TELEGRAM_CHAT_ID)return new Response("Forbidden",{status:403});
  const update=await request.json();
  if(update.callback_query){
   const q=update.callback_query,chatId=String(q.message?.chat?.id||""),senderId=String(q.from?.id||"");
   if(chatId!==String(env.TELEGRAM_CHAT_ID)||senderId!==String(env.TELEGRAM_CHAT_ID)){
    await telegram(env,"answerCallbackQuery",{callback_query_id:q.id,text:"Not authorized",show_alert:true});
    return Response.json({ok:true});
   }
   const match=/^(renew|plan):(approve|reject):([0-9a-f-]{36})$/i.exec(q.data||"");
   if(!match){await telegram(env,"answerCallbackQuery",{callback_query_id:q.id,text:"Unknown action",show_alert:true});return Response.json({ok:true});}
   const [,kind,action,id]=match;
   const result=kind==="plan"?await decidePlan(env,id,action==="approve"?"approved":"rejected"):await decideRenewal(env,id,action==="approve"?"approved":"rejected");
   await telegram(env,"answerCallbackQuery",{callback_query_id:q.id,text:result.message,show_alert:!result.ok});
   await finishMessage(env,chatId,q.message.message_id,q.message.text||q.message.caption,result);
   return Response.json({ok:true});
  }
  const message=update.message;
  if(message?.reply_to_message){
   const chatId=String(message.chat?.id||""),senderId=String(message.from?.id||"");
   if(chatId!==String(env.TELEGRAM_CHAT_ID)||senderId!==String(env.TELEGRAM_CHAT_ID))return Response.json({ok:true});
   const answer=String(message.text||"").trim().toLowerCase();
   let decision=null;
   if(/^(موافقة|وافق|قبول|اقبل|approve|approved|accept)$/i.test(answer))decision="approved";
   if(/^(رفض|ارفض|مرفوض|reject|rejected|decline)$/i.test(answer))decision="rejected";
   if(!decision)return Response.json({ok:true});
   const id=requestIdFrom(message.reply_to_message.text||message.reply_to_message.caption);
   if(!id){await telegram(env,"sendMessage",{chat_id:chatId,reply_to_message_id:message.message_id,text:"مش قادر أحدد رقم الطلب من الرسالة اللي عملت عليها Reply."});return Response.json({ok:true});}
   const result=await decide(env,id,decision);
   await finishMessage(env,chatId,message.reply_to_message.message_id,message.reply_to_message.text||message.reply_to_message.caption,result);
   await telegram(env,"sendMessage",{chat_id:chatId,reply_to_message_id:message.message_id,text:result.message});
   return Response.json({ok:true});
  }
  return Response.json({ok:true});
 }catch(error){
  console.error("Telegram approval webhook failed",error?.message||error);
  return new Response("Webhook error",{status:500});
 }
}
