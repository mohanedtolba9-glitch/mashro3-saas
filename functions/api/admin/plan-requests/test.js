import {json,fail,requireAdmin,id,passwordRecord,auditAdmin} from "../../_lib.js";

export async function onRequestPost({request,env}) {
 const actor=await requireAdmin(request,env);
 if(!actor)return fail("Administrator sign-in required",401);
 const plan=await env.DB.prepare("SELECT code,name,monthly_price FROM plans WHERE code='starter' AND is_active=1").first();
 if(!plan||!Number.isSafeInteger(Number(plan.monthly_price))||Number(plan.monthly_price)<=0)return fail("The paid Starter plan is unavailable for the test",409);
 const userId=id(),storeId=id(),intentId=id(),now=Date.now();
 const suffix=userId.replace(/-/g,"").slice(0,10);
 const email="payment-test-"+suffix+"@example.invalid";
 const storeName="BAYNZO TEST · "+suffix;
 const slug="baynzo-payment-test-"+suffix;
 const password=await passwordRecord("TEST-ONLY-"+id());
 try {
  await env.DB.batch([
   env.DB.prepare("INSERT INTO users(id,name,email,password_hash) VALUES(?,?,?,?)").bind(userId,"BAYNZO Payment Test",email,password),
   env.DB.prepare("INSERT INTO stores(id,owner_id,name,slug,plan,subscription_started_at,subscription_ends_at,monthly_price_egp,subscription_amount_egp) VALUES(?,?,?,?,?,?,?,?,?)").bind(storeId,userId,storeName,slug,"free",now,now+30*86400000,99,99),
   env.DB.prepare("INSERT INTO plan_payment_intents(id,store_id,owner_id,current_plan,requested_plan,amount_egp,billing_cycle,duration_months,status,completed_at) VALUES(?,?,?,?,?,?,?,1,'completed',?)").bind(intentId,storeId,userId,"free",plan.code,Number(plan.monthly_price),"monthly",now),
   env.DB.prepare("INSERT INTO plan_change_requests(id,store_id,owner_id,current_plan,requested_plan,billing_cycle,duration_months,customer_note) VALUES(?,?,?,?,?,?,1,?)").bind(intentId,storeId,userId,"free",plan.code,"monthly","BAYNZO_TEST: synthetic verified payment; no money was received.")
  ]);
 } catch(e) {
  await env.DB.prepare("DELETE FROM users WHERE id=?").bind(userId).run().catch(()=>null);
  return fail("Could not create the isolated test request: "+String(e?.message||e).slice(0,180),500);
 }
 await auditAdmin(env,actor,"payment_test_created","plan_request",intentId,{store_id:storeId,test:true});
 return json({ok:true,test:true,request_id:intentId,store_name:storeName,email,plan:plan.code,amount_egp:Number(plan.monthly_price),message:"Test-only request created. No payment was received."},201);
}

/* Remove the synthetic test stores this endpoint creates.
 *
 * Every call above leaves a real merchant row, store, plan intent and change request
 * behind, so repeated checks pile up stores that look like customers. Cleanup is
 * limited to the exact test identity this endpoint mints ("payment-test-*@example.invalid"
 * with a "BAYNZO TEST ·" store) and needs the confirmation word, so it can never reach a
 * real merchant. Deleting the user cascades the store, its products and its orders.
 */
export async function onRequestDelete({request,env}) {
 const actor=await requireAdmin(request,env);
 if(!actor)return fail("Administrator sign-in required",401);
 const confirm=String(new URL(request.url).searchParams.get("confirm")||"");
 if(confirm!=="BAYNZO_TEST_CLEANUP")return fail("Confirm the cleanup with confirm=BAYNZO_TEST_CLEANUP",409);
 const rows=await env.DB.prepare("SELECT u.id FROM users u WHERE u.email LIKE 'payment-test-%@example.invalid' AND EXISTS (SELECT 1 FROM stores s WHERE s.owner_id=u.id AND s.name LIKE 'BAYNZO TEST %')").all();
 const ids=(rows.results||[]).map(row=>row.id);
 for(const userId of ids){
  await env.DB.prepare("DELETE FROM plan_change_requests WHERE owner_id=?").bind(userId).run().catch(()=>null);
  await env.DB.prepare("DELETE FROM plan_payment_intents WHERE owner_id=?").bind(userId).run().catch(()=>null);
  await env.DB.prepare("DELETE FROM archived_accounts WHERE original_user_id=?").bind(userId).run().catch(()=>null);
  await env.DB.prepare("DELETE FROM customer_account_archive_state WHERE user_id=?").bind(userId).run().catch(()=>null);
  await env.DB.prepare("DELETE FROM sessions WHERE user_id=?").bind(userId).run().catch(()=>null);
  await env.DB.prepare("DELETE FROM users WHERE id=?").bind(userId).run().catch(()=>null);
 }
 if(ids.length)await auditAdmin(env,actor,"payment_test_cleanup","plan_request","",{removed:ids.length});
 return json({ok:true,removed:ids.length});
}
