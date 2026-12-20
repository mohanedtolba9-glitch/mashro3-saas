import {json,fail,requireAdmin} from "../../_lib.js";
export async function onRequestPost({request,env}){
 if(!await requireAdmin(request,env))return fail("Administrator sign-in required",401);
 if(!env.TELEGRAM_BOT_TOKEN||!env.TELEGRAM_CHAT_ID||!env.TELEGRAM_WEBHOOK_SECRET)return fail("Telegram is not configured",503);
 const rows=await env.DB.prepare("SELECT r.id,r.current_plan,r.requested_plan,r.created_at,i.amount_egp,s.name store_name,u.name owner_name,u.email owner_email FROM plan_change_requests r JOIN plan_payment_intents i ON i.id=r.id JOIN stores s ON s.id=r.store_id JOIN users u ON u.id=r.owner_id LEFT JOIN telegram_plan_notifications n ON n.intent_id=i.id WHERE r.status='pending' AND i.status='completed' AND n.intent_id IS NULL ORDER BY r.created_at ASC LIMIT 50").all();
 let sent=0;
 const origin=new URL(request.url).origin;
 await fetch("https://api.telegram.org/bot"+env.TELEGRAM_BOT_TOKEN+"/setWebhook",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({url:origin+"/api/telegram-webhook",secret_token:env.TELEGRAM_WEBHOOK_SECRET,allowed_updates:["callback_query","message"],drop_pending_updates:false})});
 for(const row of rows.results||[]){
  const textMessage=[
   "PAID PLAN CHANGE REQUEST",
   "Store: "+row.store_name,
   "Owner: "+row.owner_name,
   "Email: "+row.owner_email,
   "Current plan: "+row.current_plan,
   "Requested plan: "+row.requested_plan,
   "Verified amount: EGP "+row.amount_egp,
   "Payment reference: "+row.id,
   "Request ID: "+row.id,
   "Payment status: VERIFIED",
   "",
   "Choose an action below or reply with: موافقة / رفض"
  ].join("\n");
  const keyboard={inline_keyboard:[[
   {text:"✅ Approve plan change",callback_data:"plan:approve:"+row.id},
   {text:"✖ Reject",callback_data:"plan:reject:"+row.id}
  ]]};
  const response=await fetch("https://api.telegram.org/bot"+env.TELEGRAM_BOT_TOKEN+"/sendMessage",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({chat_id:env.TELEGRAM_CHAT_ID,text:textMessage,reply_markup:keyboard,disable_web_page_preview:true})});
  const result=await response.json().catch(()=>({ok:false}));
  if(!response.ok||!result.ok)continue;
  await env.DB.prepare("INSERT OR IGNORE INTO telegram_plan_notifications(intent_id,telegram_chat_id,telegram_message_id) VALUES(?,?,?)").bind(row.id,String(result.result.chat.id),result.result.message_id).run();
  sent++;
 }
 return json({ok:true,sent});
}
