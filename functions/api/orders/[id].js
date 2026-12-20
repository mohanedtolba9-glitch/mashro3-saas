import {json,fail,body,userFrom,getStore} from "../_lib.js";
const allowedStatus=["new","confirmed","preparing","shipped","completed","cancelled"];
const allowedPayment=["unpaid","awaiting_transfer","paid","refunded"];
export async function onRequestPatch({request,env,params}){
 const u=await userFrom(request,env);if(!u)return fail("Please sign in",401);
 const s=await getStore(env,u.id),d=await body(request);if(!s||!d)return fail("Invalid request");
 const status=d.status===undefined?null:String(d.status),payment=d.payment_status===undefined?null:String(d.payment_status);
 if((status===null&&payment===null)||(status!==null&&!allowedStatus.includes(status))||(payment!==null&&!allowedPayment.includes(payment)))return fail("Invalid order or payment status");
 const r=await env.DB.prepare("UPDATE orders SET status=COALESCE(?,status),payment_status=COALESCE(?,payment_status) WHERE id=? AND store_id=?").bind(status,payment,params.id,s.id).run();
 if(!r.meta?.changes)return fail("Order not found",404);
 return json({ok:true});
}
