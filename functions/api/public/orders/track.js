import {json,fail,body,clean} from "../../_lib.js";
const digits=value=>String(value||"").replace(/\D/g,"");
export async function onRequestPost({request,env}){
 const d=await body(request);if(!d)return fail("بيانات الطلب غير صحيحة");
 const orderId=clean(d.order_id,80),phone=digits(d.phone);
 if(!orderId||phone.length<8)return fail("اكتب رقم الطلب ورقم الهاتف بشكل صحيح");
 const order=await env.DB.prepare("SELECT o.id,o.order_number,o.customer_phone,o.total,o.status,o.payment_method,o.payment_status,o.created_at,s.name store_name FROM orders o JOIN stores s ON s.id=o.store_id WHERE o.id=?").bind(orderId).first();
 if(!order||digits(order.customer_phone)!==phone)return fail("لم نتمكن من العثور على طلب بهذه البيانات. راجع رقم الطلب والهاتف وحاول مرة أخرى.",404);
 const rows=await env.DB.prepare("SELECT product_name,variant_label,quantity,unit_price FROM order_items WHERE order_id=? ORDER BY rowid ASC").bind(orderId).all();
 const {customer_phone,...safeOrder}=order;
 return json({order:safeOrder,items:rows.results||[]});
}
