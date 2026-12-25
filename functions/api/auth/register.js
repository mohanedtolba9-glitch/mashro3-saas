import {json,fail,body,clean,id,slugify,passwordRecord,createSession,isAdminEmail,notifyCustomer,activeDeviceBan,baynzoMailerReady,sendBaynzoEmail} from "../_lib.js";
export async function onRequestPost({request,env}) {
  const data=await body(request);if(!data)return fail("Invalid data");
  const name=clean(data.name,80),email=clean(data.email,190).toLowerCase(),password=String(data.password||"");
  if(name.length<2||! /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||password.length<8)return fail("Enter a valid name, email address and password of at least 8 characters");
  if(await isAdminEmail(email,env))return fail("This email is reserved for platform administration",403);
  const blockedDevice=await activeDeviceBan(request,env);if(blockedDevice)return fail("هذا الجهاز محظور من إنشاء حسابات أو الوصول للمنصة. السبب: "+blockedDevice.reason,403);
  const referralCode=clean(data.referral_code,32).toUpperCase().replace(/\s+/g,"");
  const userId=id(),storeId=id(),now=Date.now();let base=slugify(name)||"my-store";let slug=base;
  try{
    const exists=await env.DB.prepare("SELECT id FROM users WHERE email=?").bind(email).first();if(exists)return fail("This email is already registered",409);
    const referral=referralCode?await env.DB.prepare("SELECT id,store_id FROM referral_codes WHERE code=? AND is_active=1").bind(referralCode).first():null;
    if(referralCode&&!referral)return fail("كود الإحالة غير صحيح أو غير نشط",400);
    const ownReferralCode="KHO"+storeId.replace(/-/g,"").slice(0,8).toUpperCase();
    for(let n=2;await env.DB.prepare("SELECT id FROM stores WHERE slug=?").bind(slug).first();n++)slug=`${base}-${n}`;
    const record=await passwordRecord(password);
    await env.DB.batch([
      env.DB.prepare("INSERT INTO users(id,name,email,password_hash) VALUES(?,?,?,?)").bind(userId,name,email,record),
      env.DB.prepare("INSERT INTO stores(id,owner_id,name,slug,plan,subscription_started_at,subscription_ends_at,monthly_price_egp,subscription_amount_egp) VALUES(?,?,?,?,?,?,?,?,?)").bind(storeId,userId,`${name} Store`,slug,"free",now,now+30*24*60*60*1000,99,99),
      env.DB.prepare("INSERT INTO referral_codes(id,store_id,code,reward_points) VALUES(?,?,?,100)").bind(id(),storeId,ownReferralCode),
      ...(referral?[env.DB.prepare("INSERT INTO referral_events(id,referral_code_id,referred_email,referred_store_id,status) VALUES(?,?,?,?,'pending')").bind(id(),referral.id,email,storeId)]:[])
    ]);
    if(baynzoMailerReady(env)){
      const code=String(crypto.getRandomValues(new Uint32Array(1))[0]%1000000).padStart(6,"0");
      const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(code));
      const codeHash=[...new Uint8Array(digest)].map(x=>x.toString(16).padStart(2,"0")).join("");
      await env.DB.prepare("INSERT INTO pending_email_verifications(user_id,code_hash,expires_at,attempts,created_at) VALUES(?,?,?,?,?)").bind(userId,codeHash,Date.now()+15*60*1000,0,Date.now()).run();
      const safeName=name.replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
      await sendBaynzoEmail(env,email,"Confirm your BAYNZO account",`Welcome to BAYNZO, ${name}. Your verification code is ${code}. It expires in 15 minutes.`,`<p>Welcome to BAYNZO, ${safeName}.</p><p>Your verification code:</p><h2 style="letter-spacing:6px">${code}</h2><p>This code expires in 15 minutes.</p>`);
    }
    const analyticsSession=String(request.headers.get("X-BAYNZO-ANALYTICS-SESSION")||"").slice(0,64);
    if(/^[a-zA-Z0-9_-]{16,64}$/.test(analyticsSession)){
      const analyticsSource=String(request.headers.get("X-BAYNZO-ANALYTICS-SOURCE")||"direct").slice(0,80);
      const analyticsMedium=String(request.headers.get("X-BAYNZO-ANALYTICS-MEDIUM")||"").slice(0,80);
      const analyticsCampaign=String(request.headers.get("X-BAYNZO-ANALYTICS-CAMPAIGN")||"").slice(0,120);
      const analyticsReferrer=String(request.headers.get("X-BAYNZO-ANALYTICS-REFERRER")||"").slice(0,120);
      await env.DB.prepare("INSERT OR IGNORE INTO platform_analytics_events(id,session_id,event_type,page_path,source,medium,campaign,referrer_host) VALUES(?,?,'signup_completed','/register',?,?,?,?)")
        .bind(id(),analyticsSession,analyticsSource,analyticsMedium,analyticsCampaign,analyticsReferrer).run().catch(e=>console.warn("Analytics signup event skipped:",e?.message||e));
    }
    const welcome=await env.DB.prepare("SELECT setting_value FROM platform_settings WHERE setting_key='automation_welcome_notification'").first().catch(()=>null);
    if(welcome?.setting_value!=="0")await notifyCustomer(env,userId,storeId,"welcome","أهلًا بيك في MASHRO3","حسابك جاهز! ابدأ بإضافة منتجاتك وتجهيز واجهة متجرك.","onboarding");
    if(baynzoMailerReady(env))return json({ok:true,verification_required:true,email,message:"Check your inbox for a 6-digit verification code."});
    return new Response(JSON.stringify({ok:true}),{headers:{"Content-Type":"application/json","Set-Cookie":await createSession(userId,env,request)}});
  }catch(e){console.error("MASHRO3 registration failed:",e?.message||e);if(String(e?.message||"").includes("users.email"))return fail("This email is already registered",409);if(String(e?.message||"").includes("stores.slug"))return fail("Could not reserve a store address. Please try again.",409);return fail("Could not create the account. Please try again.",500)}
}
