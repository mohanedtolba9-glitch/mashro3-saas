export async function onRequestPost({request,env}){
 try{
  const secret=request.headers.get("X-Telegram-Bot-Api-Secret-Token");
  if(!env.TELEGRAM_WEBHOOK_SECRET||secret!==env.TELEGRAM_WEBHOOK_SECRET||!env.DB||!env.TELEGRAM_BOT_TOKEN||!env.TELEGRAM_CHAT_ID)return new Response("Forbidden",{status:403});
  const update=await request.json();const q=update.callback_query;
  if(!q||!q.data)return Response.json({ok:true});
  const chatId=String(q.message?.chat?.id||"");
  const senderId=String(q.from?.id||"");
  // The bot is configured for the administrator's private chat; both IDs must match.
  if(chatId!==String(env.TELEGRAM_CHAT_ID)||senderId!==String(env.TELEGRAM_CHAT_ID)){
   await fetch("https://api.telegram.org/bot"+env.TELEGRAM_BOT_TOKEN+"/answerCallbackQuery",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({callback_query_id:q.id,text:"Not authorized",show_alert:true})});
   return Response.json({ok:true});
  }
  const match=/^renew:(approve|reject):([0-9a-f-]{36})$/i.exec(q.data);
  if(!match)return Response.json({ok:true});
  const decision=match[1],requestId=match[2];
  const renewal=await env.DB.prepare("SELECT r.id,r.store_id,r.amount_egp,r.status,s.name store_name FROM renewal_requests r JOIN stores s ON s.id=r.store_id WHERE r.id=?").bind(requestId).first();
  if(!renewal){await fetch("https://api.telegram.org/bot"+env.TELEGRAM_BOT_TOKEN+"/answerCallbackQuery",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({callback_query_id:q.id,text:"Request not found",show_alert:true})});return Response.json({ok:true});}
  if(renewal.status!=="pending"){await fetch("https://api.telegram.org/bot"+env.TELEGRAM_BOT_TOKEN+"/answerCallbackQuery",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({callback_query_id:q.id,text:"Already reviewed",show_alert:true})});return Response.json({ok:true});}
  const now=Date.now();
  if(decision==="approve"){
   await env.DB.batch([
    env.DB.prepare("UPDATE renewal_requests SET status='approved',decided_at=? WHERE id=? AND status='pending' AND applied_at IS NULL").bind(now,requestId),
    env.DB.prepare("UPDATE stores SET subscription_started_at=MAX(?,COALESCE(subscription_ends_at,0)),subscription_ends_at=MAX(?,COALESCE(subscription_ends_at,0))+2592000000,status='active' WHERE id=(SELECT store_id FROM renewal_requests WHERE id=? AND status='approved' AND applied_at IS NULL)").bind(now,now,requestId),
    env.DB.prepare("UPDATE renewal_requests SET applied_at=? WHERE id=? AND status='approved' AND applied_at IS NULL").bind(now,requestId)
   ]);
  }else{
   await env.DB.prepare("UPDATE renewal_requests SET status='rejected',decided_at=? WHERE id=? AND status='pending'").bind(now,requestId).run();
  }
  const latest=await env.DB.prepare("SELECT status,applied_at FROM renewal_requests WHERE id=?").bind(requestId).first();
  const accepted=latest?.status==="approved"&&latest?.applied_at!==null;
  const answer=decision==="approve"&&accepted?"Payment accepted. Subscription renewed for 30 days.":decision==="reject"&&latest?.status==="rejected"?"Payment request rejected.":"This request has already been processed.";
  await fetch("https://api.telegram.org/bot"+env.TELEGRAM_BOT_TOKEN+"/answerCallbackQuery",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({callback_query_id:q.id,text:answer,show_alert:false})});
  const finalText=decision==="approve"&&accepted?"APPROVED · SUBSCRIPTION RENEWED 30 DAYS":"REJECTED · CONTACT THE CUSTOMER IF NEEDED";
  await fetch("https://api.telegram.org/bot"+env.TELEGRAM_BOT_TOKEN+"/editMessageText",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({chat_id:chatId,message_id:q.message.message_id,text:q.message.text+"\n\n"+finalText,reply_markup:{inline_keyboard:[]}})});
  return Response.json({ok:true});
 }catch(e){console.error("Telegram renewal webhook failed",e?.message||e);return new Response("Webhook error",{status:500});}
}
