import {fail,userFrom,getStore,planRefused} from "./_lib.js";
import {storeAllows} from "./_plan-catalog.js";
const cell=value=>{let s=String(value??"");if(/^[=+@-]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';};
export async function onRequestGet({request,env}){
 const user=await userFrom(request,env);if(!user)return fail("Please sign in",401);
 const store=await getStore(env,user.id);if(!store)return fail("Store subscription is inactive",403);
 if(!storeAllows(store,"csv-export"))return planRefused(store,"csv-export","تصدير البيانات متاح في الباقة المدفوعة (بداية أو أعلى).");
 const type=new URL(request.url).searchParams.get("type")||"orders";
 let headers,rows;
 if(type==="orders"){
  headers=["Order ID","Customer","Phone","Governorate","District","Address","Items","Total EGP","Status","Payment status","Created at"];
  const result=await env.DB.prepare("SELECT o.id,o.customer_name,o.customer_phone,o.governorate,o.district,o.customer_address,o.total,o.status,o.payment_status,o.created_at,(SELECT GROUP_CONCAT(oi.product_name||' x'||oi.quantity,' | ') FROM order_items oi WHERE oi.order_id=o.id) items FROM orders o WHERE o.store_id=? ORDER BY o.created_at DESC LIMIT 10000").bind(store.id).all();
  rows=(result.results||[]).map(x=>[x.id,x.customer_name,x.customer_phone,x.governorate,x.district,x.customer_address,x.items,x.total,x.status,x.payment_status,x.created_at]);
 }else if(type==="products"){
  headers=["Product ID","Name","Description","Price EGP","Stock","Active","Created at"];
  const result=await env.DB.prepare("SELECT id,name,description,price,stock,active,created_at FROM products WHERE store_id=? ORDER BY created_at DESC LIMIT 10000").bind(store.id).all();
  rows=(result.results||[]).map(x=>[x.id,x.name,x.description,x.price,x.stock,x.active,x.created_at]);
 }else return fail("Export type must be orders or products");
 const csv="\uFEFF"+[headers,...rows].map(row=>row.map(cell).join(",")).join("\r\n");
 return new Response(csv,{headers:{"Content-Type":"text/csv; charset=utf-8","Content-Disposition":'attachment; filename="mashro3-'+type+'-'+new Date().toISOString().slice(0,10)+'.csv"',"Cache-Control":"no-store"}});
}
