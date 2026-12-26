/* Payment confirmation — the gateway seam.
 *
 * This endpoint used to ask an external "KHOFASH" payment page whether a
 * transfer had been verified. That page answered 404 for every intent, so the
 * merchant's payment could never complete. The merchant path no longer depends on it at all: the
 * screenshot is uploaded in the app (/api/plan-payment-proof) and the owner
 * approves the intent from the admin panel or Telegram.
 *
 * What is left here is the one place a real gateway (Paymob, Kashier) will post
 * to once the owner has a merchant account:
 *
 *   POST /api/payment-confirmation
 *   {intent_id, amount_egp, status:"verified", reference}
 *   header: x-baynzo-gateway-secret: <PAYMENT_GATEWAY_SECRET>
 *
 * It calls the same applyPaymentResult() the admin panel uses, so plugging a
 * gateway in later is a matter of configuring PAYMENT_GATEWAY_SECRET and
 * pointing the gateway's webhook here — nothing in the payment flow changes.
 * Until then it answers 503 with an explanation instead of failing silently.
 */
import {json,fail,requireAdmin} from "./_lib.js";
import {applyPaymentResult,STAGE} from "./_plan-payments.js";

export async function onRequestPost({request,env}){
 let data;
 try{data=await request.json()}catch{return fail("Invalid request")}
 const intentId=String(data?.intent_id||data?.payment_request_id||"");
 if(!/^[a-f0-9-]{36}$/i.test(intentId))return fail("Invalid payment reference");

 const gatewaySecret=String(env.PAYMENT_GATEWAY_SECRET||"");
 const supplied=String(request.headers.get("x-baynzo-gateway-secret")||"");
 const fromGateway=!!gatewaySecret&&supplied===gatewaySecret;
 const admin=fromGateway?null:await requireAdmin(request,env);
 if(!fromGateway&&!admin){
  return json({error:gatewaySecret
   ?"This endpoint only accepts a signed gateway callback. Approve the transfer from the admin panel or Telegram."
   :"No payment gateway is connected. Approve the transfer from the admin panel or Telegram."},503);
 }

 const intent=await env.DB.prepare("SELECT id,store_id,requested_plan,amount_egp,stage,status FROM plan_payment_intents WHERE id=?").bind(intentId).first();
 if(!intent)return fail("Payment intent not found",404);
 if(intent.stage===STAGE.APPROVED)return json({ok:true,status:"already_processed",intent_id:intentId});

 const status=String(data?.status||"verified");
 if(!["verified","paid","approved"].includes(status))return fail("Payment has not been verified by the gateway",409);
 const amount=Number(data?.amount_egp??data?.amount);
 if(!Number.isSafeInteger(amount)||amount<=0)return fail("The gateway did not report a valid amount",409);
 if(amount!==Number(intent.amount_egp)){
  return json({error:"Verified transfer amount does not match the plan price",expected_egp:Number(intent.amount_egp),reported_egp:amount},409);
 }

 const result=await applyPaymentResult(env,{
  intentId,
  result:"paid",
  paidAmountEgp:amount,
  actor:fromGateway?"gateway":"admin:"+(admin?.email||""),
  note:String(data?.reference||"").slice(0,180)||"تم التحقق من الدفع إلكترونيًا",
  source:fromGateway?"gateway":"admin_api"
 });
 if(!result.ok)return fail("The payment could not be applied",409);
 return json({ok:true,status:"pending_admin_review",intent_id:intentId,stage:result.stage,request_id:intentId},201);
}
