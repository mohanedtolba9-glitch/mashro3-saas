/* Admin decision on a paid plan intent — the in-app replacement for the external
 * "verified by KHOFASH" check.
 *
 * GET   /api/admin/plan-payments/<intent id>   the intent, its proof and the amount check
 * PATCH /api/admin/plan-payments/<intent id>   {decision:"approved"|"rejected", admin_note}
 *
 * Approving marks the intent completed, records the plan change request as
 * approved and grants the plan (one-time upgrades stay permanent). Rejecting
 * stores the reason the merchant sees on the plans page. Both go through
 * applyPaymentResult() in functions/api/_plan-payments.js, the same function the
 * Telegram buttons and a future gateway call.
 */
import {json,fail,body,clean,requireAdmin} from "../../_lib.js";
import {applyPaymentResult,intentPayload,proofForIntent,STAGE} from "../../_plan-payments.js";

export async function onRequestGet({request,env,params}){
 if(!await requireAdmin(request,env))return fail("Administrator sign-in required",401);
 const intent=await env.DB.prepare("SELECT * FROM plan_payment_intents WHERE id=?").bind(params.id).first();
 if(!intent)return fail("Payment intent not found",404);
 const store=await env.DB.prepare("SELECT id,name FROM stores WHERE id=?").bind(intent.store_id).first();
 const owner=await env.DB.prepare("SELECT name,email FROM users WHERE id=?").bind(intent.owner_id).first();
 const proof=await proofForIntent(env,intent.id);
 return json({ok:true,payment:await intentPayload(env,intent,store),owner,proof:proof?{...proof,has_image:true,image_url:"/api/admin/plan-payments/"+intent.id+"/proof"}:null});
}

export async function onRequestPatch({request,env,params}){
 const actor=await requireAdmin(request,env);if(!actor)return fail("Administrator sign-in required",401);
 const d=await body(request);
 /* The console's approve button sends "confirmed" for a payment intent, the API and the
    Telegram buttons say "approved". Both mean the same decision. */
 const requested=String(d?.decision||"");
 const decision=requested==="confirmed"?"approved":requested;
 if(!["approved","rejected"].includes(decision))return fail("Choose approve or reject");
 const intent=await env.DB.prepare("SELECT id,stage,amount_egp,reported_amount_egp,requested_plan FROM plan_payment_intents WHERE id=?").bind(params.id).first();
 if(!intent)return fail("Payment intent not found",404);
 if(intent.stage===STAGE.APPROVED)return fail("This payment was already approved",409);
 if(intent.stage===STAGE.REJECTED)return fail("This payment was already rejected",409);
 const note=clean(d.admin_note,500);
 if(decision==="rejected"&&note.length<3)return fail("اكتب سبب الرفض، لأن صاحب المتجر هو اللي هيشوفه.",400);

 const declared=Number(d.paid_amount_egp);
 const paidAmount=Number.isSafeInteger(declared)&&declared>0?declared:null;
 const result=await applyPaymentResult(env,{
  intentId:intent.id,
  result:decision==="approved"?"paid":"rejected",
  paidAmountEgp:decision==="approved"?paidAmount:null,
  actor:actor.email,
  note,
  source:"admin_panel"
 });
 if(!result.ok){
  const message=result.reason==="intent_not_found"?"Payment intent not found":result.reason==="plan_unavailable"?"This plan is no longer available":result.reason==="store_not_found"?"Store not found":"The payment could not be applied";
  return fail(message,409);
 }
 return json({ok:true,stage:result.stage,already:!!result.already,store_id:result.store_id,requested_plan:result.requested_plan,grant:result.grant||null});
}
