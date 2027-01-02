import {json,fail,body,clean,id,slugify,transliterateSlug,passwordRecord,createSession,isAdminEmail,notifyCustomer,activeDeviceBan,emailConfigured} from "../_lib.js";
import {recordAcquisitionEvent} from "../_analytics.js";
import {freeTierStatus,freeTierClosedMessage} from "../_free-tier.js";
import {validEmail} from "../_email.js";
import {evaluatePassword,MIN_PASSWORD_LENGTH} from "../_password-strength.js";
import {generateCode,hashCode,CODE_TTL_MS,enforceRateLimit,tooManyRequests,requestIp,verificationEmail,existingAccountEmail,deliver} from "../_otp.js";

const CHECK_INBOX="اتعمل الحساب. بعتنالك كود تأكيد على البريد — اكتبه في الصفحة اللي جاية. الكود صالح 15 دقيقة.";

/* The code is stored before the response goes out, and the mail leaves in the background when the
 * runtime lets us defer it. A signup used to wait on the SMTP round trip - nineteen seconds on the
 * live site - which is long enough to lose the person. When there is nothing to defer with (unit
 * tests, or a runtime without waitUntil) the send is awaited so a failure is still reported. */
async function issueVerificationCode(env,userId,email,name,defer){
  const code=generateCode();
  const expires=Date.now()+CODE_TTL_MS;
  await env.DB.prepare("INSERT INTO pending_email_verifications(user_id,code_hash,expires_at,attempts,created_at) VALUES(?,?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET code_hash=excluded.code_hash,expires_at=excluded.expires_at,attempts=0,created_at=excluded.created_at")
    .bind(userId,await hashCode(env,"verify",email,code),expires,0,Date.now()).run();
  const message=verificationEmail({name,code,minutes:Math.round(CODE_TTL_MS/60000)});
  if(typeof defer==="function"){
    defer(deliver(env,email,message).catch(error=>console.error("BAYNZO verification mail failed:",error?.message||error)));
    return {deferred:true};
  }
  await deliver(env,email,message);
  return {deferred:false};
}


/* A store name is what the merchant typed. The default suffix is a convenience for a
   name that has no word for "store" in it, never a second copy of one: an account
   called "Demo Store" must not become "Demo Store Store". */
function storeName(value){
 const name=String(value||"").trim();
 if(!name)return "My Store";
 /* An Arabic name is the name. Appending an English "Store" to it produced
    "متجر فحص ٢٦ Store" on the storefront and in every notification. */
 if(/[\u0600-\u06FF]/.test(name))return name;
 return /(^|\s)store$/i.test(name)?name:(name+" Store");
}
export async function onRequestPost({request,env,waitUntil}) {
  const data=await body(request);if(!data)return fail("بيانات غير صالحة");
  const name=clean(data.name,80),email=clean(data.email,190).toLowerCase(),password=String(data.password||"");
  if(name.length<2)return fail("اكتب اسم المتجر أو اسمك (حرفين على الأقل).");
  if(!validEmail(email))return fail("اكتب بريد إلكتروني صحيح.");
  /* The same rule the sign-up field measures against, from the same file. */
  if(!evaluatePassword(password,{minLength:MIN_PASSWORD_LENGTH}).meetsMinimum)return fail("كلمة المرور لازم 8 حروف أو أرقام على الأقل.");
  if(await isAdminEmail(email,env))return fail("البريد ده محجوز لإدارة المنصة.",403,"email_reserved");
  const blockedDevice=await activeDeviceBan(request,env);
  if(blockedDevice)return fail("هذا الجهاز محظور من إنشاء حسابات أو الوصول للمنصة. السبب: "+blockedDevice.reason,403,"device_banned");

  const mail=emailConfigured(env),origin=new URL(request.url).origin;
  if(mail){
    const limit=await enforceRateLimit(env,{profile:"signup",email,ip:requestIp(request)});
    if(!limit.allowed)return fail(tooManyRequests(limit.retry_after_seconds).error,429,"rate_limited");
  }

  const existing=await env.DB.prepare("SELECT id,name FROM users WHERE email=?").bind(email).first();
  if(existing){
    // Never say whether the address is registered: the answer is the same as a
    // fresh signup, and the mailbox owner gets a mail that explains what to do.
    if(mail){
      try{
        const pending=await env.DB.prepare("SELECT user_id FROM pending_email_verifications WHERE user_id=?").bind(existing.id).first();
        if(pending)await issueVerificationCode(env,existing.id,email,existing.name,waitUntil);
        else await deliver(env,email,existingAccountEmail({name:existing.name,origin}));
      }catch(error){console.error("BAYNZO signup notice failed:",error?.message||error);}
      return json({ok:true,verification_required:true,email,message:CHECK_INBOX});
    }
    return fail("البريد ده مسجل عندنا بالفعل. سجّل الدخول أو استخدم «نسيت كلمة المرور».",409,"email_taken");
  }

  const referralCode=clean(data.referral_code,32).toUpperCase().replace(/\s+/g,"");
  const userId=id(),storeId=id(),now=Date.now();let base=slugify(name)||transliterateSlug(name)||("store-"+storeId.replace(/-/g,"").slice(0,6));let slug=base;
  const freeTier=await freeTierStatus(env);
  if(!freeTier.open){
    const paid=await env.DB.prepare("SELECT code,name,is_active,sort_order,one_time_price FROM plans WHERE is_active=1 ORDER BY sort_order ASC").all().catch(()=>({results:[]}));
    return fail(freeTierClosedMessage(paid.results||[]),409);
  }
  try{
    const referral=referralCode?await env.DB.prepare("SELECT id,store_id FROM referral_codes WHERE code=? AND is_active=1").bind(referralCode).first():null;
    if(referralCode&&!referral)return fail("كود الإحالة غير صحيح أو غير نشط",400,"invalid_referral");
    const ownReferralCode="KHO"+storeId.replace(/-/g,"").slice(0,8).toUpperCase();
    for(let n=2;await env.DB.prepare("SELECT id FROM stores WHERE slug=?").bind(slug).first();n++)slug=`${base}-${n}`;
    const record=await passwordRecord(password);
    await env.DB.batch([
      env.DB.prepare("INSERT INTO users(id,name,email,password_hash) VALUES(?,?,?,?)").bind(userId,name,email,record),
      env.DB.prepare("INSERT INTO stores(id,owner_id,name,slug,plan,subscription_started_at,subscription_ends_at,monthly_price_egp,subscription_amount_egp) VALUES(?,?,?,?,?,?,?,?,?)").bind(storeId,userId,storeName(name),slug,"free",now,null,0,0),
      env.DB.prepare("INSERT INTO referral_codes(id,store_id,code,reward_points) VALUES(?,?,?,100)").bind(id(),storeId,ownReferralCode),
      ...(referral?[env.DB.prepare("INSERT INTO referral_events(id,referral_code_id,referred_email,referred_store_id,status) VALUES(?,?,?,?,'pending')").bind(id(),referral.id,email,storeId)]:[])
    ]);
    await recordAcquisitionEvent(request,env,"account_created","/register");
    const welcome=await env.DB.prepare("SELECT setting_value FROM platform_settings WHERE setting_key='automation_welcome_notification'").first().catch(()=>null);
    if(welcome?.setting_value!=="0")await notifyCustomer(env,userId,storeId,"welcome","أهلًا بيك في BAYNZO","حسابك جاهز! ابدأ بإضافة منتجاتك وتجهيز واجهة متجرك.","onboarding");
    if(mail){
      try{await issueVerificationCode(env,userId,email,name,waitUntil);}
      catch(error){
        console.error("BAYNZO verification mail failed:",error?.message||error);
        return fail("اتعمل الحساب بس مقدرناش نبعت الكود دلوقتي. جرّب «إعادة إرسال الكود» بعد شوية.",503,"email_send_failed");
      }
      return json({ok:true,verification_required:true,email,message:CHECK_INBOX});
    }
    return new Response(JSON.stringify({ok:true}),{headers:{"Content-Type":"application/json","Set-Cookie":await createSession(userId,env,request)}});
  }catch(e){
    console.error("MASHRO3 registration failed:",e?.message||e);
    if(String(e?.message||"").includes("users.email"))return fail("البريد ده مسجل عندنا بالفعل. سجّل الدخول أو استخدم «نسيت كلمة المرور».",409,"email_taken");
    if(String(e?.message||"").includes("stores.slug"))return fail("مقدرناش نحجز رابط المتجر. جرّب تاني.",409,"slug_taken");
    return fail("مقدرناش نعمل الحساب. جرّب تاني.",500,"registration_failed");
  }
}
