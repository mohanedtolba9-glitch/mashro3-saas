import {json,fail,body,clean,requireAdmin,auditAdmin,notifyCustomer} from "../../../../_lib.js";
function addBillingPeriod(ts,cycle){const d=new Date(ts),day=d.getUTCDate(),months=cycle==="yearly"?12:1;d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()+months);const last=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate();d.setUTCDate(Math.min(day,last));return d.getTime();}
export async function onRequestPatch({request,env,params}){
 const admin=await requireAdmin(request,env);if(!admin)return fail("Administrator sign-in required",403);
 const d=await body(request);if(!d||!["approved","rejected"].includes(d.decision))return fail("اختر الموافقة أو الرفض");
 const row=await env.DB.prepare("SELECT id,request_type,store_id,owner_id,reason,requested_by_email,status FROM support_owner_action_requests WHERE id=?").bind(params.id).first();
 if(!row)return fail("الطلب غير موجود",404);
 if(row.status!=="pending")return fail("تمت مراجعة هذا الطلب من قبل",409);
 if(String(admin.email||"").toLowerCase()===String(row.requested_by_email||"").toLowerCase())return fail("لا يمكن لمقدم الطلب اعتماد طلبه",403);
 const now=Date.now(),decisionReason=clean(d.reason,1000);
 if(d.decision==="rejected"){
  const result=await env.DB.prepare("UPDATE support_owner_action_requests SET status='rejected',decided_by_email=?,decided_at=?,decision_reason=? WHERE id=? AND status='pending' AND applied_at IS NULL").bind(admin.email,now,decisionReason,params.id).run();
  if(!result.meta?.changes)return fail("تمت مراجعة الطلب بالفعل",409);
  await auditAdmin(env,admin,"support_owner_request_rejected","support_request",params.id,{store_id:row.store_id,request_type:row.request_type,requested_by:row.requested_by_email,reason:decisionReason});
  return json({ok:true,status:"rejected"});
 }
 const store=await env.DB.prepare("SELECT id,owner_id,status,subscription_ends_at,monthly_price_egp,subscription_cycle,subscription_amount_egp FROM stores WHERE id=? AND owner_id=?").bind(row.store_id,row.owner_id).first();
 if(!store)return fail("الحساب المستهدف لم يعد متاحًا",404);
 const actionAt=now;
 const cycle=store.subscription_cycle==="yearly"?"yearly":"monthly";
 const endAt=row.request_type==="renew_subscription"?addBillingPeriod(Math.max(now,Number(store.subscription_ends_at||0)),cycle):null;
 const statements=[
  env.DB.prepare("UPDATE support_owner_action_requests SET status='approved',decided_by_email=?,decided_at=?,decision_reason='' WHERE id=? AND status='pending' AND applied_at IS NULL").bind(admin.email,actionAt,params.id),
  row.request_type==="suspend_account"
   ?env.DB.prepare("UPDATE stores SET status='suspended' WHERE id=? AND owner_id=? AND EXISTS(SELECT 1 FROM support_owner_action_requests WHERE id=? AND status='approved' AND decided_by_email=? AND applied_at IS NULL)").bind(row.store_id,row.owner_id,params.id,admin.email)
   :env.DB.prepare("UPDATE stores SET subscription_started_at=?,subscription_ends_at=?,subscription_cycle=?,subscription_amount_egp=COALESCE(subscription_amount_egp,monthly_price_egp,99),status='active' WHERE id=? AND owner_id=? AND EXISTS(SELECT 1 FROM support_owner_action_requests WHERE id=? AND status='approved' AND decided_by_email=? AND applied_at IS NULL)").bind(Math.max(now,Number(store.subscription_ends_at||0)),endAt,cycle,row.store_id,row.owner_id,params.id,admin.email),
  env.DB.prepare("DELETE FROM sessions WHERE user_id=? AND EXISTS(SELECT 1 FROM support_owner_action_requests WHERE id=? AND status='approved' AND decided_by_email=? AND applied_at IS NULL)").bind(row.owner_id,params.id,admin.email),
  env.DB.prepare("UPDATE support_owner_action_requests SET applied_at=CURRENT_TIMESTAMP WHERE id=? AND status='approved' AND decided_by_email=? AND applied_at IS NULL").bind(params.id,admin.email)
 ];
 try{
  const results=await env.DB.batch(statements);
  if(!Number(results[0]?.meta?.changes)||!Number(results[1]?.meta?.changes)||!Number(results[3]?.meta?.changes))return fail("تعذر تنفيذ الطلب؛ ربما تمت مراجعته بالفعل",409);
 }catch(error){console.error("Support owner request approval failed",error?.message||error);return fail("تعذر تنفيذ الموافقة. لم يتم اعتماد الطلب.",500)}
 await auditAdmin(env,admin,"support_owner_request_approved","support_request",params.id,{store_id:row.store_id,request_type:row.request_type,requested_by:row.requested_by_email,applied_at:now});
 await notifyCustomer(env,row.owner_id,row.store_id,"subscription",row.request_type==="suspend_account"?"تحديث بخصوص حسابك":"تم تجديد اشتراكك",row.request_type==="suspend_account"?"تم إيقاف الحساب بعد مراجعة الإدارة.":"تم قبول طلب تجديد الباقة وتحديث موعد الانتهاء.",params.id);
 return json({ok:true,status:"approved",applied:true,subscription_ends_at:endAt});
}
