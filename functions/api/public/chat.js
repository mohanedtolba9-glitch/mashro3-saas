import {json,fail,body,clean,id} from "../_lib.js";
const hash=async value=>{const b=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value));return [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,"0")).join("");};
async function assistantReply(env,message){
 const q=String(message||"").toLowerCase();
 const terms=q.normalize("NFKC").split(/[^\\p{L}\\p{N}]+/u).filter(x=>x.length>2).slice(0,12);
 if(terms.length){
  const rows=await env.DB.prepare("SELECT title,category,content FROM knowledge_articles WHERE is_published=1 ORDER BY sort_order,updated_at DESC LIMIT 200").all().catch(()=>({results:[]}));
  const ranked=(rows.results||[]).map(a=>{const hay=(a.title+" "+a.category+" "+a.content).toLowerCase();const score=terms.reduce((n,t)=>n+(hay.includes(t)?(a.title.toLowerCase().includes(t)?4:1):0),0);return {...a,score}}).filter(a=>a.score>0).sort((a,b)=>b.score-a.score);
  if(ranked.length&&ranked[0].score>=2)return {message:ranked[0].content.slice(0,1800)+"\\n\\nالمصدر: "+ranked[0].title+"\\nلو محتاج توضيح إضافي، اكتب سؤالك لخدمة العملاء.",escalated:false};
 }
 if(/سعر|اسعار|الاسعار|بكام|اشتراك|باقة|باقات|price|pricing|plan/.test(q)){
  const rows=await env.DB.prepare("SELECT name,monthly_price FROM plans WHERE is_active=1 ORDER BY sort_order").all();
  const prices=(rows.results||[]).map(p=>p.name+": "+Number(p.monthly_price||0)+" جنيه شهريًا").join(" · ");
  return {message:"دي أسعار الباقات المتاحة حاليًا: "+(prices||"تواصل مع خدمة العملاء لمعرفة الأسعار.")+". أول 30 يوم تجربة مجانية للحساب الجديد. لو محتاج ترشيح باقة مناسبة، ابعتلي طبيعة استخدامك.",escalated:false};
 }
 if(/تجرب|مجاني|free|trial|30 يوم/.test(q))return {message:"الحساب الجديد بيبدأ بفترة تجربة مجانية لمدة 30 يومًا، وبعدها بيكون الاشتراك شهريًا حسب الباقة والسعر المخصص للحساب.",escalated:false};
 if(/مميزات|منتج|طلبات|مخزون|تحليلات|ثيم|تصميم|features/.test(q))return {message:"MASHRO3 بيوفر إنشاء متجر إلكتروني، إدارة المنتجات والمخزون والطلبات، متابعة الاشتراك، وإعدادات شكل المتجر. حدود المنتجات والطلبات ومستوى التحليلات والتخصيص بتختلف حسب الباقة.",escalated:false};
 if(/دعم|موظف|خدمة العملاء|بشر|مسؤول|مشكلة في حساب|تحويل/.test(q))return {message:"تمام، سجلت طلبك وحولته لخدمة العملاء. هيراجعوا رسالتك ويردوا عليك في أقرب وقت.",escalated:true};
 return {message:"مش هقدر أأكدلك إجابة دقيقة من المعلومات المتاحة عندي. حولت رسالتك لخدمة العملاء، وهيتم الرد عليك في أقرب وقت.",escalated:true};
}
async function availability(env){
 const rows=await env.DB.prepare("SELECT setting_key,setting_value FROM platform_settings WHERE setting_key IN ('chat_availability','voice_calls_enabled','video_calls_enabled')").all();
 const s=Object.fromEntries((rows.results||[]).map(x=>[x.setting_key,x.setting_value]));
 return {chat_available:s.chat_availability!=="unavailable",voice_calls_enabled:s.voice_calls_enabled==="1",video_calls_enabled:s.video_calls_enabled==="1"};
}
async function getChat(env,chatId,token){
 const row=await env.DB.prepare("SELECT id,guest_name,guest_email,status,needs_human,created_at,updated_at FROM guest_chats WHERE id=? AND guest_token_hash=?").bind(chatId,await hash(token)).first();
 if(!row)return null;
 const msgs=await env.DB.prepare("SELECT sender_type,message,created_at FROM guest_chat_messages WHERE chat_id=? ORDER BY created_at ASC LIMIT 100").bind(chatId).all();
 return {chat:row,messages:msgs.results||[],availability:await availability(env)};
}
export async function onRequestGet({request,env}){
 const u=new URL(request.url),chatId=clean(u.searchParams.get("chat_id"),80),token=clean(u.searchParams.get("token"),100);
 if(!chatId||!token)return fail("Chat session required",401);
 const result=await getChat(env,chatId,token);return result?json(result):fail("Chat session not found",404);
}
export async function onRequestPost({request,env}){
 const d=await body(request);if(!d)return fail("Invalid request");
 if(d.action==="start"){
  const state=await availability(env);if(!state.chat_available)return fail("الإدارة غير متاحة حاليًا. تقدر ترجع تبعت رسالتك لاحقًا.",503);
  const name=clean(d.name,80)||"زائر الموقع",email=clean(d.email,160).toLowerCase(),message=clean(d.message,2000);
  if(message.length<2)return fail("اكتب رسالتك أولًا");
  if(email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return fail("البريد الإلكتروني غير صحيح");
  const chatId=id(),token=crypto.randomUUID()+crypto.randomUUID(),tokenHash=await hash(token);
  await env.DB.prepare("INSERT INTO guest_chats(id,guest_token_hash,guest_name,guest_email,status,needs_human) VALUES(?,?,?,?,'open',0)").bind(chatId,tokenHash,name,email).run();
  await env.DB.prepare("INSERT INTO guest_chat_messages(id,chat_id,sender_type,message) VALUES(?,?,'customer',?)").bind(id(),chatId,message).run();
  const reply=await assistantReply(env,message);
  await env.DB.batch([
   env.DB.prepare("INSERT INTO guest_chat_messages(id,chat_id,sender_type,message) VALUES(?,?,'assistant',?)").bind(id(),chatId,reply.message),
   env.DB.prepare("UPDATE guest_chats SET needs_human=?,status=?,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(reply.escalated?1:0,reply.escalated?"waiting_agent":"open",chatId)
  ]);
  return json({chat_id:chatId,token,reply:reply.message,escalated:reply.escalated},201);
 }
 if(d.action==="reply"){
  const chatId=clean(d.chat_id,80),token=clean(d.token,100),message=clean(d.message,2000);
  if(!chatId||!token||message.length<2)return fail("رسالة أو جلسة المحادثة غير صالحة");
  const state=await availability(env);if(!state.chat_available)return fail("الإدارة غير متاحة حاليًا. تقدر ترجع تبعت رسالتك لاحقًا.",503);
  const chat=await env.DB.prepare("SELECT id FROM guest_chats WHERE id=? AND guest_token_hash=?").bind(chatId,await hash(token)).first();
  if(!chat)return fail("Chat session not found",404);
  await env.DB.prepare("INSERT INTO guest_chat_messages(id,chat_id,sender_type,message) VALUES(?,?,'customer',?)").bind(id(),chatId,message).run();
  const reply=await assistantReply(env,message);
  await env.DB.batch([
   env.DB.prepare("INSERT INTO guest_chat_messages(id,chat_id,sender_type,message) VALUES(?,?,'assistant',?)").bind(id(),chatId,reply.message),
   env.DB.prepare("UPDATE guest_chats SET needs_human=MAX(needs_human,?),status=?,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(reply.escalated?1:0,reply.escalated?"waiting_agent":"open",chatId)
  ]);
  return json({ok:true,reply:reply.message,escalated:reply.escalated});
 }
 return fail("Invalid action");
}