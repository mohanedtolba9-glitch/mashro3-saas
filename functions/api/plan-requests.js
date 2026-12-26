import {json,fail,body,clean,id,userFrom,telegram} from "./_lib.js";
import {expireStaleIntents} from "./_plan-payments.js";
export async function onRequestGet({request,env}){
 const user=await userFrom(request,env);if(!user)return fail("Please sign in",401);
 const store=await env.DB.prepare("SELECT id,plan FROM stores WHERE owner_id=? ORDER BY created_at DESC LIMIT 1").bind(user.id).first();
 if(!store)return fail("Store not found",404);
 const rows=await env.DB.prepare("SELECT id,current_plan,requested_plan,billing_cycle,duration_months,status,customer_note,admin_note,created_at,decided_at FROM plan_change_requests WHERE store_id=? ORDER BY created_at DESC LIMIT 20").bind(store.id).all();
 return json({requests:rows.results||[],current_plan:store.plan});
}
export async function onRequestPost({request,env}){
 const user=await userFrom(request,env);if(!user)return fail("Please sign in",401);
 const d=await body(request);if(!d)return fail("Invalid request");
 const requested=String(d.requested_plan||"");
 const billingCycle=String(d.billing_cycle||"monthly");
 if(!["monthly","yearly"].includes(billingCycle)||(requested==="free"&&billingCycle!=="monthly"))return fail("Choose a valid billing cycle");
 const durationMonths=billingCycle==="yearly"?12:1;
 const store=await env.DB.prepare("SELECT id,name,plan,status FROM stores WHERE owner_id=? ORDER BY created_at DESC LIMIT 1").bind(user.id).first();
 if(!store)return fail("Store not found",404);
 if(!["active","suspended"].includes(store.status))return fail("This store cannot request a plan change",403);
 if(requested===store.plan)return fail("This is already your current plan");
 const plan=await env.DB.prepare("SELECT code,name,monthly_price FROM plans WHERE code=? AND is_active=1").bind(requested).first();
 if(!plan)return fail("This plan is not currently available",400);
 if(Number(plan.monthly_price)>0)return fail("Paid plans must be requested through the secure payment checkout",400);
 await expireStaleIntents(env,{storeId:store.id});
 const pendingIntent=await env.DB.prepare("SELECT id FROM plan_payment_intents WHERE store_id=? AND stage IN ('created','awaiting_review') LIMIT 1").bind(store.id).first();
 if(pendingIntent)return fail("You already have a payment checkout in progress. Finish it before requesting another plan.",409);
 const pending=await env.DB.prepare("SELECT id FROM plan_change_requests WHERE store_id=? AND status='pending' LIMIT 1").bind(store.id).first();
 if(pending)return fail("You already have a plan change request waiting for review",409);
 const note=clean(d.note,500),requestId=id();
 await env.DB.prepare("INSERT INTO plan_change_requests(id,store_id,owner_id,current_plan,requested_plan,billing_cycle,duration_months,customer_note) VALUES(?,?,?,?,?,?,?,?)").bind(requestId,store.id,user.id,store.plan,requested,billingCycle,durationMonths,note).run();
 const message=["NEW PLAN CHANGE REQUEST","Store: "+store.name,"Owner: "+user.name,"Email: "+user.email,"Current plan: "+store.plan,"Requested plan: "+plan.name+" ("+requested+")","Billing cycle: "+billingCycle,"Duration months: "+durationMonths,"Request ID: "+requestId,note?"Customer note: "+note:""].filter(Boolean).join("\n");
 const notified=await telegram(env,message);
 return json({ok:true,request_id:requestId,status:"pending",billing_cycle:billingCycle,duration_months:durationMonths,notification_sent:notified},201);
}
