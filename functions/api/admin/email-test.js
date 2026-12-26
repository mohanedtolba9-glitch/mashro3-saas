import {json,fail,body,clean,requireAdmin,auditAdmin,emailConfigured,sendEmail,senderIdentity} from "../_lib.js";
import {validEmail} from "../_email.js";

/* One place to prove the mail transport works after a secret is pasted:
   the administrator asks for a test message and gets the transport name back. */
export async function onRequestPost({request,env}){
 const actor=await requireAdmin(request,env);if(!actor)return fail("مطلوب تسجيل دخول الإدارة",401,"admin_required");
 if(!emailConfigured(env))return fail("إرسال البريد مش متظبط: مفيش مزوّد أو سر متسجل.",503,"email_not_configured");
 const d=await body(request);const to=clean(d?.to||actor.email,190).toLowerCase();
 if(!validEmail(to))return fail("اكتب بريد صحيح للاختبار.",400,"invalid_input");
 const identity=senderIdentity(env);
 try{
  const result=await sendEmail(env,{
   to,
   subject:"اختبار إرسال البريد من BAYNZO",
   text:"الرسالة دي للتأكد إن إرسال البريد شغال من "+identity.email+" باسم "+identity.name+".\nلو وصلتك، الإعداد سليم.",
   html:'<div dir="rtl" style="font-family:Tahoma,Arial,sans-serif;background:#0b0b0c;color:#f4f1ea;padding:24px;border-radius:14px"><div style="color:#c8a45c;letter-spacing:3px;font-size:12px">BAYNZO</div><h2>إرسال البريد شغال</h2><p>الرسالة دي للتأكد إن الإرسال من <b dir="ltr">'+identity.email+'</b> باسم <b>'+identity.name+'</b> شغال.</p></div>'
  });
  await auditAdmin(env,actor,"email_test_sent","settings","email",{to,driver:result.driver});
  return json({ok:true,driver:result.driver,to,from:identity.email});
 }catch(error){
  console.error("BAYNZO email test failed:",error?.message||error);
  return fail("الإرسال فشل: "+String(error?.message||error),502,"email_send_failed");
 }
}
