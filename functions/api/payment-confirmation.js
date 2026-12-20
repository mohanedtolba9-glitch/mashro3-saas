import {json,fail} from "./_lib.js";
const PAYMENT_STATUS="https://da5b9e87.khofash-site.pages.dev/api/status";
export async function onRequestPost({request,env}){
 let data;try{data=await request.json()}catch{return fail("Invalid request")}
 const paymentId=String(data?.payment_request_id||"");
 if(!/^[a-f0-9-]{36}$/i.test(paymentId))return fail("Invalid payment reference");
 const intent=await env.DB.prepare("SELECT * FROM plan_payment_intents WHERE id=?").bind(paymentId).first();
 if(!intent)return fail("Payment intent not found",404);
 if(intent.status==="completed")return json({ok:true,status:"already_processed"});
 let payment;
 try{const r=await fetch(PAYMENT_STATUS+"?id="+encodeURIComponent(paymentId),{headers:{"Cache-Control":"no-store"}});if(!r.ok)return fail("Payment has not been verified",409);payment=await r.json()}catch{return fail("Unable to verify payment status",502)}
 if(payment.status!=="verified"||Number(payment.amount)!==Number(intent.amount_egp))return fail("Payment is not verified for the exact plan amount",409);
 const store=await env.DB.prepare("SELECT name FROM stores WHERE id=?").bind(intent.store_id).first();
 if(!store)return fail("Store not found",404);
 const requestNote="تم تأكيد التحويل على بوابة KHOFASH · "+Number(intent.amount_egp)+" جنيه · رقم الدفع "+paymentId;
 await env.DB.prepare("INSERT OR IGNORE INTO plan_change_requests(id,store_id,owner_id,current_plan,requested_plan,customer_note) VALUES(?,?,?,?,?,?)").bind(paymentId,intent.store_id,intent.owner_id,intent.current_plan,intent.requested_plan,requestNote).run();
 await env.DB.prepare("UPDATE plan_payment_intents SET status='completed',completed_at=? WHERE id=? AND status='pending'").bind(Date.now(),paymentId).run();
 const user=await env.DB.prepare("SELECT name,email FROM users WHERE id=?").bind(intent.owner_id).first();
 const {telegram}=await import("./_lib.js");
 await telegram(env,["PAID PLAN CHANGE REQUEST","Store: "+store.name,"Owner: "+(user?.name||""),"Email: "+(user?.email||""),"Current plan: "+intent.current_plan,"Requested plan: "+intent.requested_plan,"Verified amount: EGP "+intent.amount_egp,"Payment reference: "+paymentId,"Payment status: VERIFIED"].join("\n"));
 return json({ok:true,status:"request_created"});
}
