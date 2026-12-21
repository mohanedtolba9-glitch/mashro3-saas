import {json,fail,body,clean,requireAdmin,auditAdmin,notifyCustomer} from "../../_lib.js";

export async function onRequestPatch({request,env,params}) {
  const actor=await requireAdmin(request,env);if(!actor)return fail("Administrator sign-in required",401);
  const d=await body(request);
  if(!d || !["approved","rejected"].includes(d.decision)) return fail("Choose approve or reject");
  const row=await env.DB.prepare("SELECT id,store_id,owner_id,amount_egp,billing_cycle,duration_months,status,coupon_id FROM renewal_requests WHERE id=?").bind(params.id).first();
  if(!row) return fail("Renewal request not found",404);
  if(row.status!=="pending") return fail("This request has already been reviewed",409);
  const now=Date.now();
  if(d.decision==="approved") {
    const store=await env.DB.prepare("SELECT subscription_ends_at,monthly_price_egp FROM stores WHERE id=?").bind(row.store_id).first();
    if(!store) return fail("Store not found",404);
    const start=Math.max(now,Number(store.subscription_ends_at||0));
    const months=Math.max(1,Math.min(12,Number(row.duration_months||1))),end=new Date(start),day=end.getUTCDate();end.setUTCDate(1);end.setUTCMonth(end.getUTCMonth()+months);const last=new Date(Date.UTC(end.getUTCFullYear(),end.getUTCMonth()+1,0)).getUTCDate();end.setUTCDate(Math.min(day,last));
    const endAt=end.getTime(),cycle=row.billing_cycle==="yearly"?"yearly":"monthly";
    await env.DB.batch([
      env.DB.prepare("UPDATE stores SET subscription_started_at=?,subscription_ends_at=?,subscription_cycle=?,subscription_amount_egp=?,status='active' WHERE id=?").bind(start,endAt,cycle,Number(row.amount_egp||store.monthly_price_egp||99),row.store_id),
      env.DB.prepare("UPDATE renewal_requests SET status='approved',decided_at=?,applied_at=? WHERE id=? AND status='pending'").bind(now,now,row.id),
      env.DB.prepare("UPDATE coupon_redemptions SET status='redeemed' WHERE reference_type='renewal' AND reference_id=? AND status='reserved'").bind(row.id),
      env.DB.prepare("INSERT OR IGNORE INTO subscription_invoices(id,store_id,owner_id,amount_egp,description,status,reference_id) VALUES(?,?,?,?,?,'paid',?)").bind(crypto.randomUUID(),row.store_id,row.owner_id,Number(row.amount_egp||0),`تجديد اشتراك · ${cycle} · ${months} شهر`,'renewal:'+row.id),
      env.DB.prepare("DELETE FROM sessions WHERE user_id=?").bind(row.owner_id)
    ]);
    const referralRule=await env.DB.prepare("SELECT setting_value FROM platform_settings WHERE setting_key='automation_referral_rewards'").first().catch(()=>null);
    if(referralRule?.setting_value!=="0"){
      const referral=await env.DB.prepare("SELECT e.id,e.referral_code_id,c.store_id referrer_store_id,c.reward_points,u.id referrer_owner_id FROM referral_events e JOIN referral_codes c ON c.id=e.referral_code_id JOIN stores s ON s.id=c.store_id JOIN users u ON u.id=s.owner_id WHERE e.referred_store_id=? AND e.status='pending' AND c.is_active=1 LIMIT 1").bind(row.store_id).first();
      if(referral){
        const reward=await env.DB.prepare("INSERT OR IGNORE INTO loyalty_ledger(id,store_id,owner_id,points,reason,reference_id) VALUES(?,?,?,?,?,?)").bind(crypto.randomUUID(),referral.referrer_store_id,referral.referrer_owner_id,Number(referral.reward_points||100),"مكافأة إحالة بعد أول تجديد مدفوع","referral:"+referral.id).run();
        if(Number(reward.meta?.changes||0)>0){
          await env.DB.prepare("UPDATE referral_events SET status='rewarded' WHERE id=? AND status='pending'").bind(referral.id).run();
          await notifyCustomer(env,referral.referrer_owner_id,referral.referrer_store_id,"referral","مكافأة إحالة جديدة","تمت إضافة "+Number(referral.reward_points||100)+" نقطة إلى رصيدك بعد تجديد العميل الذي دعوته.",referral.id);
        }
      }
    }
    await notifyCustomer(env,row.owner_id,row.store_id,"subscription","تم تجديد اشتراكك","تم قبول طلب التجديد وتفعيل اشتراكك حتى "+new Date(endAt).toLocaleDateString("ar-EG"),row.id);
    await auditAdmin(env,actor,"renewal_approved","renewal",row.id,{store_id:row.store_id,amount_egp:row.amount_egp,billing_cycle:cycle});
    return json({ok:true,status:"approved",subscription_ends_at:endAt,billing_cycle:cycle,duration_months:months});
  }
  const reason=clean(d.reason,500);
  await env.DB.prepare("UPDATE renewal_requests SET status='rejected',decided_at=? WHERE id=? AND status='pending'").bind(now,row.id).run();
  await env.DB.prepare("UPDATE coupon_redemptions SET status='released' WHERE reference_type='renewal' AND reference_id=? AND status='reserved'").bind(row.id).run();
  await notifyCustomer(env,row.owner_id,row.store_id,"subscription","طلب التجديد مرفوض",reason||"تعذر قبول طلب التجديد. راجع الإدارة لمعرفة التفاصيل.",row.id);
  await auditAdmin(env,actor,"renewal_rejected","renewal",row.id,{store_id:row.store_id,reason});
  return json({ok:true,status:"rejected",reason});
}
