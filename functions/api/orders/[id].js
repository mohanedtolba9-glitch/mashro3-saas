import {json,fail,body,userFrom,getStore,notifyCustomer} from "../_lib.js";
const allowedStatus=["new","confirmed","preparing","shipped","completed","cancelled"];
const allowedPayment=["unpaid","awaiting_transfer","paid","refunded"];
export async function onRequestPatch({request,env,params}){
 const u=await userFrom(request,env);if(!u)return fail("Please sign in",401);
 const s=await getStore(env,u.id),d=await body(request);if(!s||!d)return fail("Invalid request");
 const status=d.status===undefined?null:String(d.status),payment=d.payment_status===undefined?null:String(d.payment_status);
 if((status===null&&payment===null)||(status!==null&&!allowedStatus.includes(status))||(payment!==null&&!allowedPayment.includes(payment)))return fail("Invalid order or payment status");
 const previous=await env.DB.prepare("SELECT id,status,payment_status FROM orders WHERE id=? AND store_id=?").bind(params.id,s.id).first();
 if(!previous)return fail("Order not found",404);
 const r=await env.DB.prepare("UPDATE orders SET status=COALESCE(?,status),payment_status=COALESCE(?,payment_status) WHERE id=? AND store_id=?").bind(status,payment,params.id,s.id).run();
 if(!r.meta?.changes)return fail("Order not found",404);
 if(status!==null&&status!==previous.status){
  const labels={new:"جديد",confirmed:"تم تأكيد طلبك",preparing:"طلبك قيد التجهيز",shipped:"طلبك خرج للشحن",completed:"تم إكمال طلبك",cancelled:"تم إلغاء طلبك"};
  await notifyCustomer(env,u.id,s.id,"order_status","تحديث حالة الطلب",labels[status]||status,params.id);
 }
 if(payment!==null&&payment!==previous.payment_status){
  const labels={unpaid:"غير مدفوع",awaiting_transfer:"بانتظار مراجعة التحويل",paid:"تم تأكيد الدفع",refunded:"تم تسجيل استرداد المبلغ"};
  await notifyCustomer(env,u.id,s.id,"payment_status","تحديث حالة الدفع",labels[payment]||payment,params.id);
 }
 return json({ok:true});
}
