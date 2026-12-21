import {json,fail,body,clean,requireAdmin,getTelegramToken,saveTelegramToken,clearTelegramToken,auditAdmin} from "../../_lib.js";
async function telegramGetMe(token){
 const response=await fetch("https://api.telegram.org/bot"+token+"/getMe",{headers:{"Cache-Control":"no-store"}});
 const data=await response.json().catch(()=>({ok:false}));
 if(!response.ok||!data.ok)throw new Error(data.description||"Telegram rejected this bot token.");
 return data.result;
}
export async function onRequestGet({request,env}){
 if(!await requireAdmin(request,env))return fail("Administrator sign-in required",401);
 const token=await getTelegramToken(env);
 if(!token)return json({connected:false,managed_by_environment:false});
 try{const bot=await telegramGetMe(token);return json({connected:true,username:bot.username||"",first_name:bot.first_name||"",managed_by_environment:!!env.TELEGRAM_BOT_TOKEN});}
 catch{return json({connected:false,managed_by_environment:!!env.TELEGRAM_BOT_TOKEN});}
}
export async function onRequestPost({request,env}){
 const actor=await requireAdmin(request,env);if(!actor)return fail("Administrator sign-in required",401);
 if(env.TELEGRAM_BOT_TOKEN)return fail("A bot token is already managed as a Cloudflare secret. Remove that secret before replacing it here.",409);
 if(!env.TELEGRAM_WEBHOOK_SECRET)return fail("Configure TELEGRAM_WEBHOOK_SECRET in Cloudflare before connecting a bot.",503);
 const d=await body(request);if(!d)return fail("Invalid request");
 const token=clean(d.token,256);
 if(!/^\d{6,}:[A-Za-z0-9_-]{20,}$/.test(token))return fail("Enter a valid Telegram bot token.");
 try{
  const bot=await telegramGetMe(token);
  await saveTelegramToken(env,token);
  await auditAdmin(env,actor,"telegram_bot_connected","integration",bot.username||"telegram");
  return json({ok:true,connected:true,username:bot.username||"",first_name:bot.first_name||""});
 }catch(error){return fail(error.message||"Unable to verify Telegram bot token.",400);}
}
export async function onRequestDelete({request,env}){
 const actor=await requireAdmin(request,env);if(!actor)return fail("Administrator sign-in required",401);
 if(!await clearTelegramToken(env))return fail("The bot token is managed by Cloudflare and cannot be removed from this page.",409);
 await auditAdmin(env,actor,"telegram_bot_disconnected","integration","telegram");
 return json({ok:true,connected:false});
}
