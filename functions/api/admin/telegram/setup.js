import {json,fail,requireAdmin,getTelegramToken} from "../../_lib.js";
export async function onRequestPost({request,env}){
 if(!await requireAdmin(request,env))return fail("Administrator sign-in required",401);
 const botToken=await getTelegramToken(env);
 if(!botToken||!env.TELEGRAM_CHAT_ID||!env.TELEGRAM_WEBHOOK_SECRET)return fail("Connect a Telegram bot and configure TELEGRAM_CHAT_ID plus TELEGRAM_WEBHOOK_SECRET in Cloudflare first.",503);
 const secret=String(env.TELEGRAM_WEBHOOK_SECRET);
 if(!/^[A-Za-z0-9_-]{1,256}$/.test(secret))return fail("TELEGRAM_WEBHOOK_SECRET must contain 1–256 letters, numbers, underscores or hyphens.",400);
 const origin=new URL(request.url).origin;
 const response=await fetch("https://api.telegram.org/bot"+botToken+"/setWebhook",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({url:origin+"/api/telegram-webhook",secret_token:secret,allowed_updates:["callback_query","message"],drop_pending_updates:false})});
 const result=await response.json();
 if(!response.ok||!result.ok)return fail("Telegram could not set the webhook: "+String(result.description||"unknown error"),502);
 return json({ok:true,webhook_url:origin+"/api/telegram-webhook",description:result.description||"Webhook configured"});
}
