import {json,fail,body,clean,requireAdmin,getTelegramToken,saveTelegramToken,clearTelegramToken,auditAdmin} from "../../_lib.js";
async function telegramGetMe(token){
 const response=await fetch("https://api.telegram.org/bot"+token+"/getMe",{headers:{"Cache-Control":"no-store"}});
 const data=await response.json().catch(()=>({ok:false}));
 if(!response.ok||!data.ok)throw new Error(data.description||"Telegram rejected this bot token.");
 return data.result;
}
export async function onRequestGet({request,env}){
 if(!await requireAdmin(request,env))return fail("لازم تسجيل دخول الأدمن الأول.",401);
 const token=await getTelegramToken(env);
 if(!token)return json({connected:false,managed_by_environment:false});
 try{const bot=await telegramGetMe(token);return json({connected:true,username:bot.username||"",first_name:bot.first_name||"",managed_by_environment:!!env.TELEGRAM_BOT_TOKEN});}
 catch{return json({connected:false,managed_by_environment:!!env.TELEGRAM_BOT_TOKEN});}
}
export async function onRequestPost({request,env}){
 const actor=await requireAdmin(request,env);if(!actor)return fail("لازم تسجيل دخول الأدمن الأول.",401);
 if(env.TELEGRAM_BOT_TOKEN)return fail("في توكن بوت محفوظ كـ Secret في Cloudflare. امسح الـSecret ده الأول قبل ما تحط توكن جديد هنا.",409);
 if(!env.TELEGRAM_WEBHOOK_SECRET)return fail("ظبّط TELEGRAM_WEBHOOK_SECRET في Cloudflare قبل ما توصّل البوت.",503);
 const d=await body(request);if(!d)return fail("الطلب غير صالح.");
 const token=clean(d.token,256);
 if(!/^\d{6,}:[A-Za-z0-9_-]{20,}$/.test(token))return fail("اكتب توكن بوت تيليجرام صحيح.");
 try{
  const bot=await telegramGetMe(token);
  await saveTelegramToken(env,token);
  await auditAdmin(env,actor,"telegram_bot_connected","integration",bot.username||"telegram");
  return json({ok:true,connected:true,username:bot.username||"",first_name:bot.first_name||""});
 }catch(error){return fail(error.message||"Unable to verify Telegram bot token.",400);}
}
export async function onRequestDelete({request,env}){
 const actor=await requireAdmin(request,env);if(!actor)return fail("لازم تسجيل دخول الأدمن الأول.",401);
 if(!await clearTelegramToken(env))return fail("توكن البوت محفوظ في Cloudflare ومينفعش يتمسح من الصفحة دي.",409);
 await auditAdmin(env,actor,"telegram_bot_disconnected","integration","telegram");
 return json({ok:true,connected:false});
}
