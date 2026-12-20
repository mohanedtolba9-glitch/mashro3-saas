import {json,fail,telegram,ensureAdminAccount} from "../../../_lib.js";
async function hash(v){const b=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(String(v)));return [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,"0")).join("")}
export async function onRequestPost({request,env}){
 const account=await ensureAdminAccount(env);
 if(!account||!env.TELEGRAM_BOT_TOKEN||!env.TELEGRAM_CHAT_ID)return fail("استعادة الحساب غير مهيأة. راجع إعدادات البوت.",503);
 const now=Date.now(),old=await env.DB.prepare("SELECT created_at FROM admin_recovery_codes WHERE id='primary'").first();
 if(old&&now-Number(old.created_at)<60000)return fail("استنى دقيقة قبل طلب كود جديد.",429);
 const code=String(crypto.getRandomValues(new Uint32Array(1))[0]%1000000).padStart(6,"0");
 await env.DB.prepare("INSERT INTO admin_recovery_codes(id,code_hash,expires_at,attempts,created_at) VALUES('primary',?,?,0,?) ON CONFLICT(id) DO UPDATE SET code_hash=excluded.code_hash,expires_at=excluded.expires_at,attempts=0,created_at=excluded.created_at").bind(await hash(code),now+5*60*1000,now).run();
 const sent=await telegram(env,"🔐 كود استعادة إدارة MASHRO3: "+code+"\nصالح لمدة 5 دقائق ولمرة واحدة. لا تشاركه مع أي شخص.");
 if(!sent){await env.DB.prepare("DELETE FROM admin_recovery_codes WHERE id='primary'").run();return fail("تعذر إرسال الكود إلى تيليجرام. راجع TELEGRAM_BOT_TOKEN و TELEGRAM_CHAT_ID.",503)}
 return json({ok:true,message:"تم إرسال كود الاستعادة إلى تيليجرام."});
}
